import { NextResponse } from "next/server";
import { NOT_SET_UP, isMissingTable, modelRateLimit, staffRoute } from "@/lib/staff/route";
import { CollabActionSchema, checkPost } from "@/lib/staff/collab-shared";
import { branchInScope, canAssign } from "@/lib/staff/assignments";
import { untyped } from "@/lib/org/db";
import { notify } from "@/lib/notifications/notify";

/** Ideas, shared notes, sessions and peer mentoring. Everything is confined to the caller's own college. */
export async function POST(request: Request) {
  return staffRoute(request, CollabActionSchema, async ({ ctx, service }, body) => {
    const db = untyped(service);
    const me = ctx.membershipId;
    const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });
    const probe = await db.from("staff_posts").select("id").order("id").limit(1);
    if (isMissingTable(probe.error)) return NextResponse.json({ error: NOT_SET_UP }, { status: 503 });
    const member = async (id: string) => (await db.from("institution_memberships").select("id, user_id, institution_id, role, status, branch").eq("id", id).maybeSingle()).data as { id: string; user_id: string; institution_id: string; role: string; status: string; branch: string | null } | null;
    const postHere = async (id: string) => {
      const { data } = await db.from("staff_posts").select("id, membership_id, institution_id, kind, title").eq("id", id).is("removed_at", null).maybeSingle();
      const p = data as { id: string; membership_id: string; institution_id: string; kind: string; title: string } | null;
      return p && p.institution_id === ctx.institutionId ? p : null;
    };

    switch (body.action) {
      case "post": {
        if (ctx.kind !== "staff") return NextResponse.json({ error: "Only faculty and HODs post here." }, { status: 403 });
        const bad = checkPost(body);
        if (bad) return NextResponse.json({ error: bad }, { status: 400 });
        // the same cap as other write-heavy actions: stops a stuck button from flooding colleagues
        const limited = await modelRateLimit(ctx.userId, "staff_collab_post", 20);
        if (limited) return limited;
        const { error } = await db.from("staff_posts").insert({ institution_id: ctx.institutionId, membership_id: me, kind: body.kind, title: body.title, body: body.body, stage: body.kind === "idea" ? body.stage ?? "idea" : null, link: body.link ?? null, session_at: body.kind === "session" ? body.sessionAt : null });
        if (error) throw error;
        return {};
      }
      case "remove": {
        const p = await postHere(body.id);
        if (!p) return notFound();
        if (p.membership_id !== me) {
          const author = await member(p.membership_id);
          if (!canAssign(ctx) || !author || !branchInScope(ctx, author.branch)) return notFound();
        }
        const { error } = await db.from("staff_posts").update({ removed_at: new Date().toISOString(), removed_by_membership_id: me }).eq("id", p.id);
        if (error) throw error;
        return {};
      }
      case "join": {
        const p = await postHere(body.id);
        if (!p) return notFound();
        if (p.membership_id === me) return NextResponse.json({ error: "This is your own post." }, { status: 409 });
        const { error } = body.join ? await db.from("staff_post_joins").upsert({ post_id: p.id, membership_id: me }, { onConflict: "post_id,membership_id", ignoreDuplicates: true }) : await db.from("staff_post_joins").delete().eq("post_id", p.id).eq("membership_id", me);
        if (error) throw error;
        if (body.join) {
          const author = await member(p.membership_id);
          if (author) await notify(service, { userIds: [author.user_id], type: "staff_post_join", title: p.kind === "session" ? "A colleague joined your session" : "A colleague is interested in your post", body: p.title, href: p.kind === "idea" ? "/org/projects/ideas" : "/org/projects/sharing", actorId: ctx.userId, institutionId: ctx.institutionId, dedupeKey: `join:${p.id}:${me}` });
        }
        return {};
      }
      case "ask_mentor": {
        if (ctx.kind !== "staff") return NextResponse.json({ error: "Only faculty and HODs ask for peer mentoring." }, { status: 403 });
        const to = await member(body.toMembershipId);
        if (!to || to.institution_id !== ctx.institutionId || to.status !== "active" || !["faculty", "hod"].includes(to.role) || to.id === me) return NextResponse.json({ error: "Pick a colleague in your college." }, { status: 404 });
        const { error } = await db.from("staff_peer_requests").insert({ institution_id: ctx.institutionId, from_membership_id: me, to_membership_id: to.id, topic: body.topic, message: body.message });
        if (error?.code === "23505") return NextResponse.json({ error: "You already have a request waiting with this colleague." }, { status: 409 });
        if (error) throw error;
        await notify(service, { userIds: [to.user_id], type: "peer_mentor_request", title: "A colleague asked you to mentor them", body: body.topic, href: "/org/projects/peers", actorId: ctx.userId, institutionId: ctx.institutionId, dedupeKey: `peer:${me}:${to.id}:${new Date().toISOString().slice(0, 10)}` });
        return {};
      }
      case "answer": {
        const { data } = await db.from("staff_peer_requests").select("id, from_membership_id, to_membership_id, status").eq("id", body.id).maybeSingle();
        const r = data as { id: string; from_membership_id: string; to_membership_id: string; status: string } | null;
        // the colleague asked decides; either side may close an accepted mentoring
        if (!r || (r.to_membership_id !== me && !(body.decision === "close" && r.from_membership_id === me))) return notFound();
        const from = body.decision === "close" ? "accepted" : "pending";
        const to = body.decision === "accept" ? "accepted" : body.decision === "decline" ? "declined" : "closed";
        const { data: done, error } = await db.from("staff_peer_requests").update({ status: to, reply: body.reply || null, decided_at: new Date().toISOString() }).eq("id", r.id).eq("status", from).select("id");
        if (error) throw error;
        if (!done || done.length === 0) return NextResponse.json({ error: "That request was already answered." }, { status: 409 });
        const other = await member(r.to_membership_id === me ? r.from_membership_id : r.to_membership_id);
        if (other) await notify(service, { userIds: [other.user_id], type: "peer_mentor_answer", title: to === "accepted" ? "Your mentoring request was accepted" : to === "declined" ? "Your mentoring request was declined" : "A peer mentoring was closed", body: body.reply || "Open Peer mentoring to see it.", href: "/org/projects/peers", actorId: ctx.userId, institutionId: ctx.institutionId, dedupeKey: `peer-answer:${r.id}:${to}` });
        return {};
      }
    }
  });
}

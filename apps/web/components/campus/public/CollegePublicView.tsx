/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, ExternalLink, Globe, LayoutDashboard, Mail, MapPin, Phone, Search, ShieldCheck, Users } from "lucide-react";
import { campusFonts } from "@/components/campus/font";
import { KIND_META, POST_KINDS, compact, dateParts, excerpt, type PostKind } from "@/lib/campus/public-page";
import { PAGE_SIZE, mediaUrl, type PublicCollege, type PublicPost } from "@/lib/campus/public-db";
import { FollowButton } from "./ActionButtons";
import { DraftsPanel, EditPageDialog, EditPageTrigger, StartPost } from "./AdminTools";
import { PostCard, initialsOf } from "./PostCard";
import "./public-page.css";
import "@/components/campus/glass.css";

export type TabId = "home" | "about" | "events" | "photos";
export const TABS: { id: TabId; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "about", label: "About" },
  { id: "events", label: "Events" },
  { id: "photos", label: "Photos" },
];
export const isTab = (v: unknown): v is TabId => TABS.some((t) => t.id === v);

/** The slim bar and footer around every public page. */
export function PublicFrame({ college, signedIn, admin = false, q, children }: { college: PublicCollege; signedIn: boolean; admin?: boolean; q?: string; children: React.ReactNode }) {
  return (
    <div className={`pp ${campusFonts}`}>
      <header className="pp-top">
        <div className="pp-wrap">
          <Link href="/login" className="pp-mark" aria-label="Campus OS">
            <svg viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" rx="15" fill="#0c1020" /><text x="14" y="46" fontFamily="Georgia,serif" fontSize="44" fontWeight="700" fill="#fff">C</text><path d="M30 8 C32 26 42 34 58 32.5" fill="none" stroke="#ff5701" strokeWidth="3" strokeLinecap="round" /><circle cx="52" cy="54" r="3.6" fill="#ff5701" /></svg>
            Campus OS
          </Link>
          {admin && <span className="pp-adminchip"><ShieldCheck size={13} aria-hidden /> Admin view</span>}
          <form className="pp-search" action={`/college/${college.slug}`} role="search">
            <Search size={15} aria-hidden style={{ color: "#8a8fa3" }} />
            <input name="q" defaultValue={q ?? ""} placeholder="Search this page" aria-label="Search this page" maxLength={80} />
          </form>
          {admin && (
            <div className="cos-glass" role="toolbar" aria-label="Admin tools">
              <Link href="/org/campus" className="cos-glass-btn" data-tip="Back to workspace" aria-label="Back to workspace"><LayoutDashboard size={17} aria-hidden /></Link>
              <EditPageTrigger variant="bar" />
            </div>
          )}
          {!signedIn && <Link href="/login" className="pp-signin">Sign in</Link>}
        </div>
      </header>
      {children}
      <footer className="pp-site-foot">{college.name} · Page powered by <Link href="/login">Campus OS</Link></footer>
    </div>
  );
}

const feedHref = (base: string, p: { k?: string; q?: string; page?: number }) => {
  const sp = new URLSearchParams();
  if (p.k) sp.set("k", p.k);
  if (p.q) sp.set("q", p.q);
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return `${base}${s ? `?${s}` : ""}`;
};

export interface ViewProps {
  college: PublicCollege;
  tab: TabId;
  signedIn: boolean;
  admin: boolean;
  /** shown inside the workspace (sidebar and top bar stay), so links stay inside it too */
  embedded: boolean;
  basePath: string;
  drafts: PublicPost[];
  followers: number;
  following: boolean;
  programmes: string[];
  upcoming: PublicPost[];
  past: PublicPost[];
  photos: { path: string; postId: string; title: string }[];
  feed: { rows: PublicPost[]; total: number; counts: Record<string, number>; kind?: PostKind; q?: string; page: number };
}

function EventRow({ e, slug }: { e: PublicPost; slug: string }) {
  const d = e.eventOn ? dateParts(e.eventOn) : null;
  return (
    <div className="pp-ev">
      <div className="pp-date"><b>{d?.day ?? "—"}</b><span>{d?.month ?? ""}</span></div>
      <div><Link href={`/college/${slug}/p/${e.id}`}>{e.title}</Link><small>{d ? `${d.long}, ${d.time}` : ""}</small></div>
    </div>
  );
}

export function CollegePublicView(v: ViewProps) {
  const { college, tab, signedIn, admin, embedded, drafts, followers, following, programmes, upcoming, past, photos, feed } = v;
  const place = [college.city, college.state].filter(Boolean).join(", ");
  const base = v.basePath;
  const pages = Math.max(1, Math.ceil(feed.total / PAGE_SIZE));
  const all = Object.values(feed.counts).reduce((a, b) => a + b, 0);
  const host = college.website ? new URL(college.website).host.replace(/^www\./, "") : null;

  const side = (
    <aside className="pp-side" aria-label="About this college">
      {upcoming.length > 0 && (
        <div className="pp-card">
          <h2 style={{ display: "flex", alignItems: "center", gap: 7 }}><CalendarDays size={16} aria-hidden /> Upcoming events</h2>
          {upcoming.slice(0, 3).map((e) => <EventRow key={e.id} e={e} slug={college.slug} />)}
          {upcoming.length > 3 && <Link href={`${base}?tab=events`} className="pp-seemore">See all events <ArrowRight size={13} aria-hidden style={{ display: "inline" }} /></Link>}
        </div>
      )}
      {college.about && <div className="pp-card"><h2>About</h2><p className="pp-about">{excerpt(college.about, 260)}</p><Link href={`${base}?tab=about`} className="pp-seemore">Read more</Link></div>}
      {programmes.length > 0 && <div className="pp-card"><h2>Programmes</h2><div className="pp-chips">{programmes.slice(0, 10).map((p) => <span key={p} className="pp-chip">{p}</span>)}{programmes.length > 10 && <Link href={`${base}?tab=about`} className="pp-chip">+{programmes.length - 10} more</Link>}</div></div>}
    </aside>
  );

  const body = (
    <>
      <div className="pp-wrap">
        <section className="pp-profile">
          <div className={`pp-cover${college.coverPath ? " has-img" : ""}`}>{college.coverPath && <img src={mediaUrl(college.coverPath)} alt="" />}{admin && <div className="pp-cover-tools"><EditPageTrigger variant="cover" /></div>}</div>
          <div className="pp-head">
            <div className="pp-logo">{college.logoPath ? <img src={mediaUrl(college.logoPath)} alt={`${college.name} logo`} /> : <b>{initialsOf(college.name)}</b>}</div>
            <div className="pp-id">
              <div>
                <h1>{college.name}</h1>
                {college.tagline && <p className="pp-tag">{college.tagline}</p>}
                <div className="pp-meta">
                  {college.collegeType && <span><Building2 size={14} aria-hidden /> {college.collegeType}</span>}
                  {place && <span><MapPin size={14} aria-hidden /> {place}</span>}
                  <span><Users size={14} aria-hidden /> <b>{compact(followers)}</b> {followers === 1 ? "follower" : "followers"}</span>
                  {college.established && <span>Since {college.established}</span>}
                </div>
              </div>
              <div className="pp-actions">
                {embedded ? <a className="pp-btn primary" href={`/college/${college.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /> View as visitor</a> : <FollowButton slug={college.slug} following={following} signedIn={signedIn} />}
                {college.website && <a className="pp-btn" href={college.website} target="_blank" rel="noopener noreferrer"><Globe size={16} aria-hidden /> {host}</a>}
              </div>
            </div>
          </div>
          <nav className="pp-tabs" aria-label="Page sections">
            {TABS.map((t) => <Link key={t.id} href={t.id === "home" ? base : `${base}?tab=${t.id}`} className="pp-tab" aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}
          </nav>
        </section>

        {tab === "home" && (
          <div className="pp-grid">
            <main>
              {admin && <StartPost name={college.name} logoUrl={college.logoPath ? mediaUrl(college.logoPath) : null} initials={initialsOf(college.name)} followers={followers} />}
              {admin && <DraftsPanel drafts={drafts} />}
              <nav className="pp-kinds" aria-label="Filter posts">
                <Link href={feedHref(base, { q: feed.q })} className="pp-kindchip" aria-current={!feed.kind}>All posts · {all}</Link>
                {POST_KINDS.filter((k) => (feed.counts[k] ?? 0) > 0 || feed.kind === k).map((k) => (
                  <Link key={k} href={feedHref(base, { k, q: feed.q })} className="pp-kindchip" aria-current={feed.kind === k}><i style={{ background: KIND_META[k].color }} />{KIND_META[k].plural} · {feed.counts[k] ?? 0}</Link>
                ))}
              </nav>
              {(feed.q || feed.kind) && <p style={{ margin: "0 0 12px", fontSize: 14, color: "#5b6075" }}>{feed.total} {feed.total === 1 ? "result" : "results"}{feed.q ? ` for “${feed.q}”` : ""} · <Link href={base} style={{ color: "#4361ee", fontWeight: 700 }}>Clear</Link></p>}
              {feed.rows.length === 0 ? (
                <div className="pp-empty"><b>{feed.q || feed.kind ? "Nothing matches" : "No posts yet"}</b>{feed.q || feed.kind ? "Try another word or choose All posts." : "This college has not posted anything yet. Follow the page to see its updates here."}</div>
              ) : (
                <div className="pp-feed">{feed.rows.map((p) => <PostCard key={p.id} post={p} college={college} signedIn={signedIn} admin={admin} />)}</div>
              )}
              {pages > 1 && (
                <div className="pp-pager">
                  {feed.page > 1 && <Link className="pp-btn" href={feedHref(base, { k: feed.kind, q: feed.q, page: feed.page - 1 })}>← Newer</Link>}
                  {feed.page < pages && <Link className="pp-btn primary" href={feedHref(base, { k: feed.kind, q: feed.q, page: feed.page + 1 })}>Older posts <ArrowRight size={14} aria-hidden /></Link>}
                </div>
              )}
            </main>
            {side}
          </div>
        )}

        {tab === "about" && (
          <div className="pp-grid">
            <main style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <section className="pp-card">
                <h2>Overview</h2>
                <p className="pp-about">{college.about ?? "This college has not added an overview yet."}</p>
              </section>
              <section className="pp-card">
                <h2>Details</h2>
                <dl className="pp-dl">
                  {college.website && <><dt>Website</dt><dd><a href={college.website} target="_blank" rel="noopener noreferrer">{college.website}</a></dd></>}
                  <dt>Industry</dt><dd>Higher education</dd>
                  {college.collegeType && <><dt>Type</dt><dd>{college.collegeType}</dd></>}
                  {college.established && <><dt>Founded</dt><dd>{college.established}</dd></>}
                  {place && <><dt>Location</dt><dd>{place}</dd></>}
                  {college.address && <><dt>Address</dt><dd>{college.address}</dd></>}
                  <dt>Followers</dt><dd>{followers.toLocaleString("en-IN")}</dd>
                </dl>
              </section>
              {programmes.length > 0 && <section className="pp-card"><h2>Programmes offered</h2><div className="pp-chips">{programmes.map((p) => <span key={p} className="pp-chip">{p}</span>)}</div></section>}
            </main>
            <aside className="pp-side">
              {(college.email || college.phone) && (
                <div className="pp-card"><h2>Contact</h2><div className="pp-contact">
                  {college.phone && <div style={{ display: "flex", gap: 8 }}><Phone size={15} aria-hidden style={{ flex: "none", marginTop: 2 }} />{college.phone}</div>}
                  {college.email && <a href={`mailto:${college.email}`} style={{ display: "flex", gap: 8 }}><Mail size={15} aria-hidden style={{ flex: "none", marginTop: 2 }} />{college.email}</a>}
                </div></div>
              )}
            </aside>
          </div>
        )}

        {tab === "events" && (
          <div className="pp-grid">
            <main style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <section className="pp-card"><h2>Upcoming events</h2>{upcoming.length === 0 ? <p style={{ margin: 0, color: "#5b6075", fontSize: 14 }}>No events are scheduled right now.</p> : upcoming.map((e) => <EventRow key={e.id} e={e} slug={college.slug} />)}</section>
              {past.length > 0 && <section className="pp-card"><h2>Past events</h2>{past.map((e) => <EventRow key={e.id} e={e} slug={college.slug} />)}</section>}
            </main>
            <aside className="pp-side" />
          </div>
        )}

        {tab === "photos" && (
          <div style={{ padding: "20px 0 70px" }}>
            {photos.length === 0 ? <div className="pp-empty"><b>No photos yet</b>Photos from the college&apos;s posts will appear here.</div> : (
              <div className="pp-photos">{photos.map((p) => <Link key={p.path} href={`${base}/p/${p.postId}`} aria-label={p.title}><img src={mediaUrl(p.path)} alt={p.title} loading="lazy" decoding="async" /></Link>)}</div>
            )}
          </div>
        )}
      </div>
      {admin && <EditPageDialog college={college} />}
    </>
  );
  return embedded ? <div className={`pp pp-embedded ${campusFonts}`}>{body}</div> : <PublicFrame college={college} signedIn={signedIn} admin={admin} q={feed.q}>{body}</PublicFrame>;
}

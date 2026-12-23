import Link from "next/link";
import { ArrowRight, CalendarDays, Globe, Mail, MapPin, Phone, Rss, Search } from "lucide-react";
import { campusFonts } from "@/components/campus/font";
import { KIND_META, POST_KINDS, dateParts, type PostKind } from "@/lib/campus/public-page";
import { PAGE_SIZE, type PublicCollege, type PublicPost } from "@/lib/campus/public-db";
import { DateBlock, PostCard } from "./PostCard";
import "./public-page.css";

export const initialsOf = (name: string): string => name.split(/[^A-Za-z]+/).filter((w) => w.length > 2).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "C";

/** The top bar and footer shared by the feed and a single post. */
export function PublicFrame({ college, q, children, showSearch = true }: { college: PublicCollege; q?: string; children: React.ReactNode; showSearch?: boolean }) {
  return (
    <div className={`pp ${campusFonts}`}>
      <header className="pp-top">
        <div className="pp-wrap">
          <Link href={`/college/${college.slug}`} className="pp-brand"><b>{initialsOf(college.name)}</b><span>{college.name}</span></Link>
          {showSearch && (
            <form className="pp-search" action={`/college/${college.slug}`} role="search">
              <Search size={15} aria-hidden style={{ color: "#8a8fa3" }} />
              <input name="q" defaultValue={q ?? ""} placeholder="Search notices and news" aria-label="Search notices and news" maxLength={80} />
            </form>
          )}
          <a href={`/college/${college.slug}/feed.xml`} className="pp-feedlink" style={showSearch ? undefined : { marginLeft: "auto" }}><Rss size={14} aria-hidden /> Follow</a>
        </div>
      </header>
      {children}
      <footer className="pp-foot">
        <div className="pp-wrap">{college.name} · Notices and updates published with <a href="/login">Campus OS</a></div>
      </footer>
    </div>
  );
}

export interface FeedProps {
  college: PublicCollege;
  rows: PublicPost[];
  total: number;
  counts: Record<string, number>;
  events: PublicPost[];
  kind?: PostKind;
  q?: string;
  page: number;
}

const feedHref = (slug: string, p: { k?: string; q?: string; page?: number }) => {
  const sp = new URLSearchParams();
  if (p.k) sp.set("k", p.k);
  if (p.q) sp.set("q", p.q);
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return `/college/${slug}${s ? `?${s}` : ""}`;
};

export function CollegePublicView({ college, rows, total, counts, events, kind, q, page }: FeedProps) {
  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  const important = page === 1 && !kind && !q ? rows.filter((r) => r.important && !r.pinned).slice(0, 3) : [];
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const place = [college.city, college.state].filter(Boolean).join(", ");
  const host = college.website ? new URL(college.website).host.replace(/^www\./, "") : null;
  return (
    <PublicFrame college={college} q={q}>
      <section className="pp-hero">
        <div className="pp-wrap">
          <div className="pp-chips">
            {college.established && <span className="pp-chip"><i /> Since {college.established}</span>}
            {place && <span className="pp-chip"><MapPin size={13} aria-hidden /> {place}</span>}
            {host && <a className="pp-chip" href={college.website!} target="_blank" rel="noopener noreferrer"><Globe size={13} aria-hidden /> {host}</a>}
          </div>
          <h1>{college.name}</h1>
          {college.tagline && <p className="pp-tag">{college.tagline}</p>}
          <div className="pp-stats">
            <div className="pp-stat"><b>{all}</b><span>posts published</span></div>
            <div className="pp-stat"><b>{counts.circular ?? 0}</b><span>circulars</span></div>
            <div className="pp-stat"><b>{events.length}</b><span>upcoming events</span></div>
          </div>
        </div>
      </section>

      <div className="pp-wrap pp-grid">
        <aside className="pp-side pp-left" aria-label="Browse by kind">
          <div className="pp-card">
            <h2>Browse</h2>
            <nav className="pp-channels">
              <Link href={feedHref(college.slug, { q })} className="pp-channel" aria-current={!kind}><span className="dot" style={{ background: "#c9c6bb" }} />Everything<em>{all}</em></Link>
              {POST_KINDS.map((k) => (
                <Link key={k} href={feedHref(college.slug, { k, q })} className="pp-channel" aria-current={kind === k}>
                  <span className="dot" style={{ background: KIND_META[k].color }} />{KIND_META[k].plural}<em>{counts[k] ?? 0}</em>
                </Link>
              ))}
            </nav>
          </div>
        </aside>

        <main>
          {(q || kind) && (
            <p style={{ margin: "0 0 14px", fontSize: 14, color: "#5b6075" }}>
              {total} {total === 1 ? "result" : "results"}{kind ? ` in ${KIND_META[kind].plural}` : ""}{q ? ` for “${q}”` : ""} · <Link href={feedHref(college.slug, {})} style={{ color: "#4361ee", fontWeight: 650 }}>Clear</Link>
            </p>
          )}
          {important.length > 0 && (
            <div className="pp-alert" role="region" aria-label="Important">
              <h2><span className="pp-pulse" /> Important</h2>
              {important.map((p) => <Link key={p.id} href={`/college/${college.slug}/p/${p.id}`}>{p.title}</Link>)}
            </div>
          )}
          {rows.length === 0 ? (
            <div className="pp-empty"><b>{q || kind ? "Nothing matches" : "No posts yet"}</b>{q || kind ? "Try another word or choose Everything." : "Circulars, news and updates will appear here as soon as the college posts them."}</div>
          ) : (
            <div className="pp-feed">{rows.map((p) => <PostCard key={p.id} post={p} slug={college.slug} />)}</div>
          )}
          {pages > 1 && (
            <div className="pp-more">
              {page > 1 && <Link className="pp-btn" href={feedHref(college.slug, { k: kind, q, page: page - 1 })}>← Newer</Link>}
              <span className="pp-btn" aria-hidden style={{ cursor: "default" }}>Page {page} of {pages}</span>
              {page < pages && <Link className="pp-btn dark" href={feedHref(college.slug, { k: kind, q, page: page + 1 })}>Older <ArrowRight size={14} aria-hidden /></Link>}
            </div>
          )}
        </main>

        <aside className="pp-side" aria-label="About the college">
          <div className="pp-card">
            <h2 style={{ display: "flex", alignItems: "center", gap: 7 }}><CalendarDays size={16} aria-hidden /> Upcoming</h2>
            {events.length === 0 ? <p style={{ margin: 0, fontSize: 13.5, color: "#5b6075" }}>No events scheduled right now.</p> : events.map((e) => (
              <div className="pp-ev" key={e.id}>
                <DateBlock post={e} />
                <div><Link href={`/college/${college.slug}/p/${e.id}`}>{e.title}</Link><small>{e.eventOn ? dateParts(e.eventOn).time : ""}</small></div>
              </div>
            ))}
          </div>
          {college.about && <div className="pp-card"><h2>About</h2><p className="pp-about" style={{ margin: 0 }}>{college.about.length > 420 ? `${college.about.slice(0, 420).replace(/\s+\S*$/, "")}…` : college.about}</p></div>}
          {(college.email || college.phone || college.address) && (
            <div className="pp-card">
              <h2>Contact</h2>
              <div className="pp-contact">
                {college.address && <div style={{ display: "flex", gap: 8 }}><MapPin size={15} aria-hidden style={{ flex: "none", marginTop: 2 }} />{college.address}</div>}
                {college.phone && <div style={{ display: "flex", gap: 8 }}><Phone size={15} aria-hidden style={{ flex: "none", marginTop: 2 }} />{college.phone}</div>}
                {college.email && <a href={`mailto:${college.email}`} style={{ display: "flex", gap: 8 }}><Mail size={15} aria-hidden style={{ flex: "none", marginTop: 2 }} />{college.email}</a>}
              </div>
            </div>
          )}
        </aside>
      </div>
    </PublicFrame>
  );
}

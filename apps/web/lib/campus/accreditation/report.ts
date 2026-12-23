import { TEMPLATES, type Framework, type Item, type Section } from "./templates";
import type { Metrics } from "./metrics";

export type Source = "auto" | "typed" | "empty";
export interface FilledItem extends Item { value: string | null; source: Source; evidence: string | null }
export interface FilledSection extends Omit<Section, "items"> { items: FilledItem[]; done: number; total: number }
export interface Report { id: Framework; code: string; name: string; body: string; sections: FilledSection[]; done: number; total: number; pct: number }
export type Entries = Map<string, { value: string | null; evidence: string | null }>;

/**
 * Merge a template with what the college has typed and what its own records say.
 * A figure the system holds wins over a typed one, because it cannot go stale; typed text fills the rest.
 */
export function fill(framework: Framework, m: Metrics, entries: Entries): Report {
  const t = TEMPLATES[framework];
  const sections = t.sections.map<FilledSection>((s) => {
    const items = s.items.map<FilledItem>((it) => {
      const auto = it.auto?.(m) ?? null, typed = entries.get(it.key)?.value?.trim() || null, evidence = entries.get(it.key)?.evidence ?? null;
      return { ...it, value: auto ?? typed, source: auto ? "auto" : typed ? "typed" : "empty", evidence };
    });
    return { id: s.id, title: s.title, blurb: s.blurb, items, done: items.filter((i) => i.value).length, total: items.length };
  });
  const done = sections.reduce((a, s) => a + s.done, 0), total = sections.reduce((a, s) => a + s.total, 0);
  return { id: t.id, code: t.code, name: t.name, body: t.body, sections, done, total, pct: total ? Math.round((100 * done) / total) : 0 };
}

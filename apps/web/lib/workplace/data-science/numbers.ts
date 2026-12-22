import type { Rng } from "../rng";
import { MAX_SUBMISSIONS, MlRejected, type MlDraft, type Texts } from "../ml/tickets";

/** One number the learner reports, with the answer and how far off it may be. The answer and tolerance stay in the key; the learner sees only key, label and help. */
export interface NumberField {
  key: string;
  label: string;
  help?: string;
  value: number;
  tolerance: number;
  /** a decision: the learner chooses one of these; `value` is the position of the right one */
  options?: string[];
}

export const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
export const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
/** standard normal draw (Box-Muller) */
export const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());

/** A notebook ticket graded on numbers (ml_workspace "numbers" kind): every expected value is computed here from the generated data. */
export function numbersDraft(texts: Texts, o: { skillTags: string[]; files: { name: string; text: string }[]; starter: string; fields: NumberField[]; deliverable: string; /** the note to the requester must state the figures of these fields and name these things */ note?: { figures: string[]; names?: string[] } }): MlDraft {
  const hasBrief = o.files.some((f) => f.name === "brief.txt");
  return {
    title: texts.title,
    requester: texts.requester,
    scenario: hasBrief ? `${texts.scenario}\n\nThe request details are in brief.txt.` : texts.scenario,
    skillTags: o.skillTags,
    content: {
      company: texts.company, kind: "numbers", files: o.files, starter: o.starter, maxSubmissions: MAX_SUBMISSIONS, deliverable: o.deliverable,
      ...(o.note ? { note: { to: texts.requester.name } } : {}),
      fields: o.fields.map((f) => ({ key: f.key, label: f.label, ...(f.help ? { help: f.help } : {}), ...(f.options ? { options: f.options } : {}) })),
    },
    key: {
      kind: "numbers",
      expected: Object.fromEntries(o.fields.map((f) => [f.key, f.value])),
      tolerance: Object.fromEntries(o.fields.map((f) => [f.key, f.tolerance])),
      ...(o.note ? { note: { figures: o.note.figures.map((k) => { const f = o.fields.find((x) => x.key === k)!; return { value: f.value, tolerance: f.tolerance }; }), names: o.note.names ?? [] } } : {}),
    },
  };
}

/** A fixed template must always produce a ticket: when one draw is ambiguous (for example a p-value right at 5%), draw fresh data. */
export const persist = (build: (rng: Rng) => MlDraft, tries = 8) => (rng: Rng): MlDraft => {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return build(rng);
    } catch (e) {
      if (!(e instanceof MlRejected)) throw e;
      last = e;
    }
  }
  throw last;
};

/** The files a ticket starts from, read into one DataFrame each. No method: choosing the method is the work. */
export const loadFiles = (...names: string[]): string => `import pandas as pd\nimport numpy as np\n\n${names.map((n) => `${n.replace(/\.csv$/, "").replace(/\W/g, "_")} = pd.read_csv("${n}")`).join("\n")}\n`;
export const brief = (title: string, lines: readonly string[]) => ({ name: "brief.txt", text: `${title}\n${"-".repeat(title.length)}\n${lines.join("\n")}\n` });

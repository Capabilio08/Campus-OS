// What a good worked example looks like depends on the discipline, and who is being taught depends on the programme.
// The kit, module and subject-check prompts take both from the curriculum's branch and programme.

export type Discipline = "computing" | "electrical" | "mechanical" | "civil" | "general";

const RULES: [Discipline, RegExp][] = [
  ["electrical", /\b(electrical|electronics|communication|ece|eee|instrumentation|vlsi|embedded|power)\b/i],
  ["mechanical", /\b(mechanical|automobile|aeronautical|aerospace|production|industrial|mechatronics|robotics)\b/i],
  ["civil", /\b(civil|structural|construction|environmental|geo)\b/i],
  ["computing", /\b(computer|software|information technology|\bit\b|cse|artificial intelligence|machine learning|data science|ai\s*(&|\/|and)\s*(ds|ml)|cyber|cloud|iot)\b/i],
];

/** Pure. The discipline of a branch name; "general" when nothing matches. Electrical is tested before computing so "Electronics and Communication" is not read as computing. */
export function disciplineOf(branch: string | null | undefined): Discipline {
  const b = branch ?? "";
  return RULES.find(([, re]) => re.test(b))?.[0] ?? "general";
}

const GUIDE: Record<Discipline, string> = {
  computing: "Use short code or pseudocode, a hand trace of a small input, small tables of values, and the complexity or design trade-off. The worked example traces one small input end to end.",
  electrical: "Use circuits and signals with numbers and units (volts, ohms, hertz, watts). Give one worked numerical problem with units and a sanity check, and describe the waveform or block diagram in words as well as in the visual.",
  mechanical: "Use physical systems with numbers and SI units: free-body descriptions, thermodynamic cycles, stress and strain, machine motion. Give one worked numerical problem with a unit check, and name the standard assumption behind each formula.",
  civil: "Use structures, loads and materials with numbers and SI units, and name the design assumption behind each formula. Mention an Indian Standard (IS code) only if you are certain it exists and applies.",
  general: "Use plain examples from the field, one worked example with real numbers where the topic allows it, and say what each step assumes.",
};

/** The postgraduate programmes. Anything else is read as undergraduate. */
export const isPostgraduate = (program: string | null | undefined): boolean => /\b(m\.?\s?tech|m\.?\s?e\b|m\.?\s?sc|mba|mca|m\.?\s?phil|ph\.?\s?d|master)/i.test(program ?? "");

export const audienceOf = (program: string | null | undefined): string => (isPostgraduate(program) ? "postgraduate students" : "undergraduates");

/** The discipline paragraph that goes into a prompt. */
export const styleGuide = (branch: string | null | undefined): string => `Discipline guidance (${disciplineOf(branch)}): ${GUIDE[disciplineOf(branch)]}`;

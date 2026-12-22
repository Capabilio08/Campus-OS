// HTML & CSS authoring pipeline. The model DRAFTS; checks PROVE what they can: every lesson example must be a sound page (markup, CSS and script syntax, lib/languages/verify-examples.ts),
// and a module problem is accepted only when its reference page meets every requirement, its starter does not, every common mistake fails at least one requirement and every
// requirement is failed by some mistake (the same rules html-challenges.test.ts enforces in CI).
//   npm run author:html -- lessons <moduleKey|all>     lib/languages/html/<file>.ts
//   npm run author:html -- problems <moduleKey|all>    lib/languages/html/generated/<module>.json
//   npm run author:html -- index                       collect generated/*.json into lib/languages/html/challenges-extra.ts
// Analogies use the shared script: npm run author -- analogies html
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { z } from "zod";
import { generateStructured as generate, type StructuredRequest } from "@/lib/ai/llm";
import { isNonZeroLength } from "@/lib/languages/html-check";
import { judgePage } from "@/lib/languages/html-judge";
import { checkHtmlExample } from "@/lib/languages/verify-examples";
import type { HtmlChallenge } from "@/lib/languages/types";
import type { LessonSpec, ModuleSpec } from "./authoring/c-modules";
import { HTML_MODULES } from "./authoring/html-modules";

const NO_FALLBACK = { ...process.env, LLM_PROVIDER: process.env.AUTHOR_PROVIDER || "anthropic", LLM_MODEL: process.env.AUTHOR_MODEL || "claude-sonnet-5-5", LLM_FALLBACK_PROVIDER: "", LLM_FALLBACK_MODEL: "", GROQ_FALLBACK_MODEL: "", LLM_FALLBACK2_PROVIDER: "", LLM_FALLBACK2_MODEL: "" };
const generateStructured = <T,>(req: StructuredRequest<T>) => generate(req, { env: NO_FALLBACK, repairs: 3 });

const DIR = "lib/languages/html";
const q = (s: string) => JSON.stringify(s);
const hashOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const STYLE = `You write HTML and CSS lessons for first-generation college students in India (tier-2 and tier-3 colleges) who have English as a second language and little patience for theory. Rules:
- Short sentences, at most 20 words. Plain words. Explain a new term the first time it appears. No idioms.
- Teach with small examples. Every example is ONE complete page: <!doctype html>, html with lang, head with meta charset and title, then body; CSS inside one <style> element in the head; no external files, no images loaded from the internet (use alt text and width/height on img, with a relative file name such as photo.jpg is fine), no JavaScript unless the lesson is about it. At most 800 characters per example, so keep pages tiny (use short names, few blank lines).
- The example must be sound: every element closed, every img has alt, ids not repeated, every label's "for" points at a real id, CSS that parses.
- Never describe an effect the code does not produce. The "explanation" says in 2 or 3 short sentences what the browser shows and why.
- Be correct above all. Mention a real limit or trap where one exists (browser support, accessibility).
- Each lesson: 2 or 3 sections, each with 2 short paragraphs and exactly one example. 3 takeaways. 3 common mistakes. 4 check questions.
- Check questions test understanding, not memory: at least two ask what a small piece of CSS or HTML does or why something goes wrong. "wrong" answers must be plausible mistakes a student really makes, and all four options must be different.`;

const Lesson = z.object({
  summary: z.string().min(40).max(320),
  sections: z.array(z.object({ heading: z.string().min(3).max(70), paragraphs: z.array(z.string().min(30).max(520)).length(2), example: z.object({ title: z.string().min(3).max(70), code: z.string().min(60).max(880), explanation: z.string().min(30).max(480) }) })).min(2).max(3),
  takeaways: z.array(z.string().min(10).max(160)).length(3),
  mistakes: z.array(z.string().min(10).max(200)).length(3),
  check: z.array(z.object({ question: z.string().min(12).max(300), right: z.string().min(1).max(160), wrong: z.array(z.string().min(1).max(160)).length(3), why: z.string().min(20).max(320) })).length(4),
});
type DraftLesson = z.infer<typeof Lesson>;

function proveExamples(d: DraftLesson): string | null {
  for (const s of d.sections) {
    const problems = checkHtmlExample(s.example.code);
    if (problems.length) return `Example "${s.example.title}" is not a sound page: ${problems.slice(0, 3).join("; ")}`;
    if (!/<!doctype html>/i.test(s.example.code) || !/<html[^>]*\blang=/i.test(s.example.code)) return `Example "${s.example.title}" must start with <!doctype html> and have <html lang="en">.`;
  }
  if (new Set(d.check.map((c) => c.question)).size !== d.check.length) return "Two check questions are the same.";
  for (const c of d.check) if (new Set([c.right, ...c.wrong]).size !== 4) return `A check question has repeated options: ${c.question}`;
  return null;
}

async function draftLesson(m: ModuleSpec, spec: LessonSpec): Promise<DraftLesson> {
  let feedback = "";
  for (let attempt = 1; attempt <= 4; attempt++) {
    const { value } = await generateStructured({ task: "general", promptVersion: "author-html-1", schema: Lesson, temperature: 0.4, maxTokens: 10000, system: STYLE,
      user: `Write the HTML and CSS lesson "${spec.title}" for the module "${m.title}". It must teach: ${spec.brief}${feedback ? `\n\nYour last draft was rejected: ${feedback}\nFix exactly that.` : ""}` });
    const problem = proveExamples(value);
    if (!problem) return value;
    console.log(`  retry ${spec.key} (${attempt}): ${problem.slice(0, 180)}`);
    feedback = problem;
  }
  throw new Error(`could not draft ${spec.key}`);
}

function lessonSource(spec: LessonSpec, d: DraftLesson): string {
  const sections = d.sections.map((s) => `        sec(${q(s.heading)}, [${s.paragraphs.map(q).join(", ")}], { title: ${q(s.example.title)}, code: ${q(s.example.code.trimEnd() + "\n")}, explanation: ${q(s.example.explanation.trim())} }),`).join("\n");
  const checks = d.check.map((c, i) => {
    const at = hashOf(`${spec.key}:${i}`) % 4; const options = [...c.wrong]; options.splice(at, 0, c.right);
    return `        q(${q(c.question)}, [${options.map(q).join(", ")}], ${at}, ${q(c.why)}),`;
  }).join("\n");
  return `    lesson(${q(spec.key)}, ${q(spec.title)}, ${spec.minutes}, {\n      summary: ${q(d.summary)},\n      sections: [\n${sections}\n      ],\n      takeaways: [${d.takeaways.map(q).join(", ")}],\n      mistakes: [${d.mistakes.map(q).join(", ")}],\n      check: [\n${checks}\n      ],\n    }),`;
}

async function lessonsMode(which: string) {
  const picked = HTML_MODULES.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  for (const m of picked) {
    console.log(`Module ${m.key}`);
    const sources: string[] = [];
    for (const spec of m.lessons) { console.log(` lesson ${spec.key}`); sources.push(lessonSource(spec, await draftLesson(m, spec))); }
    writeFileSync(`${DIR}/${m.file}.ts`, `import { lesson, q, sec, type TrackModule } from "../types";\n\n// Drafted by scripts/author-html.mts: every example page was checked for sound markup, CSS and script syntax.\nexport const ${m.export}: TrackModule = {\n  key: ${q(m.key)},\n  title: ${q(m.title)},\n  summary: ${q(m.summary)},\n  lessons: [\n${sources.join("\n")}\n  ],\n};\n`);
    console.log(` wrote ${m.file}.ts`);
  }
}

// ------------------------------------------------------------------------------------------------ problems
const Problem = z.object({
  title: z.string().min(3).max(60), statement: z.string().min(60).max(700),
  starter: z.string().min(80).max(3500), reference: z.string().min(120).max(4500),
  requirements: z.array(z.object({ text: z.string().min(12).max(160), check: z.string().min(8).max(500) })).min(5).max(9),
  commonMistakes: z.array(z.string().min(120).max(4500)).min(4).max(7),
});

// A lesson practice task is a small page: shorter pages, fewer requirements and mistakes keep three tasks per lesson light to ship.
const PracticeProblem = z.object({
  title: z.string().min(3).max(60), statement: z.string().min(40).max(500),
  starter: z.string().min(60).max(1800), reference: z.string().min(100).max(2400),
  requirements: z.array(z.object({ text: z.string().min(12).max(160), check: z.string().min(8).max(400) })).min(3).max(6),
  commonMistakes: z.array(z.string().min(80).max(2400)).min(3).max(5),
});
const PRACTICE_SIZE = "\nSIZE: this is a short practice task. The reference page is at most 40 lines. Give 3 to 6 requirements and 3 to 5 common mistakes. Keep every page small and focused on the one idea.";

// A requirement's check is an expression over the page reader `d` (see PageDoc). It is evaluated in an empty vm context with only these helpers, and anything outside a small vocabulary is refused.
const FORBIDDEN = /\b(process|require|import|eval|Function|globalThis|global|constructor|prototype|__proto__|fetch|XMLHttpRequest|child_process|fs|window|document|this|while|for)\b/;
const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const num = (v: string | null | undefined) => (v === null || v === undefined ? NaN : Number.parseFloat(v));
type Page = Parameters<HtmlChallenge["requirements"][number]["test"]>[0];
const labelled = (d: Page, words: string): Element | null => {
  const label = d.all("label").find((l) => lc(d.text(l)).includes(words));
  const id = label?.getAttribute("for");
  return id ? d.all("input, select, textarea").find((e) => e.getAttribute("id") === id) ?? null : null;
};
const compileCheck = (expr: string): ((d: Page) => boolean) => {
  if (FORBIDDEN.test(expr)) throw new Error(`a requirement check uses a forbidden word: ${expr.slice(0, 120)}`);
  const fn = vm.runInNewContext(`(d) => Boolean(${expr})`, { lc, num, labelled, isNonZeroLength, Number, Math, parseFloat: Number.parseFloat, RegExp }, { timeout: 1000 }) as (d: Page) => boolean;
  return (d) => fn(d);
};

const PAGE_API = `The page reader "d" has: d.all(cssSelector) returns an array of elements; d.one(selector) returns an element or null; d.text(el) returns an element's text; d.hasDoctype (boolean); d.source (the page text); d.style(selector, prop) returns the value the cascade gives that property on the first matching element as written (so var(--x) stays var(--x)), or null; d.styleResolved(selector, prop) is the same but with var() replaced by the custom property on :root; d.styleAny(selector, [props]) returns the first set property of several; d.style(selector, prop, { media: /min-width:\\s*768px/ }) reads a rule inside a matching media query; d.customProp("--brand") returns a custom property defined on :root or null. Elements have getAttribute(name), textContent, children, tagName. Helpers: lc(string) lowercases and trims; num(string) parses a leading number (NaN when none); isNonZeroLength(value) is true for values like "8px" and false for "0" or null; labelled(d, "words") returns the input that a label containing those words points to.`;

const sourceFor = (c: z.infer<typeof Problem>): HtmlChallenge => ({ kind: "html", title: c.title, statement: c.statement, starter: c.starter, reference: c.reference, commonMistakes: c.commonMistakes, requirements: c.requirements.map((r) => ({ text: r.text, test: compileCheck(r.check) })) });

async function draftProblem(label: string, brief: string, role = "that proves a module", schema: z.ZodType<z.infer<typeof Problem>> = Problem, size = "") {
  let feedback = "";
  for (let attempt = 1; attempt <= 5; attempt++) {
    const { value: p } = await generateStructured({ task: "general", promptVersion: "author-html-problem-1", schema, temperature: 0.3, maxTokens: 14000,
      system: `${STYLE}\nYou now write ONE page-building problem ${role}. The student writes or completes ONE HTML page (CSS inside a <style> element). Give: "starter" (the page the editor opens with: a skeleton or the page to style, which must NOT already meet the requirements), "reference" (a correct, complete page that meets EVERY requirement), "requirements" (5 to 9 items, or as the SIZE note says; "text" is the sentence the student reads, concrete and checkable; "check" is a JavaScript EXPRESSION that is true when the page meets it), and "commonMistakes" (4 to 7 complete pages, each the reference with one or two realistic errors a student makes; every requirement must be failed by at least one of them, and every mistake must fail at least one requirement).\n${PAGE_API}\nWrite checks that accept any correct way of doing it (padding or padding-top; border or border-width; px or rem), never a particular spelling. Checks are single expressions: no statements, no loops, no assignments. Example checks: d.all("img").length > 0 && d.all("img").every(i => i.getAttribute("alt") !== null) ; d.hasDoctype ; isNonZeroLength(d.styleAny(".card", ["padding", "padding-top"])) ; d.one("meta[name=viewport]") !== null ; d.all("nav a").length >= 3 ; /^repeat\\(3/.test(lc(d.style(".grid", "grid-template-columns") ?? "")).${size}`,
      user: `${label}. The problem: ${brief}${feedback ? `\n\nYour last draft was rejected: ${feedback}\nFix exactly that.` : ""}` });
    try {
      const ch = sourceFor(p);
      const ref = judgePage(ch, ch.reference);
      if (!ref.passed) throw new Error(`the reference page fails these requirements: ${ref.results.filter((r) => !r.passed).map((r) => r.text).join(" | ")}${ref.note ? ` (page problem: ${ref.note})` : ""}`);
      if (judgePage(ch, ch.starter).passed) throw new Error("the starter page already meets every requirement; it must leave real work to do");
      const failedSomewhere = new Set<number>();
      ch.commonMistakes.forEach((page, i) => {
        const r = judgePage(ch, page);
        if (r.passed) throw new Error(`common mistake ${i + 1} meets every requirement, so it is not a mistake (or a requirement is too weak)`);
        for (const x of r.results) if (!x.passed) failedSomewhere.add(x.index);
      });
      const never = ch.requirements.map((r, i) => (failedSomewhere.has(i) ? null : r.text)).filter(Boolean);
      if (never.length) throw new Error(`no common mistake fails these requirements, add a mistake for each: ${never.join(" | ")}`);
      for (const page of [ch.reference, ch.starter, ...ch.commonMistakes]) { const problems = checkHtmlExample(page); if (problems.length && page === ch.reference) throw new Error(`the reference page is not sound: ${problems.slice(0, 3).join("; ")}`); }
      return p;
    } catch (e) { feedback = (e as Error).message; console.log(`  retry problem (${attempt}): ${feedback.slice(0, 240)}`); }
  }
  throw new Error(`could not draft the problem for ${label}`);
}

async function problemsMode(which: string) {
  const picked = HTML_MODULES.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  mkdirSync(`${DIR}/generated`, { recursive: true });
  for (const m of picked) {
    console.log(`Problem ${m.key}`);
    writeFileSync(`${DIR}/generated/${m.key}.json`, JSON.stringify({ key: m.key, ...(await draftProblem(`Module "${m.title}"`, m.challengeBrief)) }, null, 2) + "\n");
  }
}

const challengeBody = (items: (z.infer<typeof Problem> & { key: string })[]) => items.map((c) => `  ${q(c.key)}: {
    kind: "html",
    title: ${q(c.title)},
    statement: ${q(c.statement)},
    starter: ${q(c.starter)},
    requirements: [
${c.requirements.map((r) => `      { text: ${q(r.text)}, test: (d) => Boolean(${r.check}) },`).join("\n")}
    ],
    reference: ${q(c.reference)},
    commonMistakes: [
${c.commonMistakes.map((m) => `      ${q(m)},`).join("\n")}
    ],
  },`).join("\n");

const FILE_HEAD = (dir: string) => `// @ts-nocheck: the checks are model-drafted expressions over a loosely typed page reader; judgePage treats a check that throws as not met, and CI proves every one against its reference and mistakes.\n/* eslint-disable */\nimport type { HtmlChallenge } from "../types";\nimport { isNonZeroLength } from "../html-check";\n\n// Generated by scripts/author-html.mts from ${dir}. Each requirement is a read-only check of the parsed page; CI proves the reference meets all, the starter does not, and every mistake fails one.\nconst lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();\nconst num = (v: string | null | undefined) => (v === null || v === undefined ? NaN : Number.parseFloat(v));\nconst labelled = (d: Parameters<HtmlChallenge["requirements"][number]["test"]>[0], words: string): Element | null => {\n  const label = d.all("label").find((l) => lc(d.text(l)).includes(words));\n  const id = label?.getAttribute("for");\n  return id ? d.all("input, select, textarea").find((e) => e.getAttribute("id") === id) ?? null : null;\n};\nvoid num; void labelled; void isNonZeroLength;\n\n`;

function indexMode() {
  const dir = `${DIR}/generated`;
  const items = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as z.infer<typeof Problem> & { key: string });
  writeFileSync(`${DIR}/challenges-extra.ts`, `${FILE_HEAD(dir)}export const extraChallenges: Record<string, HtmlChallenge> = {\n${challengeBody(items)}\n};\n`);
  console.log(`wrote ${items.length} problems`);
}

// ------------------------------------------------------------------------------------------------ practice
// Three tasks per lesson (easy, medium, hard): small pages, proven like a module problem. generated/practice/<lessonKey>.json holds the three; practice-index writes html/practice.ts.
const LEVELS = [
  ["easy", "EASY: use only the main idea of this lesson, one clear step. A student who just read the lesson must be able to do it."],
  ["medium", "MEDIUM: use this lesson's idea together with ideas from earlier lessons, and include one trap the lesson warns about."],
  ["hard", "HARD: a real-page task that needs this lesson's idea in a less obvious way, in two or three steps. It must still be doable with what was taught up to this lesson."],
] as const;

async function practiceMode(which: string) {
  const { htmlTrack } = await import("@/lib/languages/html");
  const picked = htmlTrack.modules.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  const all = htmlTrack.modules.flatMap((m) => m.lessons);
  mkdirSync(`${DIR}/generated/practice`, { recursive: true });
  for (const m of picked) for (const l of m.lessons) {
    const file = `${DIR}/generated/practice/${l.key}.json`;
    if (existsSync(file)) continue;
    const before = all.slice(0, all.indexOf(l) + 1).map((x) => x.title).join("; ");
    const tasks: unknown[] = [];
    for (const [level, rule] of LEVELS) {
      console.log(`Practice ${l.key} ${level}`);
      const brief = `The lesson "${l.title}" in module "${m.title}" taught: ${l.lesson.summary} Key points: ${l.lesson.takeaways.join(" ")} Common mistakes: ${l.lesson.mistakes.join(" ")}\nHTML and CSS taught so far, in order: ${before}. Need nothing taught later.\n${rule}\nUse a different small page from the lesson's own examples (a college notice, a canteen menu, a club poster, a result card, a signup form, a timetable). The starter is a small page with real work left to do.`;
      tasks.push({ key: l.key, ...(await draftProblem(`Practice for "${l.title}"`, brief, "that gives a student practice on one lesson", PracticeProblem, PRACTICE_SIZE)) });
    }
    writeFileSync(file, JSON.stringify(tasks, null, 2) + "\n");
  }
}

function practiceIndexMode() {
  const dir = `${DIR}/generated/practice`;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const body = files.map((f) => {
    const items = (JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as (z.infer<typeof Problem> & { key: string })[]).map((c, i) => ({ ...c, key: String(i) }));
    return `  ${q(f.replace(/\.json$/, ""))}: Object.values({\n${challengeBody(items)}\n}),`;
  }).join("\n");
  writeFileSync(`${DIR}/practice.ts`, `${FILE_HEAD(dir)}export const lessonPractice: Record<string, HtmlChallenge[]> = {\n${body}\n};\n`);
  console.log(`wrote practice for ${files.length} lessons`);
}

// ------------------------------------------------------------------------------------------------ module practice
// Three real-world challenges after each module, proven like lesson practice. generated/module-practice/<moduleKey>.json; `module-index` collects them.
async function modulePracticeMode(which: string) {
  const { htmlTrack } = await import("@/lib/languages/html");
  const picked = htmlTrack.modules.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  mkdirSync(`${DIR}/generated/module-practice`, { recursive: true });
  for (const m of picked) {
    const file = `${DIR}/generated/module-practice/${m.key}.json`;
    if (existsSync(file)) continue;
    const taught = htmlTrack.modules.slice(0, htmlTrack.modules.indexOf(m) + 1).flatMap((x) => x.lessons.map((l) => l.title)).join("; ");
    const tasks: unknown[] = [];
    for (const [level, rule] of LEVELS) {
      console.log(`Module challenge ${m.key} ${level}`);
      const brief = `A PRACTICAL, job-like challenge after the module "${m.title}" (${m.summary}). It must combine at least two of these lessons: ${m.lessons.map((l) => l.title).join("; ")}. Taught so far: ${taught}. Need nothing taught later.\n${rule.replace(/this lesson/g, "this module")}\nOpen with a realistic request from a workplace in India (a clinic, a shop, a college office, a delivery firm). Do not repeat the module test problem${m.challenge ? ` "${m.challenge.title}"` : ""} or an earlier one of: ${tasks.map((t) => (t as { title: string }).title).join("; ") || "none"}. The starter is a small page with real work left to do.`;
      tasks.push({ key: m.key, ...(await draftProblem(`Challenge for module "${m.title}"`, brief, "that gives a student a practical challenge after a whole module", PracticeProblem, PRACTICE_SIZE)) });
    }
    writeFileSync(file, JSON.stringify(tasks, null, 2) + "\n");
  }
}

function moduleIndexMode() {
  const dir = `${DIR}/generated/module-practice`;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const body = files.map((f) => {
    const items = (JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as (z.infer<typeof Problem> & { key: string })[]).map((c, i) => ({ ...c, key: String(i) }));
    return `  ${q(f.replace(/\.json$/, ""))}: Object.values({\n${challengeBody(items)}\n}),`;
  }).join("\n");
  writeFileSync(`${DIR}/module-practice.ts`, `${FILE_HEAD(dir)}export const modulePractice: Record<string, HtmlChallenge[]> = {\n${body}\n};\n`);
  console.log(`wrote challenges for ${files.length} modules`);
}

const [mode, which = "all"] = process.argv.slice(2);
if (mode === "lessons") await lessonsMode(which);
else if (mode === "problems") await problemsMode(which);
else if (mode === "index") indexMode();
else if (mode === "practice") await practiceMode(which);
else if (mode === "practice-index") practiceIndexMode();
else if (mode === "module-practice") await modulePracticeMode(which);
else if (mode === "module-index") moduleIndexMode();
else throw new Error("usage: author:html <lessons|problems|index|practice|practice-index> [moduleKey|all]");

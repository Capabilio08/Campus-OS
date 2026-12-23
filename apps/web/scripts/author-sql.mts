// SQL authoring pipeline. The model DRAFTS; the real SQL engine (the same sql.js the students use) PROVES. Every example is a setup script plus one final query, and the result shown in a
// lesson is the engine's, never the model's claim. A module problem's datasets are checked: the reference runs on all of them, returns rows, and every common mistake is caught.
//   npm run author:sql -- lessons <moduleKey|all>     draft lessons -> lib/languages/sql/<file>.ts
//   npm run author:sql -- problems <moduleKey|all>    draft the module problem -> lib/languages/sql/generated/<module>.json
//   npm run author:sql -- index                       collect generated/*.json into challenges-extra.ts
// Analogies use the shared script: npm run author -- analogies sql
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { generateStructured as generate, type StructuredRequest } from "@/lib/ai/llm";
import { buildSeedSql } from "@/lib/arena-workstations/engines/seed-sql";
import { hasSecondStatement, runSqlLocal } from "@/lib/workplace/sql/local-runner";
import { judgeSqlChallenge } from "@/lib/languages/sql-judge";
import type { SqlChallenge } from "@/lib/languages/types";
import type { LessonSpec, ModuleSpec } from "./authoring/c-modules";
import { SQL_MODULES } from "./authoring/sql-modules";

const NO_FALLBACK = { ...process.env, LLM_PROVIDER: process.env.AUTHOR_PROVIDER || "anthropic", LLM_MODEL: process.env.AUTHOR_MODEL || "claude-sonnet-5-5", LLM_FALLBACK_PROVIDER: "", LLM_FALLBACK_MODEL: "", GROQ_FALLBACK_MODEL: "", LLM_FALLBACK2_PROVIDER: "", LLM_FALLBACK2_MODEL: "" };
const generateStructured = <T,>(req: StructuredRequest<T>) => generate(req, { env: NO_FALLBACK, repairs: 3 });

const DIR = "lib/languages/sql";
const q = (s: string) => JSON.stringify(s);
const hashOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const STYLE = `You write SQL lessons for first-generation college students in India (tier-2 and tier-3 colleges) who have English as a second language and little patience for theory. Rules:
- Short sentences, at most 20 words. Plain words. Explain a new term the first time it appears. No idioms.
- Teach with small examples. Every example has a "setup" (CREATE TABLE and INSERT statements for 1 to 3 tiny tables of 4 to 10 rows, plus any statements the lesson is about) and ONE final "query" (a single SELECT ending with a semicolon) that shows the result. The example runs on SQLite, so use portable SQL that also works on PostgreSQL where possible: INTEGER and TEXT columns, dates as 'YYYY-MM-DD' text, no AUTOINCREMENT, no PRAGMA, no current date or time, no random values. Every statement ends with a semicolon. Give the final query a deterministic ORDER BY.
- Never put the result of the query in your text: it is added by running the query.
- Be correct above all. Mention a real limit or trap where one exists (for example a difference between SQLite and other databases).
- Each lesson: 2 or 3 sections, each with 2 short paragraphs and exactly one example. 3 takeaways. 3 common mistakes. 4 check questions.
- Check questions test understanding, not memory, and are about ideas and rules (what a clause does, why a result is wrong), not about guessing long result tables. "wrong" answers must be plausible mistakes a student really makes, and all four options must be different.`;

const Lesson = z.object({
  summary: z.string().min(40).max(320),
  sections: z.array(z.object({ heading: z.string().min(3).max(70), paragraphs: z.array(z.string().min(30).max(520)).length(2), example: z.object({ title: z.string().min(3).max(70), setup: z.string().min(30).max(900), query: z.string().min(10).max(420), explanation: z.string().min(30).max(420) }) })).min(2).max(3),
  takeaways: z.array(z.string().min(10).max(160)).length(3),
  mistakes: z.array(z.string().min(10).max(200)).length(3),
  check: z.array(z.object({ question: z.string().min(12).max(300), right: z.string().min(1).max(160), wrong: z.array(z.string().min(1).max(160)).length(3), why: z.string().min(20).max(320) })).length(4),
});
type DraftLesson = z.infer<typeof Lesson>;
type Out = { code: string; out: string };

const cell = (v: unknown) => (v === null ? "NULL" : String(v));
async function proveExamples(d: DraftLesson): Promise<{ problem: string | null; outs: Out[] }> {
  const outs: Out[] = [];
  for (const s of d.sections) {
    const label = `Example "${s.example.title}"`;
    const query = s.example.query.trim();
    if (hasSecondStatement(query)) return { problem: `${label}: the final query must be ONE statement.`, outs };
    if (!/^(select|with)\b/i.test(query)) return { problem: `${label}: the final query must be a SELECT.`, outs };
    const setup = s.example.setup.trim();
    const [res] = await runSqlLocal(setup, [query]);
    if (!res) return { problem: `${label}: no result.`, outs };
    if ("error" in res) return { problem: `${label} fails on the SQL engine: ${res.error}`, outs };
    if (res.rows.length === 0) return { problem: `${label} returns no rows. Change the data or the query so it shows something.`, outs };
    const shown = res.rows.slice(0, 8).map((r) => r.map(cell).join(", ")).join(" / ");
    outs.push({ code: `${setup}\n\n${query.endsWith(";") ? query : query + ";"}\n`, out: `${res.columns.join(", ")}: ${shown}${res.rows.length > 8 ? " / ..." : ""}` });
  }
  if (new Set(d.check.map((c) => c.question)).size !== d.check.length) return { problem: "Two check questions are the same.", outs };
  for (const c of d.check) if (new Set([c.right, ...c.wrong]).size !== 4) return { problem: `A check question has repeated options: ${c.question}`, outs };
  return { problem: null, outs };
}

async function draftLesson(m: ModuleSpec, spec: LessonSpec) {
  let feedback = "";
  for (let attempt = 1; attempt <= 4; attempt++) {
    const { value } = await generateStructured({ task: "general", promptVersion: "author-sql-1", schema: Lesson, temperature: 0.4, maxTokens: 10000, system: STYLE,
      user: `Write the SQL lesson "${spec.title}" for the module "${m.title}". It must teach: ${spec.brief}${feedback ? `\n\nYour last draft was rejected: ${feedback}\nFix exactly that.` : ""}` });
    const { problem, outs } = await proveExamples(value);
    if (!problem) return { d: value, outs };
    console.log(`  retry ${spec.key} (${attempt}): ${problem.slice(0, 180)}`);
    feedback = problem;
  }
  throw new Error(`could not draft ${spec.key}`);
}

function lessonSource(spec: LessonSpec, d: DraftLesson, outs: Out[]): string {
  const sections = d.sections.map((s, i) => `        sec(${q(s.heading)}, [${s.paragraphs.map(q).join(", ")}], { title: ${q(s.example.title)}, code: ${q(outs[i].code)}, explanation: ${q(`${s.example.explanation.trim()} Result (${outs[i].out})`)} }),`).join("\n");
  const checks = d.check.map((c, i) => {
    const at = hashOf(`${spec.key}:${i}`) % 4; const options = [...c.wrong]; options.splice(at, 0, c.right);
    return `        q(${q(c.question)}, [${options.map(q).join(", ")}], ${at}, ${q(c.why)}),`;
  }).join("\n");
  return `    lesson(${q(spec.key)}, ${q(spec.title)}, ${spec.minutes}, {\n      summary: ${q(d.summary)},\n      sections: [\n${sections}\n      ],\n      takeaways: [${d.takeaways.map(q).join(", ")}],\n      mistakes: [${d.mistakes.map(q).join(", ")}],\n      check: [\n${checks}\n      ],\n    }),`;
}

async function lessonsMode(which: string) {
  const picked = SQL_MODULES.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  for (const m of picked) {
    console.log(`Module ${m.key}`);
    const sources: string[] = [];
    for (const spec of m.lessons) { console.log(` lesson ${spec.key}`); const { d, outs } = await draftLesson(m, spec); sources.push(lessonSource(spec, d, outs)); }
    writeFileSync(`${DIR}/${m.file}.ts`, `import { lesson, q, sec, type TrackModule } from "../types";\n\n// Drafted by scripts/author-sql.mts: every example was run on the SQL engine and its result is the real one.\nexport const ${m.export}: TrackModule = {\n  key: ${q(m.key)},\n  title: ${q(m.title)},\n  summary: ${q(m.summary)},\n  lessons: [\n${sources.join("\n")}\n  ],\n};\n`);
    console.log(` wrote ${m.file}.ts`);
  }
}

// ------------------------------------------------------------------------------------------------ problems
const Table = z.object({ name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), columns: z.array(z.object({ name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), type: z.enum(["number", "text", "date"]) })).min(2).max(7), rows: z.array(z.array(z.union([z.string().max(60), z.number(), z.null()]))).min(5).max(14) });
const Problem = z.object({
  title: z.string().min(3).max(60), statement: z.string().min(60).max(800),
  mode: z.enum(["query", "script"]), ordered: z.boolean(),
  datasets: z.array(z.array(Table).min(1).max(3)).length(3),
  reference: z.string().min(15).max(1500), probes: z.array(z.string().min(10).max(400)).max(4),
  starter: z.string().min(5).max(400), commonMistakes: z.array(z.string().min(10).max(1500)).min(3).max(4),
});

async function draftProblem(label: string, brief: string, role = "that proves a module") {
  let feedback = "";
  for (let attempt = 1; attempt <= 5; attempt++) {
    const { value: p } = await generateStructured({ task: "general", promptVersion: "author-sql-problem-1", schema: Problem, temperature: 0.3, maxTokens: 9000,
      system: `${STYLE}\nYou now write ONE SQL problem ${role}. The student writes ${"a single SELECT (mode query) or a script of changes (mode script)"}. Give exactly 3 datasets: the SAME tables and columns each time, with different rows. Dataset 1 is shown to the student (at most 10 rows per table); datasets 2 and 3 are hidden variants with different values that include edge cases (ties, NULLs, a group of size one, an empty match). Every row has a value for every column (null only where the problem needs NULL). "statement" says exactly which columns to return, in which order, and how to sort, so there is only one right answer. "reference" is the correct solution. In mode script, "reference" is a script of statements (INSERT, UPDATE, DELETE, ALTER TABLE, CREATE INDEX or CREATE TABLE) and "probes" are 2 to 4 read-only SELECT statements that look at the result; in mode query leave "probes" empty. "starter" is a comment listing the tables, then the start of an answer. "commonMistakes" are 3 or 4 complete wrong answers a student plausibly writes (wrong join, missing condition, WHERE instead of HAVING, ignoring NULL or ties); each must give a DIFFERENT result from the reference on at least one dataset but still run without errors. ordered is true when row order is part of the answer.`,
      user: `${label}. The problem: ${brief}${feedback ? `\n\nYour last draft was rejected: ${feedback}\nFix exactly that.` : ""}` });
    try {
      const shape = (d: z.infer<typeof Table>[]) => JSON.stringify(d.map((t) => [t.name, t.columns.map((c) => `${c.name}:${c.type}`)]));
      for (const d of p.datasets) if (shape(d) !== shape(p.datasets[0])) throw new Error("the 3 datasets do not have the same tables and columns");
      for (const d of p.datasets) for (const t of d) for (const r of t.rows) if (r.length !== t.columns.length) throw new Error(`a row of table ${t.name} has ${r.length} values for ${t.columns.length} columns`);
      for (const t of p.datasets[0]) if (t.rows.length > 10) throw new Error(`the shown table ${t.name} has more than 10 rows`);
      if (p.mode === "script" && p.probes.length < 2) throw new Error("a script problem needs at least 2 probes");
      if (p.mode === "query" && p.probes.length) throw new Error("a query problem has no probes");
      const ch: SqlChallenge = { kind: "sql", title: p.title, statement: p.statement, mode: p.mode, datasets: p.datasets, ordered: p.ordered, reference: p.reference, probes: p.probes, starter: p.starter, commonMistakes: p.commonMistakes };
      if (p.mode === "query") {
        if (hasSecondStatement(p.reference)) throw new Error("the reference must be ONE statement");
        for (const [i, d] of p.datasets.entries()) {
          const [res] = await runSqlLocal(buildSeedSql(d), [p.reference]);
          if (!res || "error" in res) throw new Error(`the reference fails on dataset ${i + 1}: ${res && "error" in res ? res.error : "no result"}`);
          if (res.rows.length === 0) throw new Error(`the reference returns no rows on dataset ${i + 1}; the answer must not be empty`);
        }
      }
      const ref = await judgeSqlChallenge(ch, p.reference, "submit");
      if (!ref.passed) throw new Error(`the reference does not pass its own problem: ${ref.rows.map((r) => r.message).filter(Boolean).join("; ").slice(0, 300)}`);
      for (const wrong of p.commonMistakes) {
        const r = await judgeSqlChallenge(ch, wrong, "submit");
        if (r.passed) throw new Error(`this common mistake gives the same result as the reference on every dataset, so it is not a mistake: ${wrong.slice(0, 200)}`);
        const failed = r.rows.map((x) => x.message).filter((x): x is string => !!x && /failed/i.test(x));
        if (failed.length === r.rows.length) throw new Error(`this common mistake does not even run: ${failed[0].slice(0, 200)}`);
      }
      return ch;
    } catch (e) { feedback = (e as Error).message; console.log(`  retry problem (${attempt}): ${feedback.slice(0, 220)}`); }
  }
  throw new Error(`could not draft the problem for ${label}`);
}

async function problemsMode(which: string) {
  const picked = SQL_MODULES.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  mkdirSync(`${DIR}/generated`, { recursive: true });
  for (const m of picked) {
    console.log(`Problem ${m.key}`);
    writeFileSync(`${DIR}/generated/${m.key}.json`, JSON.stringify({ key: m.key, ...(await draftProblem(`Module "${m.title}"`, m.challengeBrief)) }, null, 2) + "\n");
  }
}

// ------------------------------------------------------------------------------------------------ practice
// Three graded tasks for every lesson (easy, medium, hard), proven the same way as a module problem. Written to generated/practice/<lessonKey>.json; `practice-index` collects them.
const LEVELS = [
  ["easy", "EASY: use only the main idea of this lesson, on one or two tables, one clear step. A student who just read the lesson must be able to solve it."],
  ["medium", "MEDIUM: use this lesson's idea together with ideas from earlier lessons, and include one trap the lesson warns about (NULL, a tie, a duplicate, a missing match)."],
  ["hard", "HARD: a placement-interview style task that needs this lesson's idea in a less obvious way, in two or three steps. It must still be solvable with the SQL taught up to this lesson."],
] as const;

async function practiceMode(which: string) {
  const { sqlTrack } = await import("@/lib/languages/sql");
  const picked = sqlTrack.modules.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  const all = sqlTrack.modules.flatMap((m) => m.lessons);
  mkdirSync(`${DIR}/generated/practice`, { recursive: true });
  for (const m of picked) for (const l of m.lessons) {
    const file = `${DIR}/generated/practice/${l.key}.json`;
    if (existsSync(file)) continue;
    const before = all.slice(0, all.indexOf(l) + 1).map((x) => x.title).join("; ");
    const tasks: unknown[] = [];
    for (const [level, rule] of LEVELS) {
      console.log(`Practice ${l.key} ${level}`);
      const brief = `The lesson "${l.title}" in module "${m.title}" taught: ${l.lesson.summary} Key points: ${l.lesson.takeaways.join(" ")} Common mistakes: ${l.lesson.mistakes.join(" ")}\nSQL taught so far, in order: ${before}. Do not need anything taught later.\n${rule}\nA different story and different tables from the lesson's own examples where you can (employees, orders, students, products, bookings, matches, tickets). Mode "query" unless the lesson is about changing data (then mode "script").`;
      tasks.push(await draftProblem(`Practice for "${l.title}"`, brief, "that gives a student practice on one lesson"));
    }
    writeFileSync(file, JSON.stringify(tasks, null, 2) + "\n");
  }
}

function practiceIndexMode() {
  const dir = `${DIR}/generated/practice`;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const body = files.map((f) => `  ${q(f.replace(/\.json$/, ""))}: ${readFileSync(`${dir}/${f}`, "utf8").trim()},`).join("\n");
  writeFileSync(`${DIR}/practice.ts`, `import type { SqlChallenge } from "../types";\n\n// Generated by scripts/author-sql.mts practice-index from ${dir}: three tasks per lesson (easy, medium, hard), each run on the SQL engine. The expected result is never stored.\nexport const lessonPractice: Record<string, SqlChallenge[]> = {\n${body}\n};\n`);
  console.log(`wrote practice for ${files.length} lessons`);
}

function indexMode() {
  const dir = `${DIR}/generated`;
  const items = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as SqlChallenge & { key: string });
  const challenges = Object.fromEntries(items.map(({ key, ...c }) => [key, c]));
  writeFileSync(`${DIR}/challenges-extra.ts`, `import type { SqlChallenge } from "../types";\n\n// Generated by scripts/author-sql.mts index from ${dir}. The expected result is never stored: it is the reference run on the same data.\nexport const extraChallenges: Record<string, SqlChallenge> = ${JSON.stringify(challenges, null, 2)};\n`);
  console.log(`wrote ${items.length} problems`);
}

// ------------------------------------------------------------------------------------------------ module practice
// Three real-world challenges after each module, proven like lesson practice. generated/module-practice/<moduleKey>.json; `module-index` collects them.
async function modulePracticeMode(which: string) {
  const { sqlTrack } = await import("@/lib/languages/sql");
  const picked = sqlTrack.modules.filter((m) => which === "all" || m.key === which);
  if (picked.length === 0) throw new Error("no such module");
  mkdirSync(`${DIR}/generated/module-practice`, { recursive: true });
  for (const m of picked) {
    const file = `${DIR}/generated/module-practice/${m.key}.json`;
    if (existsSync(file)) continue;
    const taught = sqlTrack.modules.slice(0, sqlTrack.modules.indexOf(m) + 1).flatMap((x) => x.lessons.map((l) => l.title)).join("; ");
    const tasks: unknown[] = [];
    for (const [level, rule] of LEVELS) {
      console.log(`Module challenge ${m.key} ${level}`);
      const brief = `A PRACTICAL, job-like challenge after the module "${m.title}" (${m.summary}). It must combine at least two of these lessons: ${m.lessons.map((l) => l.title).join("; ")}. Taught so far: ${taught}. Need nothing taught later.\n${rule.replace(/this lesson/g, "this module")}\nOpen with a realistic request from a workplace in India (a clinic, a shop, a college office, a delivery firm). Do not repeat the module test problem${m.challenge ? ` "${m.challenge.title}"` : ""} or an earlier one of: ${tasks.map((t) => (t as { title: string }).title).join("; ") || "none"}. Mode "query" unless the module is about changing data (then mode "script").`;
      tasks.push(await draftProblem(`Challenge for module "${m.title}"`, brief, "that gives a student a practical challenge after a whole module"));
    }
    writeFileSync(file, JSON.stringify(tasks, null, 2) + "\n");
  }
}

function moduleIndexMode() {
  const dir = `${DIR}/generated/module-practice`;
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const body = files.map((f) => `  ${q(f.replace(/\.json$/, ""))}: ${readFileSync(`${dir}/${f}`, "utf8").trim()},`).join("\n");
  writeFileSync(`${DIR}/module-practice.ts`, `import type { SqlChallenge } from "../types";\n\n// Generated by scripts/author-sql.mts module-index from ${dir}: three practical challenges after each module, each run on the SQL engine.\nexport const modulePractice: Record<string, SqlChallenge[]> = {\n${body}\n};\n`);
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
else throw new Error("usage: author:sql <lessons|problems|index|practice|practice-index> [moduleKey|all]");

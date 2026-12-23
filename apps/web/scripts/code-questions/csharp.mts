// Source snippets for the C# code-reading questions. The generator runs them; the answers are NOT written here. Only the modules added with scripts/author-lang.mts have a bank.
import type { Language, Spec } from "../gen-code-questions.mts";
import { extra } from "./csharp-extra";

export const lang: Language = {
  language: "csharp",
  show: (s) => (s.top ? `${s.top.trim()}\n\n` : "") + "class Program {\n    static void Main() {\n" + s.body.trim().split("\n").map((l) => `        ${l}`).join("\n") + "\n    }\n}",
  wrap: (shown) => `using System;\nusing System.Collections.Generic;\nusing System.Linq;\nusing System.Text;\n\n${shown}\n`,
};

export const specs: Spec[] = [...extra];

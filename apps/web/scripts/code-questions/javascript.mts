// Source snippets for the JavaScript code-reading questions. The generator runs them; the answers are NOT written here. Only the modules added with scripts/author-lang.mts have a bank.
import type { Language, Spec } from "../gen-code-questions.mts";
import { extra } from "./javascript-extra";

export const lang: Language = {
  language: "javascript",
  show: (s) => s.body.trim(),
  wrap: (shown) => `${shown}\n`,
};

export const specs: Spec[] = [...extra];

/**
 * Reads a model's JSON reply. Strict parsing first. Only when that fails, it undoes the specific damage seen from gpt-oss on Amazon Bedrock and
 * similar endpoints: reasoning wrapped in tags, code fences, prose around the object, a doubled opening or closing brace, and trailing commas.
 * It never invents content: a reply that is cut off still fails, so the caller retries. The result is still checked against the caller's schema.
 */
/** How far into a reply the real object may begin. */
const JUNK_PREFIX_LIMIT = 12;

export function parseModelJson(text: string): { ok: true; value: unknown } | { ok: false } {
  const base = text
    .replace(/<(reasoning|think|thinking)>[\s\S]*?<\/\1>/gi, "")
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, "")
    .trim();

  const attempt = (s: string): { ok: true; value: unknown } | null => {
    try {
      return { ok: true, value: JSON.parse(s) };
    } catch {
      return null;
    }
  };

  const strict = attempt(base);
  if (strict) return strict;

  const first = base.indexOf("{");
  const last = base.lastIndexOf("}");
  if (first < 0 || last <= first) return { ok: false };
  const object = base.slice(first, last + 1);
  // The damage is a few junk characters in front of the real object ("{\n{ ..." or '{"{"points": ...'), sometimes with a stray brace at the end.
  // So also try starting at each later brace near the beginning, with and without one closing brace. Only a start within the first characters counts:
  // a nested object further in must never be mistaken for the whole reply.
  const starts = [0];
  for (let i = object.indexOf("{", 1); i > 0 && i <= JUNK_PREFIX_LIMIT; i = object.indexOf("{", i + 1)) starts.push(i);
  for (const at of starts) {
    const s = object.slice(at);
    for (const c of [s, s.replace(/\}\s*(?=\}$)/, "")]) {
      const read = attempt(c) ?? attempt(withoutTrailingCommas(c));
      if (read) return read;
    }
  }
  return { ok: false };
}

/** Removes a comma that sits before a closing brace or bracket, but never inside a string. */
function withoutTrailingCommas(s: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      out += c;
      if (c === "\\") out += s[++i] ?? "";
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    if (c === "," && /^\s*[}\]]/.test(s.slice(i + 1))) continue;
    out += c;
  }
  return out;
}

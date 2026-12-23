import { describe, expect, it } from "vitest";
import { parseModelJson } from "./loose-json";

const ok = (text: string) => {
  const r = parseModelJson(text);
  return r.ok ? r.value : "FAILED";
};

describe("parseModelJson", () => {
  it("reads clean JSON and fenced JSON", () => {
    expect(ok('{"a":1}')).toEqual({ a: 1 });
    expect(ok('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("repairs the doubled opening brace seen from gpt-oss on Bedrock", () => {
    expect(ok('{\n{\n  "simple": "x",\n  "n": 2\n}')).toEqual({ simple: "x", n: 2 });
  });

  it("repairs a doubled closing brace and both together", () => {
    expect(ok('{"a":{"b":1}}\n}')).toEqual({ a: { b: 1 } });
    expect(ok('{\n{"a":1}\n}\n')).toEqual({ a: 1 });
  });

  it("repairs the quote-and-brace prefix seen from gpt-oss on Bedrock", () => {
    expect(ok('{"{"points":[{"heading":"a","detail":"b"}],"limits":"c"}')).toEqual({ points: [{ heading: "a", detail: "b" }], limits: "c" });
  });

  it("never takes a nested object further in for the whole reply", () => {
    expect(parseModelJson('{"title":"x" oops broken, "inner":{"a":1}}').ok).toBe(false);
  });

  it("drops reasoning tags and prose around the object", () => {
    expect(ok('<reasoning>let me think {not json}</reasoning>{"a":1}')).toEqual({ a: 1 });
    expect(ok('Here is the JSON:\n{"a":1}\nHope this helps.')).toEqual({ a: 1 });
  });

  it("removes trailing commas without touching commas inside strings", () => {
    expect(ok('{"a":[1,2,],"b":"x, }",}')).toEqual({ a: [1, 2], b: "x, }" });
  });

  it("does not invent an answer for a cut-off or non-JSON reply", () => {
    for (const bad of ['{"a":[1,2', "I cannot help with that.", "", "{"]) expect(parseModelJson(bad).ok).toBe(false);
  });
});

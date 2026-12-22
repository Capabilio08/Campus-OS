import { describe, expect, it } from "vitest";
import { buildPathLine } from "./path-line";

const node = (key: string, type: "SPINE" | "GROUP" | "TOPIC", parentKey: string | null, y: number, over: object = {}) =>
  ({ key, type, parentKey, title: key, progress: 0, topics: 1, assessedTopics: 0, status: "NOT_ASSESSED" as const, box: { x: 0, y, w: 1, h: 1 }, ...over });

describe("buildPathLine", () => {
  it("orders stations, marks the first unfinished one as here, and lists its open topics with Learning first", () => {
    const line = buildPathLine([
      node("core", "SPINE", null, 2),
      node("base", "SPINE", null, 1, { progress: 100 }),
      node("last", "SPINE", null, 3),
      node("g", "GROUP", "core", 2),
      node("a", "TOPIC", "g", 1),
      node("b", "TOPIC", "g", 2, { status: "LEARNING" }),
      node("c", "TOPIC", "g", 3, { status: "LOCKED" }),
    ]);
    expect(line.map((s) => [s.key, s.state])).toEqual([["base", "done"], ["core", "here"], ["last", "ahead"]]);
    expect(line[1].upNext).toEqual([{ title: "b", learning: true }, { title: "a", learning: false }]);
  });
  it("has no stations for an empty map", () => expect(buildPathLine([])).toEqual([]));
});

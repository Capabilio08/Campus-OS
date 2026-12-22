import { describe, expect, it } from "vitest";
import { OptionalVisual, VisualSchema, containsVisual, scalePoints } from "./visual";

describe("VisualSchema", () => {
  it("accepts a worked table and turns numbers into text", () => {
    const v = VisualSchema.parse({ type: "table", caption: "A join on dept_id", tables: [{ name: "Employees", columns: ["id", "dept"], rows: [[1, "A"], [2, "B"]] }] });
    expect(v.type === "table" && v.tables[0].rows[0]).toEqual(["1", "A"]);
  });

  it("rejects a table whose rows do not match its columns", () => {
    expect(VisualSchema.safeParse({ type: "table", caption: "Bad table", tables: [{ name: "T", columns: ["a", "b"], rows: [["only one"]] }] }).success).toBe(false);
  });

  it("drops a bad visual instead of failing the whole section", () => {
    expect(OptionalVisual.parse({ type: "flow", caption: "x", steps: [{ label: "one step only" }] })).toBeUndefined();
    expect(OptionalVisual.parse({ type: "nonsense" })).toBeUndefined();
    expect(OptionalVisual.parse(undefined)).toBeUndefined();
  });

  it("accepts a flow and a graph sketch", () => {
    expect(VisualSchema.safeParse({ type: "flow", caption: "Order of evaluation", steps: [{ label: "FROM" }, { label: "WHERE" }, { label: "SELECT" }] }).success).toBe(true);
    expect(VisualSchema.safeParse({ type: "graph", caption: "Stress against strain", xLabel: "Strain", yLabel: "Stress", series: [{ name: "Mild steel", points: [[0, 0], [1, 5], [2, 6]] }] }).success).toBe(true);
  });
});

describe("containsVisual", () => {
  it("finds a diagram anywhere in a kit or module", () => {
    expect(containsVisual({ lesson: [{ heading: "a", body: "b" }, { heading: "c", body: "d", visual: { type: "flow" } }] })).toBe(true);
    expect(containsVisual({ lesson: [{ heading: "a", body: "b" }] })).toBe(false);
  });
});

describe("scalePoints", () => {
  it("maps into the box with y going up", () => {
    expect(scalePoints([{ points: [[0, 0], [10, 10]] }], 100, 50)).toEqual([[[0, 50], [100, 0]]]);
  });
  it("centres a flat series instead of dividing by zero", () => {
    expect(scalePoints([{ points: [[0, 5], [10, 5]] }], 100, 50)[0].map((p) => p[1])).toEqual([25, 25]);
  });
});

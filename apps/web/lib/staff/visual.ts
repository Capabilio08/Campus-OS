import { z } from "zod";

// A diagram is data, drawn by the app (components/staff/Visual.tsx), never a picture from an image model: model-drawn technical
// pictures come out with wrong labels. A diagram that fails these checks is dropped (.catch) and the section keeps its text.
const cell = z.union([z.string(), z.number()]).transform((v) => String(v).slice(0, 40));

const TableSchema = z
  .object({ name: z.string().min(1).max(40), columns: z.array(z.string().min(1).max(30)).min(1).max(6), rows: z.array(z.array(cell)).min(1).max(6) })
  .refine((t) => t.rows.every((r) => r.length === t.columns.length), { message: "every row must have one cell per column" });

export const VisualSchema = z.discriminatedUnion("type", [
  // the small input tables of an example and, last, the result of the operation
  z.object({ type: z.literal("table"), caption: z.string().min(3).max(200), tables: z.array(TableSchema).min(1).max(3) }),
  // an order of steps, or the blocks of a system
  z.object({ type: z.literal("flow"), caption: z.string().min(3).max(200), steps: z.array(z.object({ label: z.string().min(1).max(60), note: z.string().max(120).optional() })).min(2).max(8) }),
  // a qualitative sketch of a curve: the points are illustrative, and the drawing says so
  z.object({
    type: z.literal("graph"),
    caption: z.string().min(3).max(200),
    xLabel: z.string().min(1).max(40),
    yLabel: z.string().min(1).max(40),
    series: z.array(z.object({ name: z.string().min(1).max(40), points: z.array(z.tuple([z.number(), z.number()])).min(2).max(24) })).min(1).max(3),
  }),
]);
export type Visual = z.infer<typeof VisualSchema>;

/** For a schema field: a visual that does not pass is simply absent. */
export const OptionalVisual = VisualSchema.optional().catch(undefined);

/** Pure. Whether any section of a kit or module carries a diagram (content written before diagrams existed has none). */
export function containsVisual(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(containsVisual);
  if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (o.visual && typeof o.visual === "object") return true;
    return Object.values(o).some(containsVisual);
  }
  return false;
}

/** Pure. Maps graph points to SVG coordinates inside a plot box; a flat series is centred instead of dividing by zero. */
export function scalePoints(series: { points: [number, number][] }[], width: number, height: number): [number, number][][] {
  const all = series.flatMap((s) => s.points);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fx = (x: number) => (x1 === x0 ? width / 2 : ((x - x0) / (x1 - x0)) * width);
  const fy = (y: number) => (y1 === y0 ? height / 2 : height - ((y - y0) / (y1 - y0)) * height);
  return series.map((s) => s.points.map(([x, y]) => [Math.round(fx(x) * 10) / 10, Math.round(fy(y) * 10) / 10] as [number, number]));
}

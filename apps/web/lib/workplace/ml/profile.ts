// What a data scientist looks at before writing any code: each column's type, gaps and range. Pure, computed from the ticket's own file.
import { parseCsv } from "@/lib/curriculum/template/csv";

export interface ColumnProfile {
  name: string;
  kind: "number" | "text";
  missing: number;
  distinct: number;
  /** numbers only */
  min?: number;
  max?: number;
  mean?: number;
}
export interface DataProfile { columns: ColumnProfile[]; rows: string[][] }

export function profileCsv(text: string): DataProfile {
  const [head, ...body] = parseCsv(text).map((r) => r.cells);
  if (!head) return { columns: [], rows: [] };
  const columns = head.map((name, i): ColumnProfile => {
    const filled = body.map((r) => r[i] ?? "").filter((v) => v !== "");
    const nums = filled.map(Number);
    const numeric = filled.length > 0 && nums.every(Number.isFinite);
    const base = { name, missing: body.length - filled.length, distinct: new Set(filled).size };
    return numeric ? { ...base, kind: "number", min: Math.min(...nums), max: Math.max(...nums), mean: nums.reduce((a, b) => a + b, 0) / nums.length } : { ...base, kind: "text" };
  });
  return { columns, rows: body };
}

// The student's roadmap folded into one line of stations (its spine), for the dashboard. Pure.
import type { GraphNode } from "@/lib/roadmap-visual/graph-types";

type Node = Pick<GraphNode, "key" | "type" | "parentKey" | "title" | "progress" | "topics" | "assessedTopics" | "status" | "box">;

export interface PathStation {
  key: string;
  title: string;
  /** 0-100, evidence-weighted; 0 when nothing is measured */
  progress: number;
  topics: number;
  assessed: number;
  state: "done" | "here" | "ahead";
  /** only for the "here" station: the first open topics to work on */
  upNext: { title: string; learning: boolean }[];
}

const CLOSED = new Set(["TARGET_MET", "SKIPPED", "LOCKED"]);

export function buildPathLine(nodes: Node[]): PathStation[] {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const spineOf = (n: Node): string | null => {
    let at: Node | undefined = n;
    for (let i = 0; at && i < 10; i++, at = at.parentKey ? byKey.get(at.parentKey) : undefined) if (at.type === "SPINE") return at.key;
    return null;
  };
  const spine = nodes.filter((n) => n.type === "SPINE" && n.topics > 0).sort((a, b) => a.box.y - b.box.y);
  const here = spine.find((n) => (n.progress ?? 0) < 100)?.key;
  return spine.map((s) => ({
    key: s.key,
    title: s.title,
    progress: Math.round(s.progress ?? 0),
    topics: s.topics,
    assessed: s.assessedTopics,
    state: s.key === here ? "here" : (s.progress ?? 0) >= 100 ? "done" : "ahead",
    upNext: s.key !== here ? [] : nodes
      .filter((n) => n.type === "TOPIC" && !CLOSED.has(n.status) && spineOf(n) === s.key)
      .sort((a, b) => Number(b.status === "LEARNING") - Number(a.status === "LEARNING") || a.box.y - b.box.y)
      .slice(0, 3)
      .map((n) => ({ title: n.title, learning: n.status === "LEARNING" })),
  }));
}

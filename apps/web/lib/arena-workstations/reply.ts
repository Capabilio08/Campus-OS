// What the colleague who raised the ticket says back. Built only from the grader's result, so it can never claim more than was checked. Pure.
export interface ReplyInput {
  passed: boolean;
  final?: boolean;
  timedOut?: boolean;
  checks: readonly { label: string; passed: boolean }[];
}

export function colleagueReply(r: ReplyInput): string {
  if (r.timedOut) return "I didn't get anything from you before the deadline, so I've had to close this one.";
  if (r.passed) return "Thanks, I've gone through it and it holds up. This is what I needed.";
  const failed = r.checks.filter((c) => !c.passed).map((c) => c.label);
  const held = r.checks.length - failed.length;
  const score = r.checks.length > 1 ? `${held} of ${r.checks.length} points held up. ` : "";
  const look = failed.length ? ` Please look again at: ${failed.slice(0, 3).join("; ")}.` : "";
  return `I can't use this yet. ${score}${look.trim()}${r.final ? " I've closed this request; carry that into the next one." : " The request is still open, so send it again when you're ready."}`.replace(/\s+/g, " ");
}

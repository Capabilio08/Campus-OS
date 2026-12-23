import { dash } from '../lib/format';

export const chip = (kind: string) => <em className={`pill pill-${kind}`}>{kind.replace('_', ' ')}</em>;

export interface Course { course_code: string; title: string; credits: number; mid1: number | null; mid2: number | null; lab_internal: number | null; internal_total: number | null; external_marks: number | null; total_marks: number | null; grade: string | null; status: string }

export function ResultTable({ courses }: { courses: Course[] }) {
  return (
    <div className="table-wrap" style={{ border: 0 }}><table className="table results">
      <thead><tr><th>Course</th><th>Credits</th><th>Mid-1<small>/25</small></th><th>Mid-2<small>/25</small></th><th>Lab internal<small>/30</small></th><th>Internal<small>/30</small></th><th>External<small>/70</small></th><th>Total<small>/100</small></th><th>Grade</th><th>Result</th></tr></thead>
      <tbody>{courses.map((c) => (
        <tr key={c.course_code}><td>{c.course_code} · {c.title}</td><td>{c.credits}</td><td>{dash(c.mid1)}</td><td>{dash(c.mid2)}</td><td>{dash(c.lab_internal)}</td><td>{dash(c.internal_total)}</td><td>{dash(c.external_marks)}</td><td>{dash(c.total_marks)}</td><td><strong>{dash(c.grade)}</strong></td><td>{chip(c.status)}</td></tr>
      ))}</tbody></table></div>
  );
}

/** Shown when a portal call fails, for example a login that is not linked to a student record. */
export function PortalNotice({ message }: { message: string | null }) {
  return <p className="notice notice-error" role="alert">{message ?? 'Could not load this page.'}</p>;
}

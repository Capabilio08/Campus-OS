/**
 * One-way sync: capabilio.online -> CapOS "Capabilio score".
 *   students: student_career_elo (best rating) -> perf.capabilio_snapshots
 *   faculty:  staff_diagnostics (submitted assessment score, 0-100) -> perf.faculty_snapshots
 * Capabilio owns the score; CapOS only displays it. Safe to re-run.
 *
 * Match keys: student roll_number = sis.students.admission_no; faculty email = platform.users.email.
 * Run: pnpm --filter api sync:scores   (needs DATABASE_URL, CAPABILIO_SUPABASE_URL,
 * CAPABILIO_SERVICE_ROLE_KEY, CAPABILIO_INSTITUTION_ID, CAPOS_COLLEGE_ID in .env)
 */
import pg from 'pg';

const need = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`${k} is required`); return v; };
const URL_ = need('CAPABILIO_SUPABASE_URL'), KEY = need('CAPABILIO_SERVICE_ROLE_KEY');
const INSTITUTION = need('CAPABILIO_INSTITUTION_ID'), COLLEGE = need('CAPOS_COLLEGE_ID');
const ELO_FLOOR = 600, ELO_CEIL = 1900; // rating range mapped onto CapOS's 0-100 score
const toScore = (elo: number) => Math.round(Math.min(100, Math.max(0, ((elo - ELO_FLOOR) / (ELO_CEIL - ELO_FLOOR)) * 100)));

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };
async function getAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: { ...headers, Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    const j = (await r.json()) as T[];
    out.push(...j);
    if (j.length < 1000) return out;
  }
}

async function main() {
  const members = await getAll<{ id: string; user_id: string; role: string; roll_number: string | null }>(
    `institution_memberships?institution_id=eq.${INSTITUTION}&select=id,user_id,role,roll_number`);
  const students = members.filter((m) => m.role === 'student' && m.roll_number);
  const elo = await getAll<{ student_id: string; rating: number }>('student_career_elo?select=student_id,rating');
  const best = new Map<string, number>();
  for (const e of elo) best.set(e.student_id, Math.max(best.get(e.student_id) ?? 0, e.rating));
  const stuRows = students.filter((s) => best.has(s.user_id)).map((s) => ({ roll: s.roll_number!, elo: best.get(s.user_id)! }));

  const staff = members.filter((m) => m.role === 'faculty' || m.role === 'hod');
  const diag = await getAll<{ membership_id: string; score: number | null }>(
    `staff_diagnostics?institution_id=eq.${INSTITUTION}&status=eq.submitted&select=membership_id,score`);
  const scoreByMember = new Map<string, number[]>();
  for (const d of diag) if (d.score != null) scoreByMember.set(d.membership_id, [...(scoreByMember.get(d.membership_id) ?? []), Number(d.score)]);
  const emails = new Map<string, string>();
  const ids = staff.map((s) => s.user_id);
  for (let i = 0; i < ids.length; i += 100) {
    for (const p of await getAll<{ id: string; email: string }>(`profiles?id=in.(${ids.slice(i, i + 100).join(',')})&select=id,email`)) emails.set(p.id, p.email.toLowerCase());
  }
  const facRows = staff.flatMap((s) => {
    const sc = scoreByMember.get(s.id); const email = emails.get(s.user_id);
    return sc?.length && email ? [{ email, score: Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) }] : [];
  });

  const db = new pg.Pool({ connectionString: need('DATABASE_URL'), max: 1, ssl: { rejectUnauthorized: false, maxVersion: 'TLSv1.2' } });
  const cx = await db.connect();
  try {
    await cx.query('begin');
    // the app role is row-level-secured per college
    await cx.query(`select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)`, [COLLEGE, '00000000-0000-0000-0000-000000000000']);
    const s = await cx.query(
      `update perf.capabilio_snapshots c set source='portal', overall_score=v.score, arena_rating=v.elo, updated_at=now()
         from (select x.roll, x.elo, x.score from unnest($2::text[], $3::int[], $4::int[]) as x(roll, elo, score)) v
         join sis.students st on st.admission_no = v.roll and st.college_id = $1
        where c.student_id = st.id and c.college_id = $1`,
      [COLLEGE, stuRows.map((r) => r.roll), stuRows.map((r) => r.elo), stuRows.map((r) => toScore(r.elo))]);
    const f = await cx.query(
      `update perf.faculty_snapshots c set source='portal', overall_score=v.score, updated_at=now()
         from (select x.email, x.score from unnest($2::text[], $3::int[]) as x(email, score)) v
         join platform.users u on lower(u.email) = v.email
         join hr.staff h on h.user_id = u.id and h.college_id = $1
        where c.staff_id = h.id and c.college_id = $1`,
      [COLLEGE, facRows.map((r) => r.email), facRows.map((r) => r.score)]);
    await cx.query('commit');
    console.log(`students: ${stuRows.length} in Capabilio, ${s.rowCount} updated in CapOS`);
    console.log(`faculty:  ${facRows.length} in Capabilio, ${f.rowCount} updated in CapOS`);
  } catch (e) { await cx.query('rollback'); throw e; } finally { cx.release(); await db.end(); }
}
main().catch((e) => { console.error(e); process.exit(1); });

import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';

/** Everything the application holds about the signed-in person, as a JSON file. */
export async function GET(): Promise<Response> {
  const college = await getCollege();
  if (!college) return new Response('Sign in first', { status: 401 });
  const r = await api<Record<string, unknown>>('/v1/me/export', { collegeId: college.collegeId });
  if (!r.ok || !r.data) return new Response(r.message ?? 'Could not prepare your data', { status: 502 });
  return new Response(JSON.stringify(r.data, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="my-capabilio-data.json"', 'Cache-Control': 'no-store' } });
}

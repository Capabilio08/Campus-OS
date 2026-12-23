import { NextResponse, type NextRequest } from 'next/server';
import { getCollege } from '../../../../../lib/context';
import { createClient } from '../../../../../lib/supabase/server';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The browser cannot send our API token, so this fetches the file as the signed-in user and passes it on.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ docId: string }> }) {
  const { docId } = await params;
  if (!UUID.test(docId)) return new NextResponse('Not found', { status: 404 });
  const college = await getCollege();
  const token = (await (await createClient()).auth.getSession()).data.session?.access_token;
  if (!college || !token) return new NextResponse('Not signed in', { status: 401 });
  const res = await fetch(`${API_URL}/v1/expenses/files/${docId}`, { headers: { Authorization: `Bearer ${token}`, 'X-College': college.collegeId }, cache: 'no-store' });
  if (!res.ok) return new NextResponse(res.status === 403 ? 'You cannot view this file' : 'File not found', { status: res.status === 403 ? 403 : 404 });
  return new NextResponse(res.body, { status: 200, headers: {
    'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-disposition': res.headers.get('content-disposition') ?? 'attachment',
    'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
}

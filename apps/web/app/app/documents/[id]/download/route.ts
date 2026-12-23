import { NextResponse, type NextRequest } from 'next/server';
import { getCollege } from '../../../../../lib/context';
import { createClient } from '../../../../../lib/supabase/server';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The browser cannot send our API token, so this route fetches the file as the signed-in user and passes it on.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse('Not found', { status: 404 });
  const college = await getCollege();
  const { data } = await (await createClient()).auth.getSession();
  const token = data.session?.access_token;
  if (!college || !token) return new NextResponse('Not signed in', { status: 401 });

  const res = await fetch(`${API_URL}/v1/documents/${id}/download`, {
    headers: { Authorization: `Bearer ${token}`, 'X-College': college.collegeId }, cache: 'no-store',
  });
  if (!res.ok) return new NextResponse(res.status === 403 ? 'You cannot view this document' : 'Document not found', { status: res.status === 403 ? 403 : 404 });
  const headers = new Headers({
    'content-type': res.headers.get('content-type') ?? 'application/octet-stream',
    'content-disposition': res.headers.get('content-disposition') ?? 'attachment',
    'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
  });
  return new NextResponse(res.body, { status: 200, headers });
}

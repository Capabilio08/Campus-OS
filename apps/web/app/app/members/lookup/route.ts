import { NextResponse, type NextRequest } from 'next/server';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';

/** Who is already in the college with a name, mobile number or employee number like this? Used while typing in the add-a-person form. */
export async function GET(req: NextRequest) {
  const college = await getCollege();
  if (!college) return NextResponse.json([], { status: 401 });
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 80);
  if (q.trim().length < 2) return NextResponse.json([]);
  const r = await api<unknown[]>(`/v1/members/lookup?q=${encodeURIComponent(q)}`, { collegeId: college.collegeId });
  return NextResponse.json(r.data ?? [], { headers: { 'cache-control': 'private, no-store' } });
}

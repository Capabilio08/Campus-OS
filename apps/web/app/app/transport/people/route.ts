import { NextResponse, type NextRequest } from 'next/server';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';

// Lets the Driver box ask the ERP API as the signed-in user (the browser holds no API token).
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q')?.slice(0, 80) ?? '';
  const college = await getCollege();
  if (!college) return NextResponse.json([], { status: 200 });
  const r = await api<unknown[]>(`/v1/transport/people?q=${encodeURIComponent(q)}`, { collegeId: college.collegeId });
  return NextResponse.json(r.data ?? [], { status: r.ok ? 200 : r.status || 502, headers: { 'cache-control': 'private, no-store' } });
}

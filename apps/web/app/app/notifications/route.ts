import { NextResponse } from 'next/server';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';

/** The signed-in person's current notices, for the bell in the header. */
export async function GET() {
  const college = await getCollege();
  const r = college ? await api<unknown[]>('/v1/notifications', { collegeId: college.collegeId }) : null;
  return NextResponse.json(r?.data ?? [], { headers: { 'Cache-Control': 'no-store' } });
}

import { redirect } from 'next/navigation';
import { api } from './api';
import { createClient } from './supabase/server';

export interface CollegeContext { collegeId: string; collegeName: string; roleCode: string }

/** The signed-in user's college. Redirects to login if signed out; null if the API is down or no college is linked. */
export async function getCollege(): Promise<CollegeContext | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  const me = await api<{ colleges: CollegeContext[] }>('/v1/me');
  return me.data?.colleges[0] ?? null;
}

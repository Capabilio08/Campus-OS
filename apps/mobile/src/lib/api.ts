import { supabase } from './supabase';

export interface College { collegeId: string; collegeName: string; roleCode: string }
interface Envelope<T> { success: boolean; data: T | null; error: string | null }

const API_URL = process.env.EXPO_PUBLIC_API_URL!;

/** Calls the Campus OS API with the Supabase token; pass collegeId for tenant-scoped routes (X-College). */
export async function api<T>(path: string, opts: { collegeId?: string; method?: string; body?: unknown } = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not signed in');
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      ...(opts.collegeId ? { 'X-College': opts.collegeId } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const json = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !json?.success) throw new Error(json?.error ?? `Request failed (${res.status})`);
  return json.data as T;
}

export const fetchMe = () => api<{ userId: string; email: string; colleges: College[] }>('/v1/me');

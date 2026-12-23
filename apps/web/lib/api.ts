import { createClient } from './supabase/server';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
/** A stalled call must fail fast, not freeze the page for minutes. */
const TIMEOUT_MS = 15_000;

export interface ApiResult<T> {
  ok: boolean;
  status: number; // 0 = API unreachable
  data: T | null;
  message: string | null; // the API's explanation when it refuses
}

/** Calls the ERP API as the signed-in user. Never throws: an unreachable API is status 0. */
export async function api<T>(path: string, init: { method?: string; collegeId?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const supabase = await createClient();
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) return { ok: false, status: 401, data: null, message: 'Not signed in' };
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.collegeId ? { 'X-College': init.collegeId } : {}),
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as { data?: T; message?: string | string[] } | null;
    const message = Array.isArray(json?.message) ? json.message.join('; ') : (json?.message ?? null);
    return { ok: res.ok, status: res.status, data: json?.data ?? null, message: res.ok ? null : message };
  } catch {
    return { ok: false, status: 0, data: null, message: 'The college service is not reachable' };
  }
}

/** Sends a file (multipart) to the ERP API as the signed-in user. */
export async function apiUpload<T>(path: string, form: FormData, collegeId: string): Promise<ApiResult<T>> {
  const supabase = await createClient();
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) return { ok: false, status: 401, data: null, message: 'Not signed in' };
  try {
    const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'X-College': collegeId }, body: form, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS * 4) });
    const json = (await res.json().catch(() => null)) as { data?: T; message?: string | string[] } | null;
    const message = Array.isArray(json?.message) ? json.message.join('; ') : (json?.message ?? null);
    return { ok: res.ok, status: res.status, data: json?.data ?? null, message: res.ok ? null : message };
  } catch {
    return { ok: false, status: 0, data: null, message: 'The college service is not reachable' };
  }
}

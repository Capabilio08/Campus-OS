'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';
import { createClient } from '../../../lib/supabase/server';

type Patch = Record<string, string | number | boolean>;
const ONE_YEAR = 60 * 60 * 24 * 365;

/** Saves display and privacy settings to the person's account, and keeps a copy in a cookie so the next page paints correctly. */
export async function savePrefs(patch: Patch): Promise<{ ok: true } | { ok: false; message: string }> {
  const college = await getCollege();
  if (!college) return { ok: false, message: 'Sign in again to save settings.' };
  const r = await api<{ theme: string; font: string; textSize: number; accent: string; reduceMotion: boolean }>('/v1/me/preferences', { method: 'POST', collegeId: college.collegeId, body: patch });
  if (!r.ok || !r.data) return { ok: false, message: r.message ?? 'Could not save that setting.' };
  const { theme, font, textSize, accent, reduceMotion } = r.data;
  (await cookies()).set('cap_prefs', JSON.stringify({ theme, font, textSize, accent, reduceMotion }), { path: '/', maxAge: ONE_YEAR, sameSite: 'lax' });
  return { ok: true };
}

const MIN_PASSWORD = 10;

/** Changes the password after checking the current one, so a borrowed, unlocked laptop cannot lock the owner out. */
export async function changePassword(formData: FormData): Promise<void> {
  const current = String(formData.get('current') ?? ''); const next = String(formData.get('next') ?? ''); const again = String(formData.get('again') ?? '');
  const fail = (m: string) => redirect(`/app/settings?tab=security&error=${encodeURIComponent(m)}`);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return fail('Sign in again to change your password.');
  if (next.length < MIN_PASSWORD) return fail(`Use at least ${MIN_PASSWORD} characters.`);
  if (next !== again) return fail('The two new passwords are not the same.');
  if (next === current) return fail('Choose a password you have not used here.');
  // check the current password on a throwaway client, so the signed-in session is left alone
  const probe = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => [], setAll: () => undefined } });
  const check = await probe.auth.signInWithPassword({ email: data.user.email, password: current });
  if (check.error) return fail('Your current password is not right.');
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return fail(error.message);
  redirect('/app/settings?tab=security&ok=Password%20changed.');
}

/** Ends every session on every device, including this one. */
export async function signOutEverywhere(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'global' });
  redirect('/login');
}


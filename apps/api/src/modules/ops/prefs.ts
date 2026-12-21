import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { myProfile } from './profile';

export interface Preferences { theme: 'light' | 'dark' | 'system'; font: 'inter' | 'atkinson' | 'serif'; textSize: 90 | 100 | 112 | 125; accent: 'orange' | 'indigo' | 'teal' | 'rose'; reduceMotion: boolean; showPhone: boolean; showEmail: boolean }
export const DEFAULTS: Preferences = { theme: 'light', font: 'inter', textSize: 100, accent: 'orange', reduceMotion: false, showPhone: true, showEmail: true };

export async function getPreferences(tx: Tx, userId: string): Promise<Preferences> {
  const r = (await tx.query<{ theme: Preferences['theme']; font: Preferences['font']; text_size: Preferences['textSize']; accent: Preferences['accent']; reduce_motion: boolean; show_phone: boolean; show_email: boolean }>(
    'select theme, font, text_size, accent, reduce_motion, show_phone, show_email from platform.user_preferences where user_id = $1', [userId])).rows[0];
  return r ? { theme: r.theme, font: r.font, textSize: r.text_size, accent: r.accent, reduceMotion: r.reduce_motion, showPhone: r.show_phone, showEmail: r.show_email } : DEFAULTS;
}

export const prefsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(), font: z.enum(['inter', 'atkinson', 'serif']).optional(),
  textSize: z.union([z.literal(90), z.literal(100), z.literal(112), z.literal(125)]).optional(), accent: z.enum(['orange', 'indigo', 'teal', 'rose']).optional(),
  reduceMotion: z.boolean().optional(), showPhone: z.boolean().optional(), showEmail: z.boolean().optional(),
});

/** Changes only the settings that are sent; everything else keeps its current value. */
export async function savePreferences(tx: Tx, userId: string, raw: unknown): Promise<Preferences> {
  const next = { ...(await getPreferences(tx, userId)), ...Object.fromEntries(Object.entries(prefsSchema.parse(raw)).filter(([, v]) => v !== undefined)) } as Preferences;
  await tx.query(
    `insert into platform.user_preferences(user_id, theme, font, text_size, accent, reduce_motion, show_phone, show_email, updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8, now())
     on conflict (user_id) do update set theme = $2, font = $3, text_size = $4, accent = $5, reduce_motion = $6, show_phone = $7, show_email = $8, updated_at = now()`,
    [userId, next.theme, next.font, next.textSize, next.accent, next.reduceMotion, next.showPhone, next.showEmail]);
  return next;
}

/** Whether a person lets colleagues see their phone and email. */
export async function contactVisibility(tx: Tx, userId: string): Promise<{ show_phone: boolean; show_email: boolean }> {
  return (await tx.query<{ show_phone: boolean; show_email: boolean }>('select * from platform.contact_visibility($1)', [userId])).rows[0] ?? { show_phone: true, show_email: true };
}

/** Everything the application holds about the signed-in person, for them to download. */
export async function exportMyData(tx: Tx, userId: string): Promise<Record<string, unknown>> {
  const me = await myProfile(tx, userId);
  return { exportedAt: new Date().toISOString(), person: { name: me.fullName, email: me.email, employeeNo: me.employeeNo, designation: me.designation, department: me.department, joinedOn: me.joinedOn },
    profile: me.profile, publications: me.publications, preferences: await getPreferences(tx, userId) };
}

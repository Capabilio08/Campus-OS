import { describe, expect, it } from 'vitest';
import { MemberError, SupabaseIdentityAdmin } from '../src/platform/members';

const fakeFetch = (status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}) =>
  (async (url: string, init?: RequestInit) => {
    seen.url = url; seen.init = init;
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;

describe('SupabaseIdentityAdmin', () => {
  it('posts the invite with the service key and returns the new user id', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const admin = new SupabaseIdentityAdmin('https://p.supabase.co', 'svc-key-0123456789abcdef', fakeFetch(200, { id: 'u-1' }, seen));
    expect(await admin.inviteByEmail('a@b.in', 'A B', 'http://localhost:3000/auth/confirm')).toEqual({ userId: 'u-1' });
    expect(seen.url).toBe('https://p.supabase.co/auth/v1/invite?redirect_to=http%3A%2F%2Flocalhost%3A3000%2Fauth%2Fconfirm');
    expect(JSON.parse(String(seen.init?.body))).toEqual({ email: 'a@b.in', data: { full_name: 'A B' } });
    expect((seen.init?.headers as Record<string, string>).Authorization).toBe('Bearer svc-key-0123456789abcdef');
  });
  it('sends a new-style secret key as apikey only, without a bearer token', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const admin = new SupabaseIdentityAdmin('https://p.supabase.co', 'sb_secret_abcdefghijklmnop', fakeFetch(200, { id: 'u-2' }, seen));
    await admin.inviteByEmail('a@b.in', 'A', 'x');
    const h = seen.init?.headers as Record<string, string>;
    expect(h.apikey).toBe('sb_secret_abcdefghijklmnop');
    expect(h.Authorization).toBeUndefined();
  });
  it('maps an existing email to an "exists" error', async () => {
    const admin = new SupabaseIdentityAdmin('https://p.supabase.co', 'k'.repeat(30), fakeFetch(422, { msg: 'exists' }));
    await expect(admin.inviteByEmail('a@b.in', 'A', 'x')).rejects.toMatchObject({ code: 'exists' });
  });
  it('maps other failures to an identity error', async () => {
    const admin = new SupabaseIdentityAdmin('https://p.supabase.co', 'k'.repeat(30), fakeFetch(500, {}));
    await expect(admin.inviteByEmail('a@b.in', 'A', 'x')).rejects.toBeInstanceOf(MemberError);
  });
});

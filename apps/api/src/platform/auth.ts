import { jwtVerify, type JWTVerifyGetKey } from 'jose';
import { assertUuid } from './tenant-tx';

export interface AuthUser {
  userId: string;
  email: string | null;
}

export class AuthError extends Error {
  constructor(message: string, readonly status: 401 | 403 = 401) {
    super(message);
  }
}

export interface VerifyOptions {
  issuer: string; // e.g. https://<ref>.supabase.co/auth/v1
  audience?: string; // Supabase access tokens use "authenticated"
}

/** Verifies a Supabase Auth access token against the project's JWKS. */
export async function verifyAccessToken(
  token: string,
  key: JWTVerifyGetKey,
  opts: VerifyOptions,
): Promise<AuthUser> {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: opts.issuer,
      audience: opts.audience ?? 'authenticated',
      algorithms: ['RS256', 'ES256'],
    });
    if (typeof payload.sub !== 'string') throw new AuthError('Token has no subject');
    assertUuid(payload.sub, 'sub');
    return { userId: payload.sub, email: typeof payload.email === 'string' ? payload.email : null };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError('Invalid or expired token');
  }
}

export function bearerToken(header: string | undefined): string {
  const match = header?.match(/^Bearer (.+)$/);
  if (!match?.[1]) throw new AuthError('Missing bearer token');
  return match[1];
}

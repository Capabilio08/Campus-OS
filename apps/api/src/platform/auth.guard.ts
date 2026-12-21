import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { JWTVerifyGetKey } from 'jose';
import { AuthError, bearerToken, verifyAccessToken, type AuthUser } from './auth';
import { listUserColleges, requirePermission, resolveUserId } from './rbac';
import { assertUuid, type TxRunner } from './tenant-tx';

export const AUTH_DEPS = 'AUTH_DEPS';
export const PERMISSION_KEY = 'required_permission';

export interface AuthDeps {
  runner: TxRunner;
  jwks: JWTVerifyGetKey;
  issuer: string;
}

export interface AuthedRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthUser;
  collegeId?: string;
}

/** Marks a route as needing a permission in the college named by X-College. */
export const RequirePermission = (code: string) => SetMetadata(PERMISSION_KEY, code);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    try {
      const auth = req.headers.authorization;
      req.user = await verifyAccessToken(bearerToken(typeof auth === 'string' ? auth : undefined), this.deps.jwks, {
        issuer: this.deps.issuer,
      });
      req.user = { ...req.user, userId: await resolveUserId(this.deps.runner, req.user.userId, req.user.email) };

      const college = req.headers['x-college'];
      if (typeof college === 'string') {
        assertUuid(college, 'X-College');
        const mine = await listUserColleges(this.deps.runner, req.user.userId);
        if (!mine.some((c) => c.collegeId === college)) throw new AuthError('Not a member of this college', 403);
        req.collegeId = college;
      }

      const permission = this.reflector.get<string | undefined>(PERMISSION_KEY, ctx.getHandler());
      if (permission) {
        if (!req.collegeId) throw new AuthError('X-College header is required', 403);
        await requirePermission(this.deps.runner, req.user.userId, req.collegeId, permission);
      }
      return true;
    } catch (err) {
      if (err instanceof AuthError) {
        throw err.status === 403 ? new ForbiddenException(err.message) : new UnauthorizedException(err.message);
      }
      if (err instanceof Error && /UUID/.test(err.message)) throw new ForbiddenException(err.message);
      throw err;
    }
  }
}

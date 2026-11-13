import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../auth/auth.service';
import { IS_PUBLIC_KEY, requestFromContext, ROLES_KEY } from './decorators';
import { Role } from './enums';

export const ACCESS_TOKEN_COOKIE = 'access_token';

export function extractToken(req: any): string | null {
  const header: string | undefined = req?.headers?.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  return req?.cookies?.[ACCESS_TOKEN_COOKIE] ?? null;
}

/**
 * Validates the JWT (Authorization: Bearer header or access_token cookie)
 * for GraphQL resolvers and REST controllers.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;
    const req = requestFromContext(context);
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('Authentication required');
    const user = await this.auth.userFromToken(token);
    if (!user) throw new UnauthorizedException('Invalid or expired token');
    req.user = user;
    return true;
  }
}

/** Checks the @Roles() metadata against the authenticated user. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!roles || roles.length === 0) return true;
    const user = requestFromContext(context)?.user;
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }
}

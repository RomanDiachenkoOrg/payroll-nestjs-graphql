import {
  ArgumentsHost,
  CanActivate,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { Role } from '../common/enums';
import { extractToken } from '../common/guards';

export class AdminLoginRequired extends Error {}

/** Cookie based guard for the server-rendered admin console. */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: unknown }>();
    const token = extractToken(req);
    const user = token ? await this.auth.userFromToken(token) : null;
    if (!user) throw new AdminLoginRequired();
    if (user.role === Role.EMPLOYEE) {
      throw new ForbiddenException('The admin console is available to administrators and managers.');
    }
    req.user = user;
    return true;
  }
}

/** Renders errors as HTML pages and sends anonymous users to the login form. */
@Catch()
export class AdminExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Admin');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request & { user?: unknown }>();
    if (exception instanceof AdminLoginRequired) {
      const next = req.method === 'GET' ? `?next=${encodeURIComponent(req.originalUrl)}` : '';
      res.redirect(`/admin/login${next}`);
      return;
    }
    let status = 500;
    let message = 'Something went wrong. Please try again.';
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as string | { message?: string | string[] };
      const m = typeof body === 'string' ? body : body.message;
      message = Array.isArray(m) ? m.join(' ') : m ?? exception.message;
    } else {
      this.logger.error((exception as Error)?.stack ?? String(exception));
    }
    res.status(status).render('error', { title: `Error ${status}`, status, message, user: req.user });
  }
}

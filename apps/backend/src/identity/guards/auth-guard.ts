import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { config } from '../../config.js';
import { Database } from '../../infrastructure/database.js';
import { digest } from '../../infrastructure/security.js';
import { accessScope } from '../access-context.js';
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(Database) private readonly db: Database) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const hostname = request.hostname;
    if (
      ![
        'localhost',
        '127.0.0.1',
        '[::1]',
        '::1',
        ...(process.env.FORGE_CONTAINER === '1' ? ['api'] : []),
        ...(config.hosted ? [new URL(config.appUrl).hostname] : []),
      ].includes(hostname)
    )
      throw new ForbiddenException('Use the configured application URL.');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.origin;
      if (
        !origin ||
        origin !== new URL(config.appUrl).origin ||
        request.headers['x-forge-request'] !== '1'
      )
        throw new ForbiddenException('Open this action in the application.');
    }
    const token = request.cookies?.forge_session as string | undefined;
    if (!token) throw new UnauthorizedException('Sign in to continue.');
    const session = await this.db.session.findUnique({ where: { id: digest(token) } });
    const user = session ? await this.db.user.findUnique({ where: { id: session.userId } }) : null;
    if (!session || session.expiresAt < new Date() || user?.status !== 'active')
      throw new UnauthorizedException('Your session expired. Sign in again.');
    const scope = accessScope.getStore();
    if (!scope) throw new UnauthorizedException('Request context is unavailable.');
    scope.userId = session.userId;
    scope.sessionId = session.id;
    return true;
  }
}

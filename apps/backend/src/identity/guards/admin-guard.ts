import { ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Database } from '../../infrastructure/database.js';
import { accessScope } from '../access-context.js';
import { AuthGuard } from './auth-guard.js';
@Injectable()
export class AdminGuard extends AuthGuard {
  constructor(@Inject(Database) private readonly adminDb: Database) {
    super(adminDb);
  }
  async canActivate(context: ExecutionContext) {
    await super.canActivate(context);
    const user = await this.adminDb.user.findUnique({
      where: { id: accessScope.getStore()!.userId! },
    });
    if (!user?.isAdmin) throw new ForbiddenException('Administrator access is required.');
    return true;
  }
}

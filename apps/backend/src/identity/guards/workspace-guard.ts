import { ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { Database } from '../../infrastructure/database.js';
import { authorizedWorkspace, type WorkspaceRole } from '../../workspaces/workspace-access.js';
import { accessScope } from '../access-context.js';
import { AuthGuard } from './auth-guard.js';
@Injectable()
export class WorkspaceGuard extends AuthGuard {
  constructor(@Inject(Database) private readonly workspaceDb: Database) {
    super(workspaceDb);
  }
  async canActivate(context: ExecutionContext) {
    await super.canActivate(context);
    const request = context.switchToHttp().getRequest<Request>();
    const scope = accessScope.getStore()!;
    const minimum: WorkspaceRole =
      Reflect.getMetadata('workspaceRole', context.getHandler()) ??
      Reflect.getMetadata('workspaceRole', context.getClass()) ??
      (['GET', 'HEAD', 'OPTIONS'].includes(request.method) ? 'viewer' : 'editor');
    const workspace = await authorizedWorkspace(
      this.workspaceDb.system,
      String(request.params.workspaceId),
      minimum,
    );
    scope.workspaceId = workspace.id;
    return true;
  }
}

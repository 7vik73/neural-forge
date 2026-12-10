import { Body, Controller, Inject, Post, UseGuards } from '@nestjs/common';
import { accessScope } from '../identity/access-context.js';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { WorkspaceBackups } from './backups.service.js';
@Controller('api/v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard)
export class BackupsController {
  constructor(@Inject(WorkspaceBackups) private readonly backups: WorkspaceBackups) {}
  @Post('backup') backup(@Body() body: unknown) {
    return this.backups.backup(body);
  }
}
@Controller('api/v1/workspaces')
@UseGuards(AuthGuard)
export class WorkspaceRestoreController {
  constructor(@Inject(WorkspaceBackups) private readonly backups: WorkspaceBackups) {}
  @Post('restore') restore(@Body() body: unknown) {
    return this.backups.restore(accessScope.getStore()!.userId!, body);
  }
}

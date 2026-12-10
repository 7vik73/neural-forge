import { Global, Module } from '@nestjs/common';
import { AdminGuard } from '../identity/guards/admin-guard.js';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { Database } from './database.js';
import { RequestLimits } from './request-limits.js';
@Global()
@Module({
  providers: [Database, RequestLimits, AuthGuard, WorkspaceGuard, AdminGuard],
  exports: [Database, RequestLimits, AuthGuard, WorkspaceGuard, AdminGuard],
})
export class InfrastructureModule {}

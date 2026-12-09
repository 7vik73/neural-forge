import { Global, Module } from '@nestjs/common';
import { Database } from './database.js';
import { RequestLimits } from './request-limits.js';
import { AuthGuard, WorkspaceGuard, AdminGuard } from '../identity/auth.js';
@Global()
@Module({
  providers: [Database, RequestLimits, AuthGuard, WorkspaceGuard, AdminGuard],
  exports: [Database, RequestLimits, AuthGuard, WorkspaceGuard, AdminGuard],
})
export class InfrastructureModule {}

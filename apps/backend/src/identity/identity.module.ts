import { Module, forwardRef } from '@nestjs/common';
import {
  AccountController,
  Accounts,
  AdminController,
  AuthController,
  WorkspaceController,
  WorkspaceSettingsController,
} from './accounts.js';
import { Workspaces } from './workspaces.js';
import { ExecutionModule } from '../workflows/execution.module.js';
import { AIModule } from '../ai/ai.module.js';
@Module({
  imports: [forwardRef(() => ExecutionModule), AIModule],
  providers: [Accounts, Workspaces],
  controllers: [
    AccountController,
    AdminController,
    AuthController,
    WorkspaceController,
    WorkspaceSettingsController,
  ],
  exports: [Workspaces],
})
export class IdentityModule {}

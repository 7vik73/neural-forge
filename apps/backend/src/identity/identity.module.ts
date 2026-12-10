import { Module, forwardRef } from '@nestjs/common';
import { AIModule } from '../ai/ai.module.js';
import { ExecutionModule } from '../workflows/execution.module.js';
import { InviteAcceptanceController } from '../workspaces/invite-acceptance.controller.js';
import { WorkspaceInvitesController } from '../workspaces/workspace-invites.controller.js';
import { WorkspaceMembersController } from '../workspaces/workspace-members.controller.js';
import { WorkspaceNotesController } from '../workspaces/workspace-notes.controller.js';
import { WorkspaceSettingsController } from '../workspaces/workspace-settings.controller.js';
import { WorkspaceController } from '../workspaces/workspace.controller.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { AccountController } from './account.controller.js';
import { Accounts } from './accounts.service.js';
import { AdminController } from './admin.controller.js';
import { AuthController } from './auth.controller.js';
@Module({
  imports: [forwardRef(() => ExecutionModule), AIModule],
  providers: [Accounts, Workspaces],
  controllers: [
    AccountController,
    InviteAcceptanceController,
    WorkspaceMembersController,
    WorkspaceInvitesController,
    WorkspaceNotesController,
    AdminController,
    AuthController,
    WorkspaceController,
    WorkspaceSettingsController,
  ],
  exports: [Workspaces],
})
export class IdentityModule {}

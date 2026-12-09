import { Module } from '@nestjs/common';
import { SystemController } from './system.controller.js';
import { ContentController } from '../content/content.controller.js';
import {
  BackupsController,
  WorkspaceBackups,
  WorkspaceRestoreController,
} from '../infrastructure/backups.js';
import { AIModule } from '../ai/ai.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ExecutionModule } from '../workflows/execution.module.js';
@Module({
  imports: [AIModule, IdentityModule, ExecutionModule],
  providers: [WorkspaceBackups],
  controllers: [SystemController, ContentController, BackupsController, WorkspaceRestoreController],
})
export class OperationsModule {}

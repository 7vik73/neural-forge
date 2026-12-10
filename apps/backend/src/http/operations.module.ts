import { Module } from '@nestjs/common';
import { AIModule } from '../ai/ai.module.js';
import { BackupsController, WorkspaceRestoreController } from '../backups/backups.controller.js';
import { WorkspaceBackups } from '../backups/backups.service.js';
import { ContentController } from '../files/files.controller.js';
import { IdentityModule } from '../identity/identity.module.js';
import { HealthController } from '../system/health.controller.js';
import { InstallationIntegrationsController } from '../system/installation-integrations.controller.js';
import { InstallationSettingsController } from '../system/installation-settings.controller.js';
import { ExecutionModule } from '../workflows/execution.module.js';
@Module({
  imports: [AIModule, IdentityModule, ExecutionModule],
  providers: [WorkspaceBackups],
  controllers: [
    HealthController,
    InstallationIntegrationsController,
    InstallationSettingsController,
    ContentController,
    BackupsController,
    WorkspaceRestoreController,
  ],
})
export class OperationsModule {}

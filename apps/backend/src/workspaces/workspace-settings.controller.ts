import { apps } from '@forge/connectors';
import { WorkspaceSettingsSchema } from '@forge/contracts';
import { Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { WorkflowAI } from '../ai/ai.js';
import { currentWorkspace } from '../identity/access-context.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { WorkspacePermission } from '../identity/guards/workspace-permission.js';
import { Database, json } from '../infrastructure/database.js';
@Controller('api/v1/workspaces/:workspaceId/settings')
@UseGuards(WorkspaceGuard)
export class WorkspaceSettingsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(WorkflowAI) private readonly ai: WorkflowAI,
  ) {}
  @Get() async get() {
    const workspace = await this.db.workspace.findUniqueOrThrow({
      where: { id: currentWorkspace() },
    });
    const { model: _legacyModel, ...settings } = workspace.settings as Record<string, unknown>;
    return settings;
  }
  @Patch() @WorkspacePermission('owner') async update(@Body() body: unknown) {
    const data = WorkspaceSettingsSchema.parse(body);
    for (const [appId, id] of Object.entries(data.defaultConnections)) {
      if (!id) continue;
      const app = apps.find((app) => app.id === appId);
      const connection = await this.db.connection.findUnique({ where: { id } });
      if (!app || !connection || connection.kind !== app.connectionKind)
        throw new Error(`Choose a connected ${appId} account in this workspace.`);
    }
    if (data.ai?.connectionId) await this.ai.credentials(data.ai);

    await this.db.workspace.update({
      where: { id: currentWorkspace() },
      data: { settings: json(data) },
    });
    return data;
  }
}

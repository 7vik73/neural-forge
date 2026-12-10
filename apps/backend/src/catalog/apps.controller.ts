import { apps } from '@forge/connectors';
import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { Connections } from '../connections/connections.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
@Controller('api/v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard)
export class AppsController {
  constructor(@Inject(Connections) private readonly connections: Connections) {}
  @Get('apps') async apps() {
    const connections = await this.connections.list();
    return apps.map((app) => {
      const matching = connections.filter(
        (c) => c.kind === app.connectionKind && (!('apps' in c) || c.apps?.includes(app.id)),
      );
      return {
        ...app,
        connections: matching,
        status: matching.some((c) => ['connected', 'configured'].includes(c.status))
          ? 'Connected'
          : matching.length
            ? 'Needs authorization'
            : 'Not connected',
      };
    });
  }
}

import { apps, catalog } from '@forge/connectors';
import { AISettingsSchema } from '@forge/contracts';
import { Body, Controller, Get, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { WorkflowAI } from '../ai/ai.js';
import { Connections } from '../connections/connections.js';
import { AuthGuard, WorkspaceGuard, WorkspacePermission } from '../identity/auth.js';
import { CatalogSearch } from '../catalog/search.js';

@Controller('api/v1')
@UseGuards(AuthGuard)
export class PublicCatalogController {
  @Get('catalog') catalog() {
    return catalog;
  }
}
@Controller('api/v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard)
export class CatalogController {
  constructor(
    @Inject(WorkflowAI) private readonly ai: WorkflowAI,
    @Inject(Connections) private readonly connections: Connections,
    @Inject(CatalogSearch) private readonly search: CatalogSearch,
  ) {}
  @Get('catalog') catalog() {
    return catalog;
  }
  @Get('catalog/search') find(
    @Query('q') query = '',
    @Query('kind') kind = 'action',
    @Query('app') app?: string,
  ) {
    return this.search.find(query, kind === 'trigger' ? 'trigger' : 'action', app);
  }
  @Get('ai/models') @WorkspacePermission('editor') models(
    @Query('provider') provider = 'gemini',
    @Query('connectionId') connectionId?: string,
  ) {
    return this.ai.models(AISettingsSchema.parse({ provider, connectionId }));
  }
  @Post('ai/test') test(@Body() body: unknown) {
    return this.ai.chat(
      'Return JSON only.',
      'Return {"ready":true}.',
      {
        type: 'object',
        properties: { ready: { type: 'boolean' } },
        required: ['ready'],
        additionalProperties: false,
      },
      undefined,
      AISettingsSchema.parse((body as any)?.ai),
    );
  }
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

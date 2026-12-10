import { AISettingsSchema } from '@forge/contracts';
import { Body, Controller, Get, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { WorkspacePermission } from '../identity/guards/workspace-permission.js';
import { WorkflowAI } from './ai.js';
@Controller('api/v1/workspaces/:workspaceId')
@UseGuards(WorkspaceGuard)
export class AIController {
  constructor(@Inject(WorkflowAI) private readonly ai: WorkflowAI) {}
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
}

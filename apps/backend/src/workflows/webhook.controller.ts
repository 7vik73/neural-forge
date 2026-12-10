import { JsonSchema, WorkflowSchema } from '@forge/contracts';
import { Body, Controller, HttpException, Inject, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ExecutionEngine } from '../execution/engine.js';
import { Database } from '../infrastructure/database.js';
import { digest, equal } from '../infrastructure/security.js';
@ApiTags('Incoming webhooks')
@Controller('api/v1/hooks')
export class WebhookController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {}
  @Post(':id') async receive(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const workflow = await this.db.system.workflow.findUniqueOrThrow({ where: { id } });
    const authorization = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
    if (
      !workflow.enabled ||
      !workflow.webhookHash ||
      !equal(digest(authorization), workflow.webhookHash)
    )
      throw new HttpException('Webhook authorization failed.', 401);
    return this.db.withWorkspace(workflow.workspaceId, async () => {
      const version = await this.db.workflowVersion.findUniqueOrThrow({
        where: { id: workflow.publishedId! },
      });
      if (!WorkflowSchema.parse(version.definition).nodes.some((n) => n.type === 'trigger.webhook'))
        throw new Error('This workflow does not use a webhook trigger.');
      const key = req.headers['idempotency-key'];
      const run = await this.engine.createRun(
        id,
        { body: JsonSchema.parse(body) },
        false,
        true,
        typeof key === 'string' ? `hook-${id}-${digest(key)}` : undefined,
      );
      return { id: run.id, status: run.status };
    });
  }
}

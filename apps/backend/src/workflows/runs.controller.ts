import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { WorkspaceGuard } from '../identity/auth.js';
import { currentWorkspace } from '../identity/scope.js';
import { Database } from '../infrastructure/database.js';
import { ExecutionEngine } from './engine.js';
const idSchema = z.string().min(1).max(100);

@ApiTags('Runs')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/runs')
export class RunsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {}
  @Get() list() {
    return this.db.run.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { workflow: { select: { name: true } } },
    });
  }
  @Get(':id') async get(@Param('id') id: string) {
    const run = await this.db.run.findUniqueOrThrow({
      where: { id },
      include: {
        workflow: { select: { name: true } },
        scopes: true,
        nodes: { include: { attempts: true }, orderBy: [{ scope: 'asc' }, { startedAt: 'asc' }] },
      },
    });
    const settings = (await this.db.workspace.findUnique({ where: { id: currentWorkspace() } }))
      ?.settings as JsonObject | undefined;
    if (settings?.retainAIDetails !== true)
      for (const node of run.nodes) {
        const scope = run.scopes.find((s) => s.key === node.scope);
        const definition = WorkflowSchema.parse(scope?.definition);
        if (definition.nodes.find((n) => n.id === node.nodeId)?.type.startsWith('ai.'))
          node.input = { notice: 'AI input details are hidden by your retention setting.' };
      }
    return run;
  }
  @Get(':id/events') async events(
    @Param('id') id: string,
    @Query('after') after: string | undefined,
    @Req() req: Request,
    @Res() response: Response,
  ) {
    await this.db.run.findUniqueOrThrow({ where: { id } });
    let cursor = BigInt(after ?? String(req.headers['last-event-id'] ?? '0'));
    response.status(200).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    let busy = false;
    const send = async () => {
      if (busy) return;
      busy = true;
      try {
        const events = await this.db.executionEvent.findMany({
          where: { runId: id, id: { gt: cursor } },
          orderBy: { id: 'asc' },
          take: 200,
        });
        for (const e of events) {
          cursor = e.id;
          response.write(
            `id: ${e.id}\ndata: ${JSON.stringify({ type: e.type, data: e.data, createdAt: e.createdAt })}\n\n`,
          );
        }
        if (!events.length) response.write(': heartbeat\n\n');
      } catch {
        response.end();
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => {
      void send();
    }, 1000);
    req.on('close', () => clearInterval(timer));
    await send();
  }
  @Post(':id/cancel') cancel(@Param('id') id: string) {
    return this.engine.cancel(id).then(() => ({ ok: true }));
  }
  @Post(':id/approval') approval(@Param('id') id: string, @Body() body: unknown) {
    const data = z.object({ taskId: idSchema, approve: z.boolean() }).parse(body);
    return this.engine.approve(id, data.taskId, data.approve).then(() => ({ ok: true }));
  }
  @Post(':id/retry') retry(@Param('id') id: string, @Body() body: unknown) {
    const data = z
      .object({ taskId: idSchema, inspectedDestination: z.boolean().default(false) })
      .parse(body);
    return this.engine.retry(id, data.taskId, data.inspectedDestination).then(() => ({ ok: true }));
  }
}

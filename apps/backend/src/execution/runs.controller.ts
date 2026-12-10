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
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { Database } from '../infrastructure/database.js';
import { ExecutionEngine } from './engine.js';
import { RunEvents } from './run-events.js';
import { RunQueries } from './run-queries.js';
@ApiTags('Runs')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/runs')
export class RunsController {
  private readonly queries: RunQueries;
  private readonly stream: RunEvents;
  constructor(
    @Inject(Database) db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {
    this.queries = new RunQueries(db);
    this.stream = new RunEvents(db);
  }
  @Get() list() {
    return this.queries.list();
  }
  @Get(':id') async get(@Param('id') id: string) {
    return this.queries.get(id);
  }
  @Get(':id/events') async events(
    @Param('id') id: string,
    @Query('after') after: string | undefined,
    @Req() req: Request,
    @Res() response: Response,
  ) {
    return this.stream.events(id, after, req, response);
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
const idSchema = z.string().min(1).max(100);

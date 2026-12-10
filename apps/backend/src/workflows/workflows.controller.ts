import { WorkflowSchema } from '@forge/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ExecutionEngine } from '../execution/engine.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { WorkspacePermission } from '../identity/guards/workspace-permission.js';
import { Database } from '../infrastructure/database.js';
import { InboxReset } from './inbox-reset.service.js';
import { WorkflowDrafts } from './workflow-drafts.service.js';
import { WorkflowLifecycle } from './workflow-lifecycle.service.js';
import { WorkflowRunRequests } from './workflow-run-requests.js';
import { WorkflowStatus } from './workflow-status.js';
import { WorkflowTransfer } from './workflow-transfer.service.js';
@ApiTags('Workflows')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/workflows')
export class WorkflowsController {
  private readonly drafts: WorkflowDrafts;
  private readonly transfer: WorkflowTransfer;
  private readonly status: WorkflowStatus;
  private readonly lifecycle: WorkflowLifecycle;
  private readonly inbox: InboxReset;
  private readonly requests: WorkflowRunRequests;
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {
    this.drafts = new WorkflowDrafts(this.db);
    this.transfer = new WorkflowTransfer(this.db, this.engine);
    this.status = new WorkflowStatus(this.db);
    this.lifecycle = new WorkflowLifecycle(this.db, this.engine);
    this.inbox = new InboxReset(this.db);
    this.requests = new WorkflowRunRequests(this.db, this.engine);
  }
  @Get() async list(@Query('trash') trash?: string) {
    return this.status.list(trash);
  }
  @Post() async create(@Body() body: unknown) {
    return this.drafts.create(body);
  }
  @Post('import') async import(@Body() body: unknown) {
    return this.transfer.import(body);
  }
  @Get(':id/export') async export(@Param('id') id: string) {
    return this.transfer.export(id);
  }
  @Get(':id') async get(@Param('id') id: string) {
    return this.status.get(id);
  }
  @Patch(':id') async update(@Param('id') id: string, @Body() body: unknown) {
    return this.drafts.update(id, body);
  }
  @Post(':id/validate') async validate(@Param('id') id: string, @Body() body: unknown) {
    const data = z.object({ definition: WorkflowSchema.optional() }).parse(body);
    const workflow = await this.db.workflow.findUniqueOrThrow({ where: { id } });
    return { issues: await this.engine.validate(data.definition ?? workflow.draft) };
  }
  @Post(':id/enable') async enable(@Param('id') id: string, @Body() body: unknown) {
    const data = z.object({ revision: z.number().int() }).parse(body);
    return this.engine.publish(id, data.revision);
  }
  @Post(':id/disable') async disable(@Param('id') id: string) {
    return this.lifecycle.disable(id);
  }
  @Post(':id/inboxes/:connectionId/reset') async resetInbox(
    @Param('id') id: string,
    @Param('connectionId') connectionId: string,
    @Body() body: unknown,
  ) {
    return this.inbox.resetInbox(id, connectionId, body);
  }
  @Post(':id/trash') async trash(@Param('id') id: string) {
    return this.lifecycle.trash(id);
  }
  @Post(':id/restore') async restore(@Param('id') id: string) {
    return this.lifecycle.restore(id);
  }
  @Delete(':id') @WorkspacePermission('owner') async remove(@Param('id') id: string) {
    return this.lifecycle.remove(id);
  }
  @ApiOperation({ summary: 'Run a saved draft or preview with simulated writes' })
  @Post(':id/runs')
  async run(@Param('id') id: string, @Body() body: unknown) {
    return this.requests.run(id, body);
  }
}

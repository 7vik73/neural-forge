import { JsonSchema, WorkflowSchema } from '@forge/contracts';
import { sanitizedExport } from '@forge/workflow';
import {
  Body,
  Controller,
  Get,
  Delete,
  Query,
  HttpException,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CronExpressionParser } from 'cron-parser';
import { z } from 'zod';
import { WorkspaceGuard, WorkspacePermission } from '../identity/auth.js';
import { Database, json } from '../infrastructure/database.js';
import { selectedGmailAccounts } from './email-trigger.js';
import { currentWorkspace } from '../identity/scope.js';
import { lockRun, ExecutionEngine } from './engine.js';
const object = z.record(z.string(), JsonSchema);

@ApiTags('Workflows')
@UseGuards(WorkspaceGuard)
@Controller('api/v1/workspaces/:workspaceId/workflows')
export class WorkflowsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {}
  @Get() async list(@Query('trash') trash?: string) {
    const workflows = await this.db.workflow.findMany({
      where: { deletedAt: trash === 'true' ? { not: null } : null },
      orderBy: { updatedAt: 'desc' },
      include: {
        runs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, createdAt: true },
        },
        checkpoints: true,
      },
    });
    return workflows.map(({ webhookHash, ...w }) => w);
  }
  @Post() async create(@Body() body: unknown) {
    const data = z
      .object({
        name: z.string().min(1).max(120),
        description: z.string().max(500).default(''),
        definition: WorkflowSchema,
      })
      .parse(body);
    const workspace = await this.db.workspace.findUniqueOrThrow({
      where: { id: currentWorkspace() },
    });
    const settings = workspace.settings as any;
    data.definition.settings.timezone = String(
      settings.timezone || data.definition.settings.timezone,
    );
    if (!data.definition.settings.ai && settings.ai) data.definition.settings.ai = settings.ai;
    return this.db.workflow.create({
      data: { name: data.name, description: data.description, draft: json(data.definition) },
      select: { id: true, name: true },
    });
  }
  @Post('import') async import(@Body() body: unknown) {
    const data = z
      .object({ name: z.string().min(1).max(120), definition: WorkflowSchema })
      .parse(body);
    const issues = await this.engine.validate(data.definition, true);
    if (issues.some((i) => i.message.includes('unavailable')))
      throw new Error(
        'This workflow contains retired or unsupported operations. Remove Notes and Google Sheets steps before importing.',
      );
    const sanitized = sanitizedExport(data.definition);
    return this.db.workflow.create({
      data: { name: data.name, draft: json(sanitized.definition), enabled: false },
      select: { id: true, name: true },
    });
  }
  @Get(':id/export') async export(@Param('id') id: string) {
    const workflow = await this.db.workflow.findUniqueOrThrow({ where: { id } });
    return { name: workflow.name, ...sanitizedExport(WorkflowSchema.parse(workflow.draft)) };
  }
  @Get(':id') async get(@Param('id') id: string) {
    const { webhookHash, ...workflow } = await this.db.workflow.findUniqueOrThrow({
      where: { id },
    });
    const live =
      workflow.enabled && workflow.publishedId
        ? await this.db.workflowVersion.findUnique({ where: { id: workflow.publishedId } })
        : null;
    const definition = WorkflowSchema.parse(live?.definition ?? workflow.draft);
    const trigger = definition.nodes.find((n) => n.type === 'trigger.schedule');
    let nextRun: string | null = null;
    if (trigger)
      try {
        nextRun = CronExpressionParser.parse(String(trigger.config.cron), {
          tz: String(trigger.config.timezone ?? definition.settings.timezone),
        })
          .next()
          .toISOString();
      } catch {}
    if (trigger?.config.runAt)
      nextRun =
        Date.parse(String(trigger.config.runAt)) > Date.now()
          ? new Date(String(trigger.config.runAt)).toISOString()
          : null;
    const checkpoint = await this.db.checkpoint.findUnique({ where: { workflowId: id } });
    const values = (checkpoint?.value ?? {}) as any;
    const incoming = definition.nodes.find((n) => n.type.startsWith('trigger.'));
    const polled =
      incoming &&
      [
        'trigger.gmail',
        'trigger.telegram',
        'trigger.slack',
        'trigger.outlook',
        'trigger.calendar',
        'trigger.file',
      ].includes(incoming.type);
    const sourceStatus =
      incoming?.type === 'trigger.gmail'
        ? selectedGmailAccounts(incoming).map((connectionId) => ({
            connectionId,
            ...values.accounts?.[connectionId],
          }))
        : incoming?.type === 'trigger.outlook'
          ? [
              {
                connectionId: String(incoming.config.connectionId),
                ...(values.accounts?.[String(incoming.config.connectionId)] || values),
              },
            ]
          : polled
            ? [{ connectionId: String(incoming.config.connectionId || incoming.type), ...values }]
            : [];
    const triggerStatus = !workflow.enabled
      ? 'Off'
      : sourceStatus.some((s) => s.error)
        ? 'Needs attention'
        : sourceStatus.length && sourceStatus.some((s) => !s.initialized)
          ? 'Starting'
          : 'On';
    const pendingEvents = await this.db.triggerEvent.count({
      where: { workflowId: id, admitted: false },
    });
    return { ...workflow, nextRun, triggerStatus, sourceStatus, pendingEvents };
  }
  @Patch(':id') async update(@Param('id') id: string, @Body() body: unknown) {
    const data = z
      .object({
        name: z.string().min(1).max(120),
        definition: WorkflowSchema,
        revision: z.number().int().min(0),
      })
      .parse(body);
    const changed = await this.db.workflow.updateMany({
      where: { id, revision: data.revision, deletedAt: null },
      data: { name: data.name, draft: json(data.definition), revision: { increment: 1 } },
    });
    if (!changed.count)
      throw new HttpException('This workflow changed in another tab. Reload before saving.', 409);
    return { revision: data.revision + 1 };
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
    await this.db.workflow.update({ where: { id }, data: { enabled: false } });
    return { ok: true };
  }
  @Post(':id/inboxes/:connectionId/reset') async resetInbox(
    @Param('id') id: string,
    @Param('connectionId') connectionId: string,
    @Body() body: unknown,
  ) {
    z.object({ skipPending: z.literal(true) }).parse(body);
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, id);
      const workflow = await tx.workflow.findUniqueOrThrow({ where: { id } });
      const version = workflow.publishedId
        ? await tx.workflowVersion.findUnique({ where: { id: workflow.publishedId } })
        : null;
      const trigger = WorkflowSchema.parse(version?.definition ?? workflow.draft).nodes.find(
        (n) => n.type === 'trigger.gmail',
      );
      if (!trigger || !selectedGmailAccounts(trigger).includes(connectionId))
        throw new Error('Choose a Gmail inbox used by this workflow.');
      const checkpoint = await tx.checkpoint.findUnique({ where: { workflowId: id } });
      if (checkpoint) {
        const accounts = { ...((checkpoint.value as any).accounts || {}) };
        delete accounts[connectionId];
        await tx.checkpoint.update({
          where: { workflowId: id },
          data: { value: json({ accounts }) },
        });
      }
    });
    return {
      ok: true,
      notice: 'Inbox reset. Pending emails are skipped; a new baseline will be established.',
    };
  }
  @Post(':id/trash') async trash(@Param('id') id: string) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, id);
      await tx.workflow.update({
        where: { id },
        data: { deletedAt: new Date(), enabled: false, webhookHash: null },
      });
    });
    const runs = await this.db.run.findMany({
      where: { workflowId: id, status: { in: ['queued', 'running', 'waiting'] } },
    });
    for (const run of runs) await this.engine.cancel(run.id);
    return { ok: true };
  }
  @Post(':id/restore') async restore(@Param('id') id: string) {
    await this.db.workflow.update({
      where: { id },
      data: { deletedAt: null, enabled: false, webhookHash: null },
    });
    return { ok: true };
  }
  @Delete(':id') @WorkspacePermission('owner') async remove(@Param('id') id: string) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, id);
      const workflow = await tx.workflow.findUniqueOrThrow({ where: { id } });
      if (!workflow.deletedAt) throw new Error('Move this workflow to Trash first.');
      const leased = await tx.nodeExecution.count({
        where: { run: { workflowId: id }, leaseUntil: { gt: new Date() } },
      });
      if (leased) throw new Error('Cancellation is settling. Try permanent deletion shortly.');
      const runs = await tx.run.findMany({ where: { workflowId: id }, select: { id: true } });
      await tx.artifact.deleteMany({ where: { runId: { in: runs.map((r) => r.id) } } });
      await tx.workflow.delete({ where: { id } });
    });
    return { ok: true };
  }
  @ApiOperation({ summary: 'Run a saved draft or preview with simulated writes' })
  @Post(':id/runs')
  async run(@Param('id') id: string, @Body() body: unknown) {
    const data = z
      .object({ input: object.default({}), preview: z.boolean().default(false) })
      .parse(body);
    const workflow = await this.db.workflow.findUniqueOrThrow({ where: { id } });
    const issues = await this.engine.validate(workflow.draft, data.preview);
    if (issues.length) return { issues };
    return this.engine.createRun(id, data.input, data.preview);
  }
}

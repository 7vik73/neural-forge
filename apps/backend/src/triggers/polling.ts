import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { Connections } from '../connections/connections.js';
import { ExecutionEngine } from '../execution/engine.js';
import { lockRun } from '../execution/execution-locks.js';
import { Database, json } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { Operations } from '../operations/operations.js';
import { EmailAdmission } from './email-admission.js';
import { GmailPoller } from './gmail-poller.js';
import { OutlookPoller } from './outlook-poller.js';
import { TelegramInbox } from './telegram-inbox.js';
import { TriggerReader } from './trigger-reader.js';
@Injectable()
export class Polling {
  private readonly reader: TriggerReader;
  private readonly gmail: GmailPoller;
  private readonly outlook: OutlookPoller;
  private readonly telegram: TelegramInbox;
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Connections) connections: Connections,
    @Inject(Operations) operations: Operations,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
  ) {
    this.reader = new TriggerReader(connections, operations);
    const admission = new EmailAdmission(db, engine);
    this.gmail = new GmailPoller(db, this.reader, admission);
    this.outlook = new OutlookPoller(db, connections, admission);
    this.telegram = new TelegramInbox(db, connections, engine);
  }
  async tick() {
    const workflows = await this.db.workflow.findMany({
      where: { enabled: true, deletedAt: null, publishedId: { not: null } },
      include: { checkpoints: true },
    });
    const telegram = new Map<
      string,
      { workflowId: string; versionId: string; initialized: boolean }[]
    >();
    for (const workflow of workflows) {
      const version = await this.db.workflowVersion.findUnique({
        where: { id: workflow.publishedId! },
      });
      if (!version) continue;
      const trigger = WorkflowSchema.parse(version.definition).nodes.find((n) =>
        n.type.startsWith('trigger.'),
      )!;
      if (trigger.type !== 'trigger.telegram') continue;
      const connectionId = String(trigger.config.connectionId);
      const group = telegram.get(connectionId) ?? [];
      group.push({
        workflowId: workflow.id,
        versionId: version.id,
        initialized:
          (workflow.checkpoints[0]?.value as JsonObject | undefined)?.initialized === true,
      });
      telegram.set(connectionId, group);
    }
    for (const [connectionId, group] of telegram) {
      try {
        await this.telegram.telegramInbox(connectionId, group);
      } catch (error) {
        for (const item of group) {
          const before = (
            await this.db.checkpoint.findUnique({ where: { workflowId: item.workflowId } })
          )?.value as JsonObject | undefined;
          await this.db.checkpoint.upsert({
            where: { workflowId: item.workflowId },
            create: {
              workflowId: item.workflowId,
              value: { error: redact((error as Error).message) },
            },
            update: { value: json({ ...before, error: redact((error as Error).message) }) },
          });
        }
      }
    }
    for (const workflow of workflows) {
      const version = await this.db.workflowVersion.findUnique({
        where: { id: workflow.publishedId! },
      });
      if (!version) continue;
      const trigger = WorkflowSchema.parse(version.definition).nodes.find((n) =>
        n.type.startsWith('trigger.'),
      )!;
      if (
        ![
          'trigger.file',
          'trigger.gmail',
          'trigger.calendar',
          'trigger.slack',
          'trigger.outlook',
        ].includes(trigger.type)
      )
        continue;
      if (trigger.type === 'trigger.outlook') {
        await this.outlook.outlookWorkflow(workflow.id, version.id, trigger);
        continue;
      }
      if (trigger.type === 'trigger.gmail') {
        await this.gmail.gmailWorkflow(workflow.id, version.id, trigger);
        continue;
      }
      const checkpoint = workflow.checkpoints[0];
      const before = checkpoint?.value as JsonObject | undefined;
      try {
        const result = await this.reader.read(trigger, before);
        await this.db.$transaction(
          async (tx) => {
            await lockRun(tx, workflow.id);
            const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflow.id } });
            if (!current.enabled || current.publishedId !== version.id) return;
            const latest = await tx.checkpoint.findUnique({ where: { workflowId: workflow.id } });
            if ((latest?.updatedAt.getTime() ?? null) !== (checkpoint?.updatedAt.getTime() ?? null))
              return;
            for (const incoming of result.events)
              await this.engine.createRun(
                workflow.id,
                incoming.input,
                false,
                true,
                `${workflow.id}-${version.id}-${incoming.key}`,
                tx,
              );
            await tx.checkpoint.upsert({
              where: { workflowId: workflow.id },
              create: {
                workflowId: workflow.id,
                value: json({ ...result.checkpoint, lastCheckedAt: new Date().toISOString() }),
              },
              update: {
                value: json({ ...result.checkpoint, lastCheckedAt: new Date().toISOString() }),
              },
            });
          },
          { timeout: 20_000 },
        );
      } catch (error) {
        const message = redact((error as Error).message);
        await this.db.checkpoint
          .upsert({
            where: { workflowId: workflow.id },
            create: { workflowId: workflow.id, value: { error: message } },
            update: { value: json({ ...before, error: message }) },
          })
          .catch(() => {});
      }
    }
  }
}

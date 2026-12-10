import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { randomBytes } from 'node:crypto';
import { lockRun } from '../execution/execution-locks.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, dispatch, json } from '../infrastructure/database.js';
import { digest } from '../infrastructure/security.js';
import { selectedGmailAccounts, triggerIdentity } from '../triggers/email-filter.js';
import { initialOutlookCheckpoint } from '../triggers/outlook-checkpoint.js';
import { WorkflowValidation } from './workflow-validation.js';
export class WorkflowPublishing {
  constructor(
    private readonly db: Database,
    private readonly validation: WorkflowValidation,
  ) {}
  async publish(id: string, revision: number) {
    const workflow = await this.db.workflow.findUniqueOrThrow({ where: { id } });
    if (workflow.revision !== revision)
      throw new Error('This workflow changed in another tab. Reload before enabling it.');
    const issues = await this.validation.validate(workflow.draft);
    if (issues.length) return { ok: false, issues };
    const schedule = WorkflowSchema.parse(workflow.draft).nodes.find(
      (node) => node.type === 'trigger.schedule',
    );
    if (schedule?.config.runAt && Date.parse(String(schedule.config.runAt)) <= Date.now())
      return {
        ok: false,
        issues: [
          {
            nodeId: schedule.id,
            field: 'runAt',
            message: 'Choose a future date and time for this one-time schedule.',
          },
        ],
      };
    return this.db.$transaction(async (tx) => {
      await lockRun(tx, `connection-lifecycle:${currentWorkspace()}`);
      await lockRun(tx, id);
      const current = await tx.workflow.findUniqueOrThrow({ where: { id } });
      if (current.revision !== revision)
        throw new Error('This workflow changed. Reload before enabling it.');
      const currentIssues = await this.validation.validate(current.draft);
      if (currentIssues.length) return { ok: false, issues: currentIssues };
      if (current.deletedAt)
        throw new Error('Restore this workflow from Trash before enabling it.');
      const previous = current.publishedId
        ? await tx.workflowVersion.findUnique({ where: { id: current.publishedId } })
        : null;
      const previousTrigger = previous
        ? WorkflowSchema.parse(previous.definition).nodes.find((n) => n.type.startsWith('trigger.'))
        : undefined;
      const nextTrigger = WorkflowSchema.parse(current.draft).nodes.find((n) =>
        n.type.startsWith('trigger.'),
      )!;
      const preserveOutlook =
        previousTrigger?.type === 'trigger.outlook' && nextTrigger.type === 'trigger.outlook';
      const keepCheckpoint =
        preserveOutlook ||
        (current.enabled &&
          !!previousTrigger &&
          triggerIdentity(previousTrigger) === triggerIdentity(nextTrigger));
      const number = await tx.workflowVersion.count({ where: { workflowId: id } });
      const version = await tx.workflowVersion.create({
        data: { workflowId: id, number: number + 1, definition: json(current.draft) },
      });
      const token = randomBytes(32).toString('hex');
      await tx.workflow.update({
        where: { id },
        data: { enabled: true, publishedId: version.id, webhookHash: digest(token) },
      });
      if (!keepCheckpoint) {
        await tx.checkpoint.deleteMany({ where: { workflowId: id } });
        await tx.triggerEvent.updateMany({
          where: { workflowId: id, admitted: false },
          data: { admitted: true, input: json({}) },
        });
      } else if (nextTrigger.type === 'trigger.gmail') {
        await tx.triggerEvent.updateMany({
          where: {
            workflowId: id,
            admitted: false,
            sourceId: { notIn: selectedGmailAccounts(nextTrigger) },
          },
          data: { admitted: true, input: json({}) },
        });
        const checkpoint = await tx.checkpoint.findUnique({ where: { workflowId: id } });
        if (checkpoint) {
          const accounts = ((checkpoint.value as JsonObject).accounts ?? {}) as Record<
            string,
            JsonObject
          >;
          await tx.checkpoint.update({
            where: { workflowId: id },
            data: {
              value: json({
                accounts: Object.fromEntries(
                  Object.entries(accounts).filter(([key]) =>
                    selectedGmailAccounts(nextTrigger).includes(key),
                  ),
                ),
              }),
            },
          });
        }
      }
      if (nextTrigger.type === 'trigger.outlook') {
        const checkpoint = await tx.checkpoint.findUnique({ where: { workflowId: id } });
        const value = (checkpoint?.value || {}) as JsonObject;
        const accounts = (value.accounts || {}) as Record<string, JsonObject>;
        const connectionId = String(nextTrigger.config.connectionId);
        if (value.delta && previousTrigger?.type === 'trigger.outlook')
          accounts[String(previousTrigger.config.connectionId)] = value;
        if (!accounts[connectionId]) accounts[connectionId] = initialOutlookCheckpoint(nextTrigger);
        await tx.checkpoint.upsert({
          where: { workflowId: id },
          create: { workflowId: id, value: json({ accounts }) },
          update: { value: json({ accounts }) },
        });
      }
      if (nextTrigger.type === 'trigger.schedule' && nextTrigger.config.runAt)
        await dispatch(
          tx,
          'schedule',
          { workflowId: id, versionId: version.id },
          new Date(String(nextTrigger.config.runAt)),
        );
      return { ok: true, versionId: version.id, webhookToken: token };
    });
  }
}

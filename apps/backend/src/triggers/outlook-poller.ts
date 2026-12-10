import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Connections } from '../connections/connections.js';
import { lockRun } from '../execution/execution-locks.js';
import { Database, json } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { EmailAdmission } from './email-admission.js';
import { initialOutlookCheckpoint, readOutlookPage } from './outlook-checkpoint.js';
export class OutlookPoller {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
    private readonly admission: EmailAdmission,
  ) {}
  async outlookWorkflow(workflowId: string, versionId: string, trigger: WorkflowNode) {
    const connectionId = String(trigger.config.connectionId);
    let before: JsonObject | undefined;
    try {
      before = await this.db.$transaction(async (tx) => {
        await lockRun(tx, workflowId);
        const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        if (!current.enabled || current.deletedAt || current.publishedId !== versionId)
          return undefined;
        const existing = await tx.checkpoint.findUnique({ where: { workflowId } });
        const value = (existing?.value || {}) as JsonObject;
        const accounts = (value.accounts || {}) as Record<string, JsonObject>;
        if (accounts[connectionId]) return accounts[connectionId];
        const state = value.delta ? value : initialOutlookCheckpoint(trigger);
        await tx.checkpoint.upsert({
          where: { workflowId },
          create: { workflowId, value: json({ accounts: { ...accounts, [connectionId]: state } }) },
          update: { value: json({ accounts: { ...accounts, [connectionId]: state } }) },
        });
        return state;
      });
      if (!before) return;
      const result = await readOutlookPage(this.connections, trigger, before);
      await this.db.$transaction(
        async (tx) => {
          await lockRun(tx, workflowId);
          const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
          if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
          const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
          const accounts = ((latest?.value as JsonObject)?.accounts || {}) as Record<
            string,
            JsonObject
          >;
          if (JSON.stringify(accounts[connectionId]) !== JSON.stringify(before)) return;
          for (const incoming of result.events) {
            await tx.triggerEvent.upsert({
              where: {
                workflowId_sourceId_eventId: {
                  workflowId,
                  sourceId: connectionId,
                  eventId: incoming.key,
                },
              },
              create: {
                workflowId,
                sourceId: connectionId,
                eventId: incoming.key,
                input: json(incoming.input),
              },
              update: {},
            });
          }
          await tx.checkpoint.update({
            where: { workflowId },
            data: { value: json({ accounts: { ...accounts, [connectionId]: result.checkpoint } }) },
          });
        },
        { timeout: 20_000 },
      );
    } catch (error) {
      await this.db.$transaction(async (tx) => {
        await lockRun(tx, workflowId);
        const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
        const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
        const accounts = ((latest?.value as JsonObject)?.accounts || {}) as Record<
          string,
          JsonObject
        >;
        if (before && JSON.stringify(accounts[connectionId]) !== JSON.stringify(before)) return;
        await tx.checkpoint.upsert({
          where: { workflowId },
          create: {
            workflowId,
            value: json({
              accounts: {
                [connectionId]: { ...(before || {}), error: redact((error as Error).message) },
              },
            }),
          },
          update: {
            value: json({
              accounts: {
                ...accounts,
                [connectionId]: {
                  ...accounts[connectionId],
                  error: redact((error as Error).message),
                },
              },
            }),
          },
        });
      });
    }
    await this.admission.admitEmail(workflowId, versionId, trigger, [connectionId], 'outlook');
  }
}

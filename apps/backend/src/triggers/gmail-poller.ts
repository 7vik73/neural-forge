import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { lockRun } from '../execution/execution-locks.js';
import { Database, json } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { EmailAdmission } from './email-admission.js';
import { gmailQuery, matchesEmail, selectedGmailAccounts } from './email-filter.js';
import { TriggerReader } from './trigger-reader.js';
export class GmailPoller {
  constructor(
    private readonly db: Database,
    private readonly reader: TriggerReader,
    private readonly admission: EmailAdmission,
  ) {}
  async gmailWorkflow(workflowId: string, versionId: string, trigger: WorkflowNode) {
    for (const connectionId of selectedGmailAccounts(trigger)) {
      const checkpoint = await this.db.checkpoint.findUnique({ where: { workflowId } });
      const stored = (checkpoint?.value ?? {}) as JsonObject;
      const accounts = (stored.accounts ?? {}) as Record<string, JsonObject>;
      const before = accounts[connectionId];
      const node = {
        ...trigger,
        config: { ...trigger.config, connectionId, query: gmailQuery(trigger.config) },
      };
      try {
        const result = await this.reader.read(node, before);
        await this.db.$transaction(
          async (tx) => {
            await lockRun(tx, workflowId);
            const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
            if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
            const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
            const values = ((latest?.value as JsonObject)?.accounts ?? {}) as Record<
              string,
              JsonObject
            >;
            if (JSON.stringify(values[connectionId]) !== JSON.stringify(before)) return;
            for (const incoming of result.events) {
              if (!matchesEmail(incoming.input, trigger.config)) continue;
              const already = await tx.triggerEvent.findUnique({
                where: {
                  workflowId_sourceId_eventId: {
                    workflowId,
                    sourceId: connectionId,
                    eventId: incoming.key,
                  },
                },
              });
              if (already) continue;
              await tx.triggerEvent.create({
                data: {
                  workflowId,
                  sourceId: connectionId,
                  eventId: incoming.key,
                  input: json({
                    ...incoming.input,
                    connectionId,
                    account: String(result.checkpoint.account || connectionId),
                  }),
                },
              });
            }
            const value = json({
              accounts: {
                ...values,
                [connectionId]: { ...result.checkpoint, lastCheckedAt: new Date().toISOString() },
              },
            });
            await tx.checkpoint.upsert({
              where: { workflowId },
              create: { workflowId, value },
              update: { value },
            });
          },
          { timeout: 20_000 },
        );
      } catch (error) {
        await this.db
          .$transaction(async (tx) => {
            await lockRun(tx, workflowId);
            const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
            if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
            const latest = await tx.checkpoint.findUnique({ where: { workflowId } });
            const values = ((latest?.value as JsonObject)?.accounts ?? {}) as Record<
              string,
              JsonObject
            >;
            const value = json({
              accounts: {
                ...values,
                [connectionId]: {
                  ...values[connectionId],
                  error: redact((error as Error).message),
                  lastAttemptAt: new Date().toISOString(),
                },
              },
            });
            await tx.checkpoint.upsert({
              where: { workflowId },
              create: { workflowId, value },
              update: { value },
            });
          })
          .catch(() => {});
      }
    }
    await this.admission.admitEmail(
      workflowId,
      versionId,
      trigger,
      selectedGmailAccounts(trigger),
      'gmail',
    );
  }
}

import { WorkflowSchema } from '@forge/contracts';
import { z } from 'zod';
import { lockRun } from '../execution/engine.js';
import { Database, json } from '../infrastructure/database.js';
import { selectedGmailAccounts } from '../triggers/email-filter.js';
export class InboxReset {
  constructor(private readonly db: Database) {}
  async resetInbox(id: string, connectionId: string, body: unknown) {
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
}

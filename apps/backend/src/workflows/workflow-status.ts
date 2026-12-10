import { WorkflowSchema } from '@forge/contracts';
import { CronExpressionParser } from 'cron-parser';
import { Database } from '../infrastructure/database.js';
import { selectedGmailAccounts } from '../triggers/email-filter.js';
export class WorkflowStatus {
  constructor(private readonly db: Database) {}
  async list(trash?: string) {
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
  async get(id: string) {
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
}

import { catalog } from '@forge/connectors';
import { WorkflowSchema, type WorkflowDefinition } from '@forge/contracts';
import { validateWorkflow } from '@forge/workflow';
import { CronExpressionParser } from 'cron-parser';
import { Operations } from '../operations/operations.js';
export class WorkflowValidation {
  constructor(private readonly operations: Operations) {}
  async validate(definition: unknown, preview = false) {
    const issues = this.definitionIssues(definition, preview);
    if (issues.length) return issues;
    const graph = WorkflowSchema.parse(definition);
    const walk = async (g: WorkflowDefinition) => {
      for (const node of g.nodes) {
        try {
          await this.operations.validateNode(node, g.settings.ai, preview);
        } catch (error) {
          issues.push({
            nodeId: node.id,
            field: node.config.connectionId ? 'connectionId' : undefined,
            message: (error as Error).message,
          });
        }
        if (
          node.type === 'trigger.schedule' &&
          node.config.runAt &&
          !Number.isFinite(Date.parse(String(node.config.runAt)))
        )
          issues.push({
            nodeId: node.id,
            message: 'Choose a valid one-time schedule date and time.',
          });
        if (node.type === 'trigger.schedule')
          try {
            CronExpressionParser.parse(String(node.config.cron), {
              tz: String(node.config.timezone ?? g.settings.timezone),
            }).next();
          } catch {
            issues.push({ nodeId: node.id, message: 'Choose a valid schedule and timezone.' });
          }
        if (node.type === 'logic.foreach') {
          const body = WorkflowSchema.parse(node.config.body);
          if (!body.settings.ai) body.settings.ai = g.settings.ai;
          await walk(body);
        }
      }
    };
    await walk(graph);
    return issues;
  }
  definitionIssues(value: unknown, preview: boolean) {
    const issues = validateWorkflow(value, catalog);
    if (!preview) return issues;
    const parsed = WorkflowSchema.safeParse(value);
    if (!parsed.success) return issues;
    return issues.filter((issue) => {
      const node = parsed.data.nodes.find((n) => n.id === issue.nodeId);
      const definition = catalog.find((d) => d.type === node?.type);
      return !(
        issue.message.startsWith('Set “') &&
        issue.field &&
        node &&
        (node.type.startsWith('trigger.') || definition?.effect === 'write') &&
        definition?.fields.find((f) => f.key === issue.field)?.target === 'config'
      );
    });
  }
}

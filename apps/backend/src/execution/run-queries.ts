import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
export class RunQueries {
  constructor(private readonly db: Database) {}
  list() {
    return this.db.run.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { workflow: { select: { name: true } } },
    });
  }
  async get(id: string) {
    const run = await this.db.run.findUniqueOrThrow({
      where: { id },
      include: {
        workflow: { select: { name: true } },
        scopes: true,
        nodes: { include: { attempts: true }, orderBy: [{ scope: 'asc' }, { startedAt: 'asc' }] },
      },
    });
    const settings = (await this.db.workspace.findUnique({ where: { id: currentWorkspace() } }))
      ?.settings as JsonObject | undefined;
    if (settings?.retainAIDetails !== true)
      for (const node of run.nodes) {
        const scope = run.scopes.find((s) => s.key === node.scope);
        const definition = WorkflowSchema.parse(scope?.definition);
        if (definition.nodes.find((n) => n.id === node.nodeId)?.type.startsWith('ai.'))
          node.input = { notice: 'AI input details are hidden by your retention setting.' };
      }
    return run;
  }
}

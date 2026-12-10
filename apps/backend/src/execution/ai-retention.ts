import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { currentWorkspace } from '../identity/access-context.js';
import { Prisma, type Tx } from '../infrastructure/database.js';
export class AIRetention {
  constructor() {}
  async purgeAIDetails(tx: Tx, runId: string) {
    const settings = (await tx.workspace.findUnique({ where: { id: currentWorkspace() } }))
      ?.settings as JsonObject | undefined;
    if (settings?.retainAIDetails === true) return;
    for (const scope of await tx.runScope.findMany({ where: { runId } })) {
      const ids = WorkflowSchema.parse(scope.definition)
        .nodes.filter((n) => n.type.startsWith('ai.'))
        .map((n) => n.id);
      if (ids.length)
        await tx.nodeExecution.updateMany({
          where: { runId, scope: scope.key, nodeId: { in: ids } },
          data: { input: Prisma.DbNull },
        });
    }
  }
}

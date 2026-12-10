import { JsonSchema } from '@forge/contracts';
import { z } from 'zod';
import { ExecutionEngine } from '../execution/engine.js';
import { Database } from '../infrastructure/database.js';
export class WorkflowRunRequests {
  constructor(
    private readonly db: Database,
    private readonly engine: ExecutionEngine,
  ) {}

  async run(id: string, body: unknown) {
    const data = z
      .object({ input: object.default({}), preview: z.boolean().default(false) })
      .parse(body);
    const workflow = await this.db.workflow.findUniqueOrThrow({ where: { id } });
    const issues = await this.engine.validate(workflow.draft, data.preview);
    if (issues.length) return { issues };
    return this.engine.createRun(id, data.input, data.preview);
  }
}
const object = z.record(z.string(), JsonSchema);

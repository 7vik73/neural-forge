import { WorkflowSchema } from '@forge/contracts';
import { sanitizedExport } from '@forge/workflow';
import { z } from 'zod';
import { ExecutionEngine } from '../execution/engine.js';
import { Database, json } from '../infrastructure/database.js';
export class WorkflowTransfer {
  constructor(
    private readonly db: Database,
    private readonly engine: ExecutionEngine,
  ) {}
  async import(body: unknown) {
    const data = z
      .object({ name: z.string().min(1).max(120), definition: WorkflowSchema })
      .parse(body);
    const issues = await this.engine.validate(data.definition, true);
    if (issues.some((i) => i.message.includes('unavailable')))
      throw new Error(
        'This workflow contains retired or unsupported operations. Remove Notes and Google Sheets steps before importing.',
      );
    const sanitized = sanitizedExport(data.definition);
    return this.db.workflow.create({
      data: { name: data.name, draft: json(sanitized.definition), enabled: false },
      select: { id: true, name: true },
    });
  }
  async export(id: string) {
    const workflow = await this.db.workflow.findUniqueOrThrow({ where: { id } });
    return { name: workflow.name, ...sanitizedExport(WorkflowSchema.parse(workflow.draft)) };
  }
}

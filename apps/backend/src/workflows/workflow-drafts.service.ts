import { WorkflowSchema } from '@forge/contracts';
import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, json } from '../infrastructure/database.js';
export class WorkflowDrafts {
  constructor(private readonly db: Database) {}
  async create(body: unknown) {
    const data = z
      .object({
        name: z.string().min(1).max(120),
        description: z.string().max(500).default(''),
        definition: WorkflowSchema,
      })
      .parse(body);
    const workspace = await this.db.workspace.findUniqueOrThrow({
      where: { id: currentWorkspace() },
    });
    const settings = workspace.settings as any;
    data.definition.settings.timezone = String(
      settings.timezone || data.definition.settings.timezone,
    );
    if (!data.definition.settings.ai && settings.ai) data.definition.settings.ai = settings.ai;
    return this.db.workflow.create({
      data: { name: data.name, description: data.description, draft: json(data.definition) },
      select: { id: true, name: true },
    });
  }
  async update(id: string, body: unknown) {
    const data = z
      .object({
        name: z.string().min(1).max(120),
        definition: WorkflowSchema,
        revision: z.number().int().min(0),
      })
      .parse(body);
    const changed = await this.db.workflow.updateMany({
      where: { id, revision: data.revision, deletedAt: null },
      data: { name: data.name, draft: json(data.definition), revision: { increment: 1 } },
    });
    if (!changed.count)
      throw new HttpException('This workflow changed in another tab. Reload before saving.', 409);
    return { revision: data.revision + 1 };
  }
}

import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { HttpException } from '@nestjs/common';
import { config } from '../config.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, dispatch, event, json, type Tx } from '../infrastructure/database.js';
import { WorkflowValidation } from '../workflows/workflow-validation.js';
import { lockRun } from './execution-locks.js';
export class RunCreation {
  constructor(
    private readonly db: Database,
    private readonly validation: WorkflowValidation,
  ) {}
  async createRun(
    workflowId: string,
    input: JsonObject,
    preview = false,
    published = false,
    triggerKey?: string,
    txArg?: Tx,
  ) {
    const create = async (tx: Tx) => {
      await lockRun(tx, workflowId);
      const workflow = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
      if (workflow.deletedAt)
        throw new Error('Restore this workflow from Trash before running it.');
      if (published && (!workflow.enabled || !workflow.publishedId))
        throw new Error('This workflow is not enabled.');
      const version = published
        ? await tx.workflowVersion.findUniqueOrThrow({ where: { id: workflow.publishedId! } })
        : null;
      const definition = WorkflowSchema.parse(version?.definition ?? workflow.draft);
      const issues = this.validation.definitionIssues(definition, preview);
      if (issues.length) throw new Error(issues.map((i) => i.message).join(' '));
      if (triggerKey) {
        const existing = await tx.run.findUnique({ where: { triggerKey } });
        if (existing) return existing;
      }
      await lockRun(tx, `run-admission:${currentWorkspace()}`);
      const active = await tx.run.count({
        where: { status: { in: ['queued', 'running', 'waiting'] } },
      });
      if (active >= config.maxActiveRuns)
        throw new HttpException(
          'This workspace has too many active runs. Wait for a run to finish.',
          429,
        );
      const run = await tx.run.create({
        data: { workflowId, versionId: version?.id, preview, triggerKey, input: json(input) },
      });
      await tx.runScope.create({
        data: { runId: run.id, key: 'root', definition: json(definition), input: json(input) },
      });
      await dispatch(tx, 'advance', { runId: run.id });
      await event(tx, run.id, 'run.queued', { preview });
      return run;
    };
    return txArg ? create(txArg) : this.db.$transaction(create);
  }
}

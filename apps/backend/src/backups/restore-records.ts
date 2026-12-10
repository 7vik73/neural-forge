import { z } from 'zod';
import type { Tx } from '../infrastructure/database.js';
import { json, Prisma } from '../infrastructure/database.js';
import { encrypt } from '../infrastructure/security.js';
import type { RestorePayload } from './backup-format.js';
import { rewriteGraph } from './graph-rewrite.js';
import type { RestoreIdentities } from './identity-mapping.js';
export async function restoreRecords(
  tx: Tx,
  parsed: RestorePayload,
  { maps, mapped, scopeKey }: RestoreIdentities,
) {
  const fields = (name: string, row: any) => {
    const model = Prisma.dmmf.datamodel.models.find(
      (m) => m.name === name[0]!.toUpperCase() + name.slice(1),
    )!;
    const allowed = new Set(model.fields.filter((f) => f.kind !== 'object').map((f) => f.name));
    return Object.fromEntries(
      Object.entries(row).filter(
        ([key]) => allowed.has(key) && !['id', 'workspaceId'].includes(key),
      ),
    );
  };
  for (const row of parsed.tables.workflow!)
    await tx.workflow.create({
      data: {
        ...fields('workflow', row),
        id: mapped('workflow', row.id)!,
        name: row.name,
        draft: json(rewriteGraph(row.draft, maps)),
        publishedId: null,
        enabled: false,
        webhookHash: null,
      } as any,
    });
  for (const row of parsed.tables.workflowVersion!)
    await tx.workflowVersion.create({
      data: {
        ...fields('workflowVersion', row),
        id: mapped('workflowVersion', row.id)!,
        workflowId: mapped('workflow', row.workflowId)!,
        definition: json(rewriteGraph(row.definition, maps)),
      } as any,
    });
  for (const row of parsed.tables.workflow!)
    if (row.publishedId)
      await tx.workflow.update({
        where: { id: mapped('workflow', row.id)! },
        data: { publishedId: mapped('workflowVersion', row.publishedId) },
      });
  for (const row of parsed.tables.connection!)
    await tx.connection.create({
      data: {
        ...fields('connection', row),
        id: mapped('connection', row.id)!,
        name: row.name,
        kind: row.kind,
        secret: encrypt(z.record(z.string(), z.string()).parse(row.credentials)),
        status: 'untested',
      } as any,
    });
  for (const row of parsed.tables.run!)
    await tx.run.create({
      data: {
        ...fields('run', row),
        id: mapped('run', row.id)!,
        workflowId: mapped('workflow', row.workflowId)!,
        versionId: mapped('workflowVersion', row.versionId),
        triggerKey: null,
        restoredAt: new Date(),
        status: ['queued', 'running', 'waiting'].includes(row.status) ? 'cancelled' : row.status,
        input: json(row.input),
        error: ['queued', 'running', 'waiting'].includes(row.status)
          ? 'Interrupted by restore'
          : row.error,
      } as any,
    });
  for (const row of parsed.tables.runScope!)
    await tx.runScope.create({
      data: {
        ...fields('runScope', row),
        id: mapped('runScope', row.id)!,
        runId: mapped('run', row.runId)!,
        key: scopeKey(row.key),
        parentTaskId: mapped('nodeExecution', row.parentTaskId),
        definition: json(rewriteGraph(row.definition, maps)),
        input: json(row.input),
        output: row.output === null ? Prisma.DbNull : json(row.output),
        status: row.status === 'running' ? 'cancelled' : row.status,
      } as any,
    });
  for (const row of parsed.tables.nodeExecution!)
    await tx.nodeExecution.create({
      data: {
        ...fields('nodeExecution', row),
        id: mapped('nodeExecution', row.id)!,
        runId: mapped('run', row.runId)!,
        scope: scopeKey(row.scope),
        input: row.input === null ? Prisma.DbNull : json(row.input),
        output: row.output === null ? Prisma.DbNull : json(row.output),
        status: ['pending', 'running', 'waiting'].includes(row.status) ? 'cancelled' : row.status,
        leaseUntil: null,
        wakeAt: null,
      } as any,
    });
  for (const row of parsed.tables.nodeAttempt!)
    await tx.nodeAttempt.create({
      data: {
        ...fields('nodeAttempt', row),
        id: mapped('nodeAttempt', row.id)!,
        taskId: mapped('nodeExecution', row.taskId)!,
        status: ['running', 'waiting'].includes(row.status) ? 'cancelled' : row.status,
      } as any,
    });
  for (const row of parsed.tables.executionEvent!)
    await tx.executionEvent.create({
      data: {
        ...fields('executionEvent', row),
        runId: mapped('run', row.runId)!,
        type: row.type,
        data: json(row.data),
      } as any,
    });
  for (const row of parsed.tables.aIUsage!)
    await tx.aIUsage.create({
      data: { ...fields('aIUsage', row), id: mapped('aIUsage', row.id)! } as any,
    });
  for (const row of parsed.tables.artifact!)
    await tx.artifact.create({
      data: {
        ...fields('artifact', row),
        id: mapped('artifact', row.id)!,
        runId: mapped('run', row.runId)!,
        nodeId: row.nodeId,
        kind: row.kind,
        metadata: json(row.metadata),
      } as any,
    });
}

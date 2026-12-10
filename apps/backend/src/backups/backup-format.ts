import { WorkspaceSettingsSchema } from '@forge/contracts';
import { z } from 'zod';
export const envelope = z.object({
  format: z.literal('neural-forge-workspace'),
  version: z.literal(2),
  salt: z.string().max(100),
  iv: z.string().max(100),
  tag: z.string().max(100),
  data: z.string().max(90_000_000),
});
export const backupInput = z.object({ passphrase: z.string().min(12).max(200) });
export const names = [
  'workflow',
  'workflowVersion',
  'connection',
  'run',
  'runScope',
  'nodeExecution',
  'nodeAttempt',
  'executionEvent',
  'artifact',
  'aIUsage',
] as const;
export const restorePayloadSchema = z.object({
  schemaVersion: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  name: z.string().min(1).max(80),
  settings: WorkspaceSettingsSchema,
  tables: z.record(z.string(), z.array(z.record(z.string(), z.any())).max(100_000)),
  files: z.array(z.object({ path: z.string().max(1000), text: z.string().max(20_000_000) })),
});
export type RestorePayload = z.infer<typeof restorePayloadSchema>;

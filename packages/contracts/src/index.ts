import { z } from 'zod';

export const JsonSchema: z.ZodType<Json> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(JsonSchema),
    z.record(z.string(), JsonSchema),
  ]),
);
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const BindingSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('constant'), value: JsonSchema }),
  z.object({
    kind: z.literal('reference'),
    nodeId: z.string(),
    path: z.string().default(''),
    format: z.enum(['none', 'text', 'upper', 'lower', 'json', 'date']).default('none'),
  }),
]);
export type Binding = z.infer<typeof BindingSchema>;
export const NodeSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  type: z.string(),
  version: z.literal(1),
  label: z.string().min(1).max(120),
  config: z.record(z.string(), JsonSchema).default({}),
  inputs: z.record(z.string(), BindingSchema).default({}),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
});
export const EdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  sourcePort: z.enum(['out', 'true', 'false']).default('out'),
  target: z.string(),
  targetPort: z.string().default('in'),
});
export const DEFAULT_AI_MODELS = {
  gemini: 'gemini-3.5-flash-lite',
  ollama: 'qwen3:4b',
} as const;
export const DEFAULT_AI_MODEL = DEFAULT_AI_MODELS.gemini;
export const AISettingsSchema = z.object({
  provider: z.enum(['gemini', 'ollama']),
  model: z.string().max(120).optional(),
  connectionId: z.string().max(100).optional(),
});
export type AISettings = z.infer<typeof AISettingsSchema>;
export const WorkflowSchema = z.object({
  schemaVersion: z.literal(1),
  nodes: z.array(NodeSchema).max(100),
  edges: z.array(EdgeSchema).max(500),
  settings: z
    .object({
      timezone: z.string().default('UTC'),
      ai: AISettingsSchema.optional(),
      maxItems: z.number().int().min(1).max(1000).default(1000),
    })
    .default({ timezone: 'UTC', maxItems: 1000 }),
});
export type WorkflowDefinition = z.infer<typeof WorkflowSchema>;
export type WorkflowNode = z.infer<typeof NodeSchema>;
export type WorkflowEdge = z.infer<typeof EdgeSchema>;
export type Field = {
  key: string;
  label: string;
  target: 'config' | 'inputs';
  kind:
    | 'text'
    | 'textarea'
    | 'number'
    | 'select'
    | 'connections'
    | 'connection'
    | 'boolean'
    | 'json'
    | 'resource';
  resourceKind?: string;
  resourceParent?: string;
  required?: boolean;
  default?: Json;
  options?: string[];
  help?: string;
  advanced?: boolean;
};
export type NodeDefinition = {
  operationKind?: 'trigger' | 'action';
  app?: string;
  searchTerms?: string[];
  type: string;
  version: 1;
  label: string;
  description: string;
  category:
    | 'trigger'
    | 'logic'
    | 'files'
    | 'data'
    | 'telegram'
    | 'gmail'
    | 'ai'
    | 'drive'
    | 'calendar'
    | 'slack'
    | 'discord'
    | 'outlook';
  fields: Field[];
  outputs: string[];
  effect: 'read' | 'write' | 'control';
  retrySafe: boolean;
  connectionKind?: ConnectionKind;
};
export const ConnectionKinds = [
  'telegram',
  'google',
  'gemini',
  'microsoft',
  'slack',
  'discord',
] as const;
export const ConnectionKindSchema = z.enum(ConnectionKinds);
export type ConnectionKind = z.infer<typeof ConnectionKindSchema>;
export type NodeStatus =
  | 'pending'
  | 'running'
  | 'waiting'
  | 'succeeded'
  | 'skipped'
  | 'failed'
  | 'unknown'
  | 'cancelled';
export type RunStatus =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'succeeded'
  | 'failed'
  | 'unknown'
  | 'cancelled';
export type ExecutionState = { nodeId: string; status: NodeStatus; output?: JsonObject | null };
export type ValidationIssue = { nodeId?: string; field?: string; message: string };
export class OperationError extends Error {
  constructor(
    message: string,
    public readonly transient = false,
    public readonly outcomeUnknown = false,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'OperationError';
  }
}
export const ref = (nodeId: string, path = ''): Binding => ({
  kind: 'reference',
  nodeId,
  path,
  format: 'none',
});
export const constant = (value: Json): Binding => ({ kind: 'constant', value });
export const Limits = {
  nodes: 100,
  items: 1000,
  tasks: 4,
  ai: 1,
  textBytes: 1_048_576,
  fileBytes: 20_971_520,
  timeoutMs: 30_000,
  aiTimeoutMs: 300_000,
} as const;

export const TimezoneSchema = z
  .string()
  .trim()
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return !!value;
    } catch {
      return false;
    }
  }, 'Choose a valid IANA timezone.');
export const WorkspaceSettingsSchema = z.object({
  timezone: TimezoneSchema,
  retentionDays: z.number().int().min(1).max(3650).default(30),
  retainAIDetails: z.boolean().default(false),
  defaultConnections: z.record(z.string(), z.string().max(100)).default({}),
  ai: AISettingsSchema.optional(),
});
export type WorkspaceSettings = z.infer<typeof WorkspaceSettingsSchema>;

export * from './email.js';

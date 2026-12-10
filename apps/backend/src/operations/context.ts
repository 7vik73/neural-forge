import { type AISettings, type JsonObject } from '@forge/contracts';
export type OperationContext = {
  workspaceId: string;
  key: string;
  runId: string;
  preview: boolean;
  signal: AbortSignal;
  timezone: string;
  ai?: AISettings;
  predecessors: JsonObject[];
};

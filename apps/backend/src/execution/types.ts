import { type JsonObject, type WorkflowDefinition, type WorkflowNode } from '@forge/contracts';
export type ControlWork = {
  run: { id: string; preview: boolean };
  task: { id: string };
  node: WorkflowNode;
  input: JsonObject;
  attempt: number;
  graph: WorkflowDefinition;
};

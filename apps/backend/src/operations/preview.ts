import { type JsonObject, type WorkflowNode } from '@forge/contracts';
export function simulate(node: WorkflowNode, input: JsonObject): JsonObject {
  const meta: JsonObject = { simulated: true, notice: 'Preview only — no changes were made.' };
  if (node.type.startsWith('files.')) return { ...meta, path: input.path ?? 'example.txt' };
  return { ...meta, id: 'preview-message', text: input.text ?? '' };
}

import { catalog } from '@forge/connectors';
import { type WorkflowNode } from '@forge/contracts';
export const finished = ['succeeded', 'failed', 'unknown', 'cancelled'];
export const retrySafe = (node: WorkflowNode) =>
  ['files.create', 'files.update'].includes(node.type)
    ? false
    : !!catalog.find((d) => d.type === node.type)?.retrySafe;

import { catalog } from '@forge/connectors';
import { WorkflowSchema } from '@forge/contracts';
export function rewriteGraph(value: any, maps: Record<string, Map<string, string>>) {
  const graph = WorkflowSchema.parse(value);
  if (graph.nodes.some((node) => !catalog.some((d) => d.type === node.type)))
    throw new Error(
      'This backup contains retired or unsupported workflow operations. Recover it using the matching older application version.',
    );
  if (graph.settings.ai?.connectionId)
    graph.settings.ai.connectionId = maps.connection!.get(graph.settings.ai.connectionId) ?? '';
  for (const node of graph.nodes) {
    if (Array.isArray(node.config.connectionIds))
      node.config.connectionIds = node.config.connectionIds
        .map((id) => maps.connection!.get(String(id)) ?? '')
        .filter(Boolean);
    if (typeof node.config.connectionId === 'string')
      node.config.connectionId = maps.connection!.get(node.config.connectionId) ?? '';
    if (node.type === 'logic.foreach')
      node.config.body = rewriteGraph(node.config.body, maps) as any;
  }
  return graph;
}

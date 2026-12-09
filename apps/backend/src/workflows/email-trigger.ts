import type { JsonObject, WorkflowNode } from '@forge/contracts';

export function selectedGmailAccounts(node: WorkflowNode): string[] {
  const ids = Array.isArray(node.config.connectionIds)
    ? node.config.connectionIds
    : node.config.connectionId
      ? [node.config.connectionId]
      : [];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && !!id))];
}
const quote = (value: unknown) => `"${String(value).replace(/["\\\r\n]/g, ' ')}"`;
export function gmailQuery(config: JsonObject): string {
  if (config.filterMode === 'advanced') return String(config.query || 'in:inbox');
  if (!config.filterMode && config.query) return String(config.query);
  const filters = ['in:inbox'];
  if (config.filterMode === 'filters') {
    for (const field of ['from', 'to', 'subject', 'label'])
      if (config[field]) filters.push(`${field}:${quote(config[field])}`);
    if (config.bodyContains) filters.push(quote(config.bodyContains));
    if (config.hasAttachment === true) filters.push('has:attachment');
  }
  return filters.join(' ');
}
export function matchesEmail(input: JsonObject, config: JsonObject) {
  return (
    config.filterMode !== 'filters' ||
    (['from', 'to', 'subject'].every(
      (key) =>
        !config[key] ||
        String(input[key] || '')
          .toLowerCase()
          .includes(String(config[key]).toLowerCase()),
    ) &&
      (!config.bodyContains ||
        String(input.text || '')
          .toLowerCase()
          .includes(String(config.bodyContains).toLowerCase())) &&
      (config.hasAttachment !== true || input.hasAttachment === true))
  );
}
export function triggerIdentity(node: WorkflowNode) {
  const { connectionIds, connectionId, ...filters } = node.config;
  return JSON.stringify({ type: node.type, filters });
}

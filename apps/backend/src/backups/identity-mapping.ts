import { randomUUID } from 'node:crypto';
import { names, type RestorePayload } from './backup-format.js';
export function restoreIdentities(parsed: RestorePayload) {
  const maps: Record<string, Map<string, string>> = Object.fromEntries(
    names.map((name) => [
      name,
      new Map(parsed.tables[name]!.map((row) => [String(row.id), randomUUID()])),
    ]),
  );
  // Artifacts used for internal idempotency share their task identity.
  for (const row of parsed.tables.artifact!)
    if (maps.nodeExecution!.has(row.id))
      maps.artifact!.set(row.id, maps.nodeExecution!.get(row.id)!);
  const mapped = (table: string, id: string | null | undefined) =>
    id == null ? null : (maps[table]!.get(id) ?? null);
  const scopeKey = (key: string) => {
    for (const [oldId, newId] of maps.nodeExecution!)
      if (key.startsWith(`${oldId}-`)) return `${newId}${key.slice(oldId.length)}`;
    return key;
  };
  return { maps, mapped, scopeKey };
}
export type RestoreIdentities = ReturnType<typeof restoreIdentities>;

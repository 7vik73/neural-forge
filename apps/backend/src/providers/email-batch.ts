import { selectedEmailIds, type JsonObject } from '@forge/contracts';
import { redact } from '../infrastructure/security.js';

export class EmailBatchError extends Error {
  constructor(readonly result: JsonObject) {
    super(
      'Some selected emails could not be processed. Review the per-email outcomes before retrying.',
    );
  }
}
export async function emailBatch(
  input: JsonObject,
  execute: (id: string) => Promise<JsonObject>,
  signal?: AbortSignal,
): Promise<JsonObject> {
  const ids = selectedEmailIds(input);
  const items: JsonObject[] = [],
    outcomes: JsonObject[] = [];
  for (const id of ids) {
    if (signal?.aborted) throw new Error('Run cancelled.');
    try {
      const item = await execute(id);
      items.push(item);
      outcomes.push({ id, status: 'succeeded' });
    } catch (error) {
      outcomes.push({ id, status: 'failed', error: redact((error as Error).message) });
    }
  }
  const result: JsonObject = {
    ...(ids.length === 1 && items.length === 1 ? items[0] : {}),
    items,
    outcomes,
  };
  if (outcomes.some((o) => o.status === 'failed')) throw new EmailBatchError(result);
  return result;
}

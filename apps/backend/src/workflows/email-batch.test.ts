import { describe, expect, it, vi } from 'vitest';
import { emailBatch, EmailBatchError } from './email-batch.js';
import { Operations } from './operations.js';

describe('email selections', () => {
  it('preserves single-email outputs and adds a list', async () => {
    const result = await emailBatch({ id: 'old-message' }, async (id) => ({
      id,
      subject: 'Invoice',
      text: 'Full content',
    }));
    expect(result.id).toBe('old-message');
    expect(result.items).toEqual([{ id: 'old-message', subject: 'Invoice', text: 'Full content' }]);
  });
  it('reads 50 emails, without exposing an arbitrary single-email output', async () => {
    const ids = Array.from({ length: 50 }, (_, i) => `email-${i}`);
    const execute = vi.fn(async (id) => ({ id, text: 'Content' }));
    const result = await emailBatch({ ids }, execute);
    expect(execute).toHaveBeenCalledTimes(50);
    expect(result.items).toHaveLength(50);
    expect(result.id).toBeUndefined();
  });
  it.each([[], Array.from({ length: 51 }, (_, i) => String(i)), [''], [{ id: 'object' }]])(
    'rejects invalid selection %j before calling a provider',
    async (ids) => {
      const execute = vi.fn();
      await expect(emailBatch({ ids } as any, execute)).rejects.toThrow();
      expect(execute).not.toHaveBeenCalled();
    },
  );
  it('records partial outcomes and fails the batch rather than reporting success', async () => {
    try {
      await emailBatch({ ids: ['found', 'deleted', 'last'] }, async (id) => {
        if (id === 'deleted') throw new Error('Email was deleted.');
        return { id };
      });
      throw new Error('Expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(EmailBatchError);
      const result = (error as EmailBatchError).result;
      expect(result.items).toEqual([{ id: 'found' }, { id: 'last' }]);
      expect(result.outcomes).toEqual([
        { id: 'found', status: 'succeeded' },
        { id: 'deleted', status: 'failed', error: 'Email was deleted.' },
        { id: 'last', status: 'succeeded' },
      ]);
    }
  });
  it('deduplicates IDs and honors cancellation', async () => {
    const execute = vi.fn(async (id) => ({ id }));
    await emailBatch({ ids: ['a', 'a'] }, execute);
    expect(execute).toHaveBeenCalledTimes(1);
    await expect(emailBatch({ id: 'a' }, execute, AbortSignal.abort())).rejects.toThrow(
      'cancelled',
    );
  });
  it('simulates all label changes without calling Gmail', async () => {
    const { accessScope } = await import('../identity/scope.js');
    const connections = { assertNode: vi.fn() };
    const operations = new Operations({} as any, connections as any, {} as any);
    const result = await accessScope.run({ workspaceId: 'fixture' }, () =>
      operations.execute(
        {
          id: 'labels',
          type: 'gmail.label',
          version: 1,
          label: 'Labels',
          config: { connectionId: 'fixture' },
          inputs: {},
        },
        { ids: ['a', 'b'], labels: 'Review' },
        {
          workspaceId: 'fixture',
          key: 'test',
          runId: 'test',
          preview: true,
          signal: new AbortController().signal,
          timezone: 'UTC',
          predecessors: [],
        },
      ),
    );
    expect(result.items).toEqual([
      expect.objectContaining({ id: 'a', simulated: true }),
      expect.objectContaining({ id: 'b', simulated: true }),
    ]);
  });
});

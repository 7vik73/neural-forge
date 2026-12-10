import { expect, it, vi } from 'vitest';
import { createNode } from '@forge/connectors';
import { initialOutlookCheckpoint, readOutlookPage } from './outlook-trigger.js';

it('defaults new triggers to seven days but preserves new-only behavior for legacy triggers', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const node = createNode('trigger.outlook', 'mail');
  expect(node.config.initialHistory).toBe('last7');
  expect(initialOutlookCheckpoint(node, now).baseline).toBe('2026-12-03T12:00:00.000Z');
  node.config = {};
  expect(initialOutlookCheckpoint(node, now).baseline).toBe(now.toISOString());
});
it('includes the seven-day boundary, skips older/removal events, and preserves the boundary across pages', async () => {
  const node = createNode('trigger.outlook', 'mail');
  node.config.connectionId = 'account';
  const before = initialOutlookCheckpoint(node, new Date('2026-12-10T12:00:00Z'));
  const microsoft = vi
    .fn()
    .mockResolvedValueOnce({
      value: [
        {
          id: 'boundary',
          receivedDateTime: '2026-12-03T12:00:00Z',
          body: { content: 'Full email' },
        },
        { id: 'older', receivedDateTime: '2026-12-03T11:59:59Z' },
        { id: 'removed', receivedDateTime: '2026-12-09T12:00:00Z', '@removed': {} },
      ],
      '@odata.nextLink':
        'https://graph.microsoft.com/v1.0/me/mailFolders/Inbox/messages/delta?$skiptoken=next',
    })
    .mockResolvedValueOnce({
      value: [{ id: 'new', receivedDateTime: '2026-12-10T12:00:01Z' }],
      '@odata.deltaLink':
        'https://graph.microsoft.com/v1.0/me/mailFolders/Inbox/messages/delta?$deltatoken=saved',
    });
  const first = await readOutlookPage({ microsoft } as any, node, before);
  expect(first.events.map((e) => e.key)).toEqual(['boundary']);
  expect(first.checkpoint.initialized).toBe(false);
  const second = await readOutlookPage({ microsoft } as any, node, first.checkpoint);
  expect(second.checkpoint.baseline).toBe(before.baseline);
  expect(second.checkpoint.initialized).toBe(true);
  expect(second.events.map((e) => e.key)).toEqual(['new']);
  expect(microsoft.mock.calls[1]![1]).toContain('$skiptoken=next');
});
it('rejects provider continuations to other hosts', async () => {
  const node = createNode('trigger.outlook', 'mail');
  const microsoft = vi
    .fn()
    .mockResolvedValue({ value: [], '@odata.nextLink': 'https://evil.example/v1.0/me/messages' });
  await expect(
    readOutlookPage({ microsoft } as any, node, initialOutlookCheckpoint(node)),
  ).rejects.toThrow('invalid page');
});

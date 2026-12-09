import { expect, it } from 'vitest';
import { createNode } from '@forge/connectors';
import {
  gmailQuery,
  matchesEmail,
  selectedGmailAccounts,
  triggerIdentity,
} from './email-trigger.js';
it('selects only explicit Gmail inboxes and removes duplicate selections', () => {
  const trigger = createNode('trigger.gmail', 'start');
  trigger.config = { connectionIds: ['first', 'second', 'first'] };
  expect(selectedGmailAccounts(trigger)).toEqual(['first', 'second']);
});
it('builds incoming filters and checks body matching case-insensitively', () => {
  const config = {
    filterMode: 'filters',
    from: 'invoices@example.com',
    bodyContains: 'payment',
    hasAttachment: true,
  };
  expect(gmailQuery(config)).toContain('in:inbox');
  expect(gmailQuery(config)).toContain('has:attachment');
  expect(
    matchesEmail(
      { from: 'Invoices@example.com', text: 'Payment due', hasAttachment: true },
      config,
    ),
  ).toBe(true);
  expect(
    matchesEmail({ from: 'other@example.com', text: 'Payment due', hasAttachment: true }, config),
  ).toBe(false);
});
it('keeps polling identity stable for action edits and inbox selection changes', () => {
  const a = createNode('trigger.gmail', 'start');
  a.config = { filterMode: 'all', connectionIds: ['first'] };
  const b = structuredClone(a);
  b.config.connectionIds = ['first', 'second'];
  expect(triggerIdentity(a)).toBe(triggerIdentity(b));
  b.config.filterMode = 'filters';
  expect(triggerIdentity(a)).not.toBe(triggerIdentity(b));
});

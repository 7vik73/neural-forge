import { expect, it } from 'vitest';
import { catalog, createNode } from '@forge/connectors';
import { constant } from '@forge/contracts';
import { validateWorkflow } from './index.js';

function issues(type: string, inputs: any, config: any = {}) {
  const start = createNode('trigger.manual', 'start'),
    action = createNode(type, 'email');
  action.config = { connectionId: 'account', ...config };
  action.inputs = inputs;
  return validateWorkflow(
    {
      schemaVersion: 1,
      settings: { timezone: 'UTC', maxItems: 1000 },
      nodes: [start, action],
      edges: [
        { id: 'edge', source: 'start', target: 'email', sourcePort: 'out', targetPort: 'in' },
      ],
    },
    catalog,
  );
}
it.each(['gmail.read', 'outlook.read'])(
  '%s accepts legacy IDs and bulk selections but rejects invalid counts',
  (type) => {
    expect(issues(type, { id: constant('legacy') })).toEqual([]);
    expect(
      issues(type, { ids: constant(Array.from({ length: 50 }, (_, i) => String(i))) }),
    ).toEqual([]);
    expect(issues(type, { ids: constant([]) }).length).toBeGreaterThan(0);
    expect(
      issues(type, { ids: constant(Array.from({ length: 51 }, (_, i) => String(i))) }).length,
    ).toBeGreaterThan(0);
    expect(issues(type, {}).length).toBeGreaterThan(0);
    expect(issues(type, { id: constant('one'), ids: constant(['two']) }).length).toBeGreaterThan(0);
  },
);
it('does not allow message bodies in saved display summaries', () => {
  expect(
    issues(
      'gmail.read',
      { ids: constant(['a']) },
      {
        selectedEmails: [
          { id: 'a', subject: '', from: '', receivedAt: '', preview: '', text: 'body' },
        ],
      },
    ).some((i) => i.field === 'selectedEmails'),
  ).toBe(true);
});

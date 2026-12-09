import { describe, it, expect } from 'vitest';
import { catalog, searchCandidates } from '@forge/connectors';
describe('operation discovery', () => {
  it.each(['receive mail', 'when I get email', 'when email received', 'recieve email'])(
    '%s stays in email triggers',
    (q) => {
      expect(
        searchCandidates(catalog, q, 'trigger')
          .filter((c) => c.score > 0)
          .map((c) => c.node.type)
          .sort(),
      ).toEqual(['trigger.gmail', 'trigger.outlook']);
    },
  );
  it('keeps explicit Slack actions discoverable when email is the source', () => {
    expect(
      searchCandidates(catalog, 'send email summary to Slack', 'action').every(
        (c) => c.node.app === 'slack',
      ),
    ).toBe(true);
  });
  it('does not expose retired operations', () =>
    expect(catalog.some((n) => /^(notes|sheets)\.|^trigger.note$/.test(n.type))).toBe(false));
});

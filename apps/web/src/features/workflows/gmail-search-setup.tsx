'use client';
import type { WorkflowNode } from '@forge/contracts';

const presets = [
  ['newer_than:7d', 'Emails from the last 7 days'],
  ['newer_than:30d', 'Emails from the last 30 days'],
  ['newer_than:90d', 'Emails from the last 90 days'],
  ['in:inbox', 'All emails in my inbox'],
  ['is:unread', 'Unread emails'],
  ['has:attachment', 'Emails with attachments'],
] as const;

export function GmailSearchSetup({
  node,
  onChange,
}: {
  node: WorkflowNode;
  onChange: (next: WorkflowNode) => void;
}) {
  const current = node.inputs.query?.kind === 'constant' ? String(node.inputs.query.value || '') : '';
  const isPreset = presets.some(([value]) => value === current);
  const mode = isPreset ? current : current ? 'advanced' : '';
  const setQuery = (query: string) =>
    onChange({
      ...node,
      inputs: { ...node.inputs, query: { kind: 'constant', value: query } },
    });

  return (
    <div className="simple-stack">
      <label>
        Which emails should we find?
        <select
          aria-label="Which emails should we find?"
          value={mode}
          onChange={(event) => setQuery(event.target.value === 'advanced' ? '' : event.target.value)}
        >
          <option value="">Choose a time range or filter</option>
          {presets.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <option value="advanced">Advanced Gmail search</option>
        </select>
      </label>
      {mode === 'advanced' ? (
        <label>
          Gmail search query
          <input
            aria-label="Gmail search query"
            placeholder="Example: from:school@example.com newer_than:30d"
            value={current}
            onChange={(event) => setQuery(event.target.value)}
          />
          <small>Optional: use Gmail search words such as from:, subject:, is:unread, or newer_than:30d.</small>
        </label>
      ) : (
        <p className="field-note">You can choose an option here—no Gmail search syntax is needed.</p>
      )}
    </div>
  );
}

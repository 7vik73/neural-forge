'use client';
import type { WorkflowNode } from '@forge/contracts';

const presets = [
  ['all', 'All Outlook messages'],
  ['unread', 'Unread messages'],
  ['last7', 'Messages from the last 7 days'],
  ['last30', 'Messages from the last 30 days'],
] as const;

export function OutlookSearchSetup({
  node,
  onChange,
}: {
  node: WorkflowNode;
  onChange: (next: WorkflowNode) => void;
}) {
  const preset = String(node.config.searchPreset || '');
  const query = node.inputs.query?.kind === 'constant' ? String(node.inputs.query.value || '') : '';
  const mode = preset || (query ? 'advanced' : '');
  const set = (searchPreset: string, searchQuery = '') =>
    onChange({
      ...node,
      config: { ...node.config, searchPreset },
      inputs: { ...node.inputs, query: { kind: 'constant', value: searchQuery } },
    });

  return (
    <div className="simple-stack">
      <label>
        Which Outlook messages should we find?
        <select
          aria-label="Which Outlook messages should we find?"
          value={mode}
          onChange={(event) =>
            set(event.target.value === 'advanced' ? 'advanced' : event.target.value)
          }
        >
          <option value="">Choose a time range or filter</option>
          {presets.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
          <option value="advanced">Advanced Outlook search</option>
        </select>
      </label>
      {mode === 'advanced' ? (
        <label>
          Search words
          <input
            aria-label="Search words"
            placeholder="Example: project update or sender@example.com"
            value={query}
            onChange={(event) => set('advanced', event.target.value)}
          />
          <small>Searches message subjects, senders, and content. You do not need special syntax.</small>
        </label>
      ) : (
        <p className="field-note">Choose an option here—no Outlook search syntax is needed.</p>
      )}
    </div>
  );
}

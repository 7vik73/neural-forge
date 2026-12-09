'use client';
import type { WorkflowNode } from '@forge/contracts';
import type { Connection } from '../../lib';
import { compatible } from '../../views/connections-view';
export function EmailSetup({
  node,
  connections,
  onChange,
  onConnect,
}: {
  node: WorkflowNode;
  connections: Connection[];
  onChange: (next: WorkflowNode) => void;
  onConnect: () => void;
}) {
  const selected = Array.isArray(node.config.connectionIds)
    ? node.config.connectionIds.map(String)
    : node.config.connectionId
      ? [String(node.config.connectionId)]
      : [];
  const mode = String(node.config.filterMode || 'all');
  function set(key: string, value: any) {
    onChange({ ...node, config: { ...node.config, [key]: value } });
  }
  return (
    <div className="simple-stack">
      <fieldset>
        <legend>Which Gmail inboxes should we watch?</legend>
        {connections
          .filter((c) => compatible(c, 'gmail'))
          .map((c) => (
            <label key={c.id} className="checkbox-label">
              <input
                type="checkbox"
                checked={selected.includes(c.id)}
                onChange={(e) =>
                  set(
                    'connectionIds',
                    e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id),
                  )
                }
              />
              {c.name} · {c.status}
            </label>
          ))}
        <button type="button" className="text-button" onClick={onConnect}>
          + Connect another Gmail account
        </button>
        <p className="field-note">
          Only these selected Gmail inboxes start this workflow. Connecting another Gmail account
          does not select it automatically.
        </p>
      </fieldset>
      <label>
        Which emails?
        <select
          aria-label="Which emails?"
          value={mode}
          onChange={(e) => set('filterMode', e.target.value)}
        >
          <option value="all">All new inbox emails</option>
          <option value="filters">Only emails matching filters</option>
          <option value="advanced">Advanced Gmail search</option>
        </select>
      </label>
      {mode === 'filters' && (
        <div className="simple-stack">
          <p className="field-note">All filled-in conditions must match.</p>
          {[
            ['from', 'Sender contains'],
            ['to', 'Recipient contains'],
            ['subject', 'Subject contains'],
            ['bodyContains', 'Email body contains'],
            ['label', 'Gmail label'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                value={String(node.config[key!] || '')}
                onChange={(e) => set(key!, e.target.value)}
              />
            </label>
          ))}
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={node.config.hasAttachment === true}
              onChange={(e) => set('hasAttachment', e.target.checked)}
            />
            Must have an attachment
          </label>
        </div>
      )}
      {mode === 'advanced' && (
        <label>
          Gmail search
          <input
            value={String(node.config.query || 'in:inbox')}
            onChange={(e) => set('query', e.target.value)}
          />
        </label>
      )}
      <p className="field-note">
        New emails after activation only. Existing emails can be fetched as samples without starting
        a workflow.
      </p>
    </div>
  );
}

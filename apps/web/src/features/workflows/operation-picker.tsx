'use client';
import { useEffect, useState } from 'react';
import type { NodeDefinition } from '@forge/contracts';
import { api } from '../../lib';
import { ErrorMessage, Loading, StepIcon } from '../../ui';
export function OperationPicker({
  kind,
  onChoose,
}: {
  kind: 'trigger' | 'action';
  onChoose: (node: NodeDefinition) => void;
}) {
  const [query, setQuery] = useState(''),
    [app, setApp] = useState('all'),
    [advanced, setAdvanced] = useState(false),
    [catalog, setCatalog] = useState<NodeDefinition[]>([]),
    [items, setItems] = useState<NodeDefinition[]>([]),
    [mode, setMode] = useState('browse'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    void api<NodeDefinition[]>('catalog')
      .then(setCatalog)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    let active = true;
    setBusy(true);
    const timer = setTimeout(() => {
      void api<{ items: NodeDefinition[]; mode: string }>(
        `catalog/search?kind=${kind}&app=${encodeURIComponent(app)}&q=${encodeURIComponent(query)}`,
      )
        .then((r) => {
          if (active) {
            setItems(r.items);
            setMode(r.mode);
            setError('');
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setBusy(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, query, app]);
  const categoryNames: Record<string, string> = {
    gmail: 'Gmail',
    outlook: 'Microsoft Outlook',
    drive: 'Google Drive',
    calendar: 'Google Calendar',
    slack: 'Slack',
    telegram: 'Telegram',
    discord: 'Discord',
    ai: 'AI',
    logic: 'Flow control',
    data: 'Data tools',
    files: 'Workspace files',
    core: 'Core triggers',
  };
  const allowed = (n: NodeDefinition) =>
    advanced || (!['logic', 'data', 'files'].includes(n.app || '') && n.type !== 'trigger.webhook');
  const normalized = query.toLowerCase().trim();
  const aliases: Record<string, string[]> = {
    mail: ['email', 'outlook', 'gmail'],
    email: ['mail', 'outlook', 'gmail'],
    read: ['read', 'open', 'message'],
    received: ['new', 'arrives', 'email'],
  };
  const visibleItems = normalized
    ? catalog
        .filter((n) => n.operationKind === kind && (app === 'all' || n.app === app))
        .filter((n) => {
          const haystack =
            `${n.app || ''} ${n.label} ${n.description} ${(n.searchTerms || []).join(' ')}`.toLowerCase();
          return normalized
            .split(/\s+/)
            .every(
              (token) =>
                haystack.includes(token) ||
                (aliases[token] || []).some((alias) => haystack.includes(alias)),
            );
        })
    : items;
  return (
    <div className="simple-stack">
      <h2>
        {kind === 'trigger' ? 'What should start this workflow?' : 'What should happen next?'}
      </h2>
      <label>
        Search {kind}s
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            kind === 'trigger' ? 'Try “when I receive mail”' : 'Try “summarize” or “send to Slack”'
          }
        />
      </label>
      <div className="picker-filters">
        <label>
          Filter by service or tool
          <select
            aria-label="Filter by service or tool"
            value={app}
            onChange={(e) => setApp(e.target.value)}
          >
            <option value="all">All services and tools</option>
            {[
              ...new Set(
                catalog.filter((n) => n.operationKind === kind && allowed(n)).map((n) => n.app),
              ),
            ].map((a) => (
              <option key={a} value={a}>
                {categoryNames[a || ''] || a}
              </option>
            ))}
          </select>
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={advanced}
            onChange={(e) => {
              setAdvanced(e.target.checked);
              if (!e.target.checked && ['logic', 'data', 'files'].includes(app)) setApp('all');
            }}
          />
          Show advanced tools
        </label>
      </div>
      <ErrorMessage message={error} />
      {busy ? (
        <Loading text="Finding operations…" />
      ) : (
        <div className="simple-stack">
          {visibleItems.filter(allowed).map((n) => (
            <button
              data-operation={n.type}
              className="operation-choice"
              key={n.type}
              onClick={() => onChoose(n)}
            >
              <StepIcon type={n.type} />
              <span>
                <strong>{n.label}</strong>
                <small>
                  {categoryNames[n.app || ''] || n.app} · {n.description}
                </small>
              </span>
            </button>
          ))}
          {!visibleItems.filter(allowed).length && !busy && !error && (
            <p>No matching {kind}s. Try a service or tool name or a different phrase.</p>
          )}
        </div>
      )}
      {mode === 'keyword' && query && (
        <p className="field-note">
          Meaning search is unavailable. Using names, synonyms, and typo matching.
        </p>
      )}
    </div>
  );
}

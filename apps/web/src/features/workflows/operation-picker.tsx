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
  const normalized = query.toLowerCase().trim();
  const aliases: Record<string, string[]> = {
    mail: ['email', 'outlook', 'gmail'],
    email: ['mail', 'outlook', 'gmail'],
    read: ['read', 'open', 'message'],
    received: ['new', 'arrives', 'email'],
  };
  const visibleItems = normalized
    ? catalog
        .filter((n) => (n.operationKind === kind) && (app === 'all' || n.app === app))
        .filter((n) => {
          const haystack = `${n.app || ''} ${n.label} ${n.description} ${(n.searchTerms || []).join(' ')}`.toLowerCase();
          return normalized.split(/\s+/).every((token) => haystack.includes(token) || (aliases[token] || []).some((alias) => haystack.includes(alias)));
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
          App (optional)
          <select aria-label="Filter by app" value={app} onChange={(e) => setApp(e.target.value)}>
            <option value="all">All apps</option>
            {[...new Set(catalog.filter((n) => n.operationKind === kind).map((n) => n.app))].map(
              (a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={advanced}
            onChange={(e) => setAdvanced(e.target.checked)}
          />
          Show advanced tools
        </label>
      </div>
      <ErrorMessage message={error} />
      {busy ? (
        <Loading text="Finding operations…" />
      ) : (
        <div className="simple-stack">
          {visibleItems
            .filter(
              (n) =>
                advanced ||
                (!['logic', 'data', 'files'].includes(n.app || '') && n.type !== 'trigger.webhook'),
            )
            .map((n) => (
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
                    {n.app} · {n.description}
                  </small>
                </span>
              </button>
            ))}
          {!visibleItems.length && !busy && !error && (
            <p>No matching {kind}s. Try an app name or a different phrase.</p>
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

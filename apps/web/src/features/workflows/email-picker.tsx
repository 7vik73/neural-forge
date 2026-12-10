'use client';
import { useEffect, useRef, useState } from 'react';
import type {
  EmailPage,
  EmailSummary,
  NodeDefinition,
  WorkflowDefinition,
  WorkflowNode,
} from '@forge/contracts';
import { ancestors } from '@forge/workflow';
import { api, type Connection } from '../../lib';
import { ErrorMessage } from '../../ui';
import { FieldControl } from './field-control';

export function EmailPicker({
  node,
  graph,
  catalog,
  connections,
  onChange,
  onConnect,
}: {
  node: WorkflowNode;
  graph: WorkflowDefinition;
  catalog: NodeDefinition[];
  connections: Connection[];
  onChange: (node: WorkflowNode) => void;
  onConnect: (app: string) => void;
}) {
  const provider = node.type.startsWith('gmail.') ? 'gmail' : 'outlook';
  const definition = catalog.find((d) => d.type === node.type)!;
  const mode = String(
    node.config.emailMode ||
      (node.inputs.id?.kind === 'reference' ? 'reference' : node.inputs.id ? 'manual' : 'existing'),
  );
  const connection = String(node.config.connectionId || '');
  const [search, setSearch] = useState(''),
    [page, setPage] = useState<EmailPage>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const generation = useRef(0),
    latest = useRef(node);
  latest.current = node;
  const summaries = (Array.isArray(node.config.selectedEmails)
    ? node.config.selectedEmails
    : []) as unknown as EmailSummary[];
  const ids =
    node.inputs.ids?.kind === 'constant' && Array.isArray(node.inputs.ids.value)
      ? (node.inputs.ids.value as string[])
      : [];
  const selected = ids.map(
    (id) =>
      summaries.find((email) => email.id === id) || {
        id,
        subject: 'Selected email',
        from: '',
        receivedAt: '',
        preview: '',
      },
  );
  const setSelected = (emails: EmailSummary[]) => {
    const current = latest.current;
    const { id, ...inputs } = current.inputs;
    onChange({
      ...current,
      config: {
        ...current.config,
        emailMode: 'existing',
        selectedEmails: emails as unknown as WorkflowNode['config'][string],
      },
      inputs: { ...inputs, ids: { kind: 'constant', value: emails.map((m) => m.id) } },
    });
  };
  const url = (cursor = '', all = false) =>
    `connections/${encodeURIComponent(connection)}/emails?${new URLSearchParams({ provider, search, cursor, all: String(all) })}`;
  useEffect(() => {
    const version = ++generation.current;
    setPage(undefined);
    setError('');
    setBusy(false);
    if (!connection || mode !== 'existing') return;
    setBusy(true);
    const timer = setTimeout(() => {
      void api<EmailPage>(url())
        .then((p) => {
          if (version === generation.current) setPage(p);
        })
        .catch((e) => {
          if (version === generation.current) setError(e.message);
        })
        .finally(() => {
          if (version === generation.current) setBusy(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      generation.current++;
    };
  }, [connection, provider, search, mode]);
  async function load(cursor = '', all = false) {
    const version = generation.current;
    setBusy(true);
    setError('');
    try {
      const result = await api<EmailPage>(url(cursor, all));
      if (version !== generation.current) return;
      if (all) setSelected(result.items);
      else setPage(result);
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setBusy(false);
    }
  }
  function changeMode(next: string) {
    generation.current++;
    const { id, ids: discarded, ...inputs } = node.inputs;
    onChange({ ...node, inputs, config: { ...node.config, emailMode: next, selectedEmails: [] } });
  }
  const prior = ancestors(graph, node.id);
  const sources = graph.nodes.filter(
    (n) =>
      prior.has(n.id) &&
      !(
        n.inputs.ids?.kind === 'constant' &&
        Array.isArray(n.inputs.ids.value) &&
        n.inputs.ids.value.length > 1
      ) &&
      /^(trigger\.(gmail|outlook)|(gmail|outlook)\.read)$/.test(n.type),
  );
  return (
    <section className="simple-stack" aria-label="Email selection">
      <FieldControl
        field={definition.fields.find((f) => f.key === 'connectionId')!}
        node={node}
        graph={graph}
        catalog={catalog}
        connections={connections}
        onConnect={onConnect}
        onChange={(next) => {
          generation.current++;
          setPage(undefined);
          setSearch('');
          const { id, ids, ...inputs } = next.inputs;
          onChange({ ...next, inputs, config: { ...next.config, selectedEmails: [] } });
        }}
      />
      <label>
        Email source
        <select aria-label="Email source" value={mode} onChange={(e) => changeMode(e.target.value)}>
          <option value="existing">Choose existing emails</option>
          <option value="reference">Use an email from an earlier step</option>
          <option value="manual">Advanced: enter a message ID</option>
        </select>
      </label>
      {mode === 'existing' && (
        <>
          <label>
            Search emails
            <input
              aria-label="Search emails"
              value={search}
              placeholder={
                provider === 'gmail'
                  ? 'Example: from:school@example.com or subject:invoice'
                  : 'Search sender, subject or message words'
              }
              onChange={(e) => {
                generation.current++;
                setPage(undefined);
                setSearch(e.target.value);
              }}
            />
          </label>
          <p>{ids.length} of 50 emails selected. This fixed selection is saved for later runs.</p>
          <div className="button-group">
            <button
              type="button"
              disabled={!page || busy || page.moreThanLimit}
              onClick={() => void load('', true)}
            >
              Select all matching emails
              {page?.matchCount !== null && page?.matchCount !== undefined
                ? ` (${page.matchCount})`
                : ''}
            </button>
            <button type="button" disabled={busy || !ids.length} onClick={() => setSelected([])}>
              Clear selection
            </button>
          </div>
          {page?.moreThanLimit && (
            <p>
              More than 50 emails match. Narrow your search to select all, or select up to 50 emails
              individually across pages.
            </p>
          )}
          {!connection && <p>Choose an account to browse emails.</p>}
          {busy && <p role="status">Loading emails…</p>}
          <div
            className="simple-stack"
            role="group"
            aria-label="Matching emails"
            style={{ maxHeight: 420, overflowY: 'auto' }}
          >
            {page?.items.map((email) => (
              <label
                className="checkbox-label settings-card"
                style={{ padding: 12 }}
                key={email.id}
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${email.subject || '(No subject)'}`}
                  checked={ids.includes(email.id)}
                  disabled={busy || (!ids.includes(email.id) && ids.length >= 50)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, email]
                        : selected.filter((m) => m.id !== email.id),
                    )
                  }
                />
                <span
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    minWidth: 0,
                    overflowWrap: 'anywhere',
                  }}
                >
                  <strong>{email.subject || '(No subject)'}</strong>
                  <span>
                    {email.from || 'Unknown sender'} ·{' '}
                    {email.receivedAt
                      ? new Date(email.receivedAt).toLocaleString()
                      : 'Date unavailable'}
                  </span>
                  <small>{email.preview}</small>
                </span>
              </label>
            ))}
          </div>
          {page && !page.items.length && <p>No matching emails.</p>}
          <div className="button-group">
            {page && (
              <button type="button" disabled={busy} onClick={() => void load()}>
                First page
              </button>
            )}
            {page?.cursor && (
              <button type="button" disabled={busy} onClick={() => void load(page.cursor)}>
                Next page
              </button>
            )}
          </div>
          {!!selected.length && (
            <details>
              <summary>Selected emails ({ids.length})</summary>
              {selected.map((email) => (
                <div key={email.id}>
                  {email.subject || '(No subject)'} — {email.from}{' '}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelected(selected.filter((m) => m.id !== email.id))}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </details>
          )}
        </>
      )}
      {mode === 'reference' && (
        <label>
          Which email?
          <select
            aria-label="Email from earlier step"
            value={
              node.inputs.id?.kind === 'reference'
                ? `${node.inputs.id.nodeId}|${node.inputs.id.path}`
                : ''
            }
            onChange={(e) => {
              const [nodeId, path] = e.target.value.split('|');
              onChange({
                ...node,
                inputs: {
                  ...node.inputs,
                  id: { kind: 'reference', nodeId: nodeId!, path: path!, format: 'none' },
                },
              });
            }}
          >
            <option value="">Choose an email source</option>
            {sources.map((s) => (
              <option key={s.id} value={`${s.id}|id`}>
                {s.label} — {s.type.startsWith('trigger.') ? 'Incoming email' : 'Single email'}
              </option>
            ))}
            <option value="$input|item.id">Current email in a For each item step</option>
          </select>
          <small>
            A Read action with multiple emails returns a list. Use For each item to process its
            emails individually.
          </small>
        </label>
      )}
      {mode === 'manual' && (
        <details open>
          <summary>Advanced message ID</summary>
          <FieldControl
            field={definition.fields.find((f) => f.key === 'id')!}
            node={node}
            graph={graph}
            catalog={catalog}
            connections={connections}
            onConnect={onConnect}
            onChange={onChange}
          />
        </details>
      )}
      {node.type === 'gmail.label' && (
        <FieldControl
          field={definition.fields.find((f) => f.key === 'labels')!}
          node={node}
          graph={graph}
          catalog={catalog}
          connections={connections}
          onConnect={onConnect}
          onChange={onChange}
        />
      )}
      <ErrorMessage message={error} />
    </section>
  );
}

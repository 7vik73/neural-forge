'use client';
import { useEffect, useState } from 'react';
import type { Field, NodeDefinition, WorkflowDefinition, WorkflowNode } from '@forge/contracts';
import { ancestors } from '@forge/workflow';
import { api, type Connection } from '../../lib';
import { ErrorMessage } from '../../ui';
import { ListSetup } from './list-setup';
import { compatible } from '../../views/connections-view';
const outputNames: Record<string, string> = {
  text: 'Text / email body',
  subject: 'Email subject',
  from: 'Sender',
  to: 'Recipient',
  account: 'Receiving email address',
  connectionId: 'Source connection',
  id: 'ID',
  items: 'List of items / retrieved emails',
  data: 'Data',
  label: 'Category',
};
export function FieldControl({
  field,
  node,
  graph,
  catalog,
  connections,
  onChange,
  onConnect,
}: {
  field: Field;
  node: WorkflowNode;
  graph: WorkflowDefinition;
  catalog: NodeDefinition[];
  connections: Connection[];
  onChange: (next: WorkflowNode) => void;
  onConnect: (app: string) => void;
}) {
  const binding = node.inputs[field.key],
    meta = catalog.find((n) => n.type === node.type)!;
  const value =
    field.target === 'config'
      ? node.config[field.key]
      : binding?.kind === 'constant'
        ? binding.value
        : '';
  const prior = ancestors(graph, node.id);
  const choices = graph.nodes
    .filter((n) => prior.has(n.id))
    .flatMap((n) =>
      (catalog.find((d) => d.type === n.type)?.outputs || [])
        .filter(
          (path) =>
            !(
              n.inputs.ids?.kind === 'constant' &&
              Array.isArray(n.inputs.ids.value) &&
              n.inputs.ids.value.length > 1 &&
              ['gmail.read', 'outlook.read'].includes(n.type)
            ) || ['items', 'outcomes'].includes(path),
        )
        .map((path) => ({
          value: `${n.id}|${path}`,
          label: `${n.label} → ${n.type.startsWith('ai.') && path === 'text' ? 'AI result' : outputNames[path] || path}`,
        })),
    );
  const [resources, setResources] = useState<{ id: string; name: string }[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const resourceKind = field.resourceKind || (field.key === 'chatId' ? 'chats' : '');
  const parent = field.resourceParent ? node.config[field.resourceParent] : undefined;
  useEffect(() => {
    let active = true;
    setResources([]);
    setError('');
    if (!resourceKind || !node.config.connectionId) return;
    setBusy(true);
    void api<{ id: string; name: string }[]>(
      `connections/${node.config.connectionId}/resources?kind=${encodeURIComponent(resourceKind)}${parent ? `&value=${encodeURIComponent(String(parent))}` : ''}`,
    )
      .then((r) => {
        if (active) setResources(r.map((x) => ({ id: String(x.id), name: x.name })));
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [node.config.connectionId, resourceKind, parent]);
  function set(next: any) {
    onChange(
      field.target === 'config'
        ? { ...node, config: { ...node.config, [field.key]: next } }
        : { ...node, inputs: { ...node.inputs, [field.key]: { kind: 'constant', value: next } } },
    );
  }
  if (node.type === 'logic.foreach' && field.key === 'body' && value && typeof value === 'object')
    return (
      <ListSetup
        body={value as unknown as WorkflowDefinition}
        catalog={catalog}
        connections={connections}
        onConnect={onConnect}
        onChange={set}
      />
    );
  const input =
    field.kind === 'boolean' ? (
      <input
        aria-label={field.label}
        type="checkbox"
        checked={value === true}
        onChange={(e) => set(e.target.checked)}
      />
    ) : field.kind === 'select' ? (
      <select
        aria-label={field.label}
        value={String(
          value ??
            (node.type === 'trigger.outlook' && field.key === 'initialHistory'
              ? 'new'
              : field.default) ??
            '',
        )}
        onChange={(e) => set(e.target.value)}
      >
        {field.options?.map((o) => (
          <option key={o} value={o}>
            {node.type === 'trigger.outlook' && field.key === 'initialHistory'
              ? o === 'last7'
                ? 'Last 7 days, then new emails'
                : 'New emails only'
              : o}
          </option>
        ))}
      </select>
    ) : field.kind === 'connection' ? (
      <select
        aria-label={field.label}
        value={String(value || '')}
        onChange={(e) =>
          e.target.value === '__connect'
            ? onConnect(meta.app || node.type.split('.')[0]!)
            : set(e.target.value)
        }
      >
        <option value="">Choose a {meta.app} connection</option>
        {connections
          .filter((c) => compatible(c, meta.app || ''))
          .map((c) => (
            <option key={c.id} value={c.id}>
              {meta.app} · {c.name} · {c.status}
            </option>
          ))}
        <option value="__connect">+ Connect another {meta.app} connection</option>
      </select>
    ) : field.kind === 'resource' || field.key === 'chatId' ? (
      <select
        aria-label={field.label}
        value={String(value || '')}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">
          {busy ? 'Loading choices…' : `Choose ${field.label.toLowerCase()}`}
        </option>
        {value && !resources.some((r) => r.id === String(value)) && (
          <option value={String(value)}>{String(value)}</option>
        )}
        {resources.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    ) : field.kind === 'textarea' ? (
      <textarea
        aria-label={field.label}
        rows={4}
        value={String(value || '')}
        onChange={(e) => set(e.target.value)}
      />
    ) : field.kind === 'json' ? (
      <JsonInput value={value} onChange={set} />
    ) : (
      <input
        aria-label={field.label}
        type={field.kind === 'number' ? 'number' : 'text'}
        value={String(value ?? '')}
        onChange={(e) => set(field.kind === 'number' ? Number(e.target.value) : e.target.value)}
      />
    );
  return (
    <div className="simple-stack compact">
      <label>
        {field.label}
        {field.required ? ' *' : ''}
        {field.target === 'inputs' && (
          <select
            aria-label={`${field.label} source`}
            value={binding?.kind === 'reference' ? `${binding.nodeId}|${binding.path}` : 'constant'}
            onChange={(e) => {
              if (e.target.value === 'constant') set('');
              else {
                const [nodeId, path] = e.target.value.split('|');
                onChange({
                  ...node,
                  inputs: {
                    ...node.inputs,
                    [field.key]: {
                      kind: 'reference',
                      nodeId: nodeId!,
                      path: path!,
                      format: 'none',
                    },
                  },
                });
              }
            }}
          >
            <option value="constant">Type a value</option>
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
            <option value="$input|text">Text entered when running</option>
            <option value="$input|item">Current list item</option>
            <option value="$input|item.text">Current email body in a list</option>
            <option value="$input|index">Current item number</option>
            <option value="$input|body">Webhook body</option>
          </select>
        )}
        {binding?.kind === 'reference' && field.target === 'inputs' ? (
          <small>Uses this output automatically for each run.</small>
        ) : (
          input
        )}
      </label>
      {binding?.kind === 'reference' && (
        <details>
          <summary>Advanced data mapping</summary>
          <label>
            Output field path
            <input
              value={binding.path}
              onChange={(e) =>
                onChange({
                  ...node,
                  inputs: { ...node.inputs, [field.key]: { ...binding, path: e.target.value } },
                })
              }
            />
          </label>
          <label>
            Transform value
            <select
              value={binding.format}
              onChange={(e) =>
                onChange({
                  ...node,
                  inputs: {
                    ...node.inputs,
                    [field.key]: { ...binding, format: e.target.value as typeof binding.format },
                  },
                })
              }
            >
              {['none', 'text', 'upper', 'lower', 'json', 'date'].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
        </details>
      )}
      {field.help && <small>{field.help}</small>}
      <ErrorMessage message={error} />
    </div>
  );
}
function JsonInput({ value, onChange }: { value: unknown; onChange: (v: any) => void }) {
  const [text, setText] = useState(JSON.stringify(value || {}, null, 2)),
    [error, setError] = useState('');
  return (
    <>
      <textarea
        rows={5}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setError('');
          } catch {
            setError('Enter valid JSON before continuing.');
          }
        }}
      />
      <ErrorMessage message={error} />
    </>
  );
}

'use client';
import { useState } from 'react';
import type { NodeDefinition, WorkflowDefinition, WorkflowNode } from '@forge/contracts';
import type { Connection } from '../../lib';
import { EmailPicker } from './email-picker';
import { FieldControl } from './field-control';
export function ListSetup({
  body,
  catalog,
  connections,
  onChange,
  onConnect,
}: {
  body: WorkflowDefinition;
  catalog: NodeDefinition[];
  connections: Connection[];
  onChange: (next: WorkflowDefinition) => void;
  onConnect: (app: string) => void;
}) {
  const [selected, setSelected] = useState(
    body.nodes.find((n) => !n.type.startsWith('trigger.'))?.id || '',
  );
  const node = body.nodes.find((n) => n.id === selected),
    definition = catalog.find((n) => n.type === node?.type);
  function update(next: WorkflowNode) {
    onChange({ ...body, nodes: body.nodes.map((n) => (n.id === next.id ? next : n)) });
  }
  return (
    <div className="simple-stack">
      <p>These actions run once per item. Choose “Current list item” as an input.</p>
      <div className="button-group">
        {body.nodes
          .filter((n) => !n.type.startsWith('trigger.'))
          .map((n) => (
            <button className="button secondary" key={n.id} onClick={() => setSelected(n.id)}>
              {n.label}
            </button>
          ))}
      </div>
      {node && ['gmail.read', 'outlook.read', 'gmail.label'].includes(node.type) && (
        <EmailPicker
          node={node}
          graph={body}
          catalog={catalog}
          connections={connections}
          onChange={update}
          onConnect={onConnect}
        />
      )}
      {node &&
        definition &&
        !['gmail.read', 'outlook.read', 'gmail.label'].includes(node.type) &&
        definition.fields
          .filter((f) => !f.advanced && f.key !== 'body')
          .map((field) => (
            <FieldControl
              key={node.id + field.key}
              field={field}
              node={node}
              graph={body}
              catalog={catalog}
              connections={connections}
              onChange={update}
              onConnect={onConnect}
            />
          ))}
      <label>
        Add an action for each item
        <select
          aria-label="Add an action for each item"
          value=""
          onChange={(e) => {
            const meta = catalog.find((n) => n.type === e.target.value);
            if (!meta) return;
            const previous = body.nodes.at(-1);
            const next: WorkflowNode = {
              id: 'item_' + crypto.randomUUID().slice(0, 8),
              type: meta.type,
              version: 1,
              label: meta.label,
              config: Object.fromEntries(
                meta.fields
                  .filter((f) => f.target === 'config' && f.default !== undefined)
                  .map((f) => [f.key, structuredClone(f.default!)]),
              ),
              inputs: {},
            };
            if (['gmail.read', 'outlook.read', 'gmail.label'].includes(next.type)) {
              next.config.emailMode = 'reference';
              next.inputs.id = {
                kind: 'reference',
                nodeId: '$input',
                path: 'item.id',
                format: 'none',
              };
            }
            onChange({
              ...body,
              nodes: [...body.nodes, next],
              edges: previous
                ? [
                    ...body.edges,
                    {
                      id: crypto.randomUUID(),
                      source: previous.id,
                      target: next.id,
                      sourcePort: 'out',
                      targetPort: 'in',
                    },
                  ]
                : body.edges,
            });
            setSelected(next.id);
          }}
        >
          <option value="">Choose an action</option>
          {catalog
            .filter(
              (n) =>
                n.operationKind === 'action' &&
                !['logic.foreach', 'logic.condition', 'logic.split', 'logic.join'].includes(n.type),
            )
            .map((n) => (
              <option key={n.type} value={n.type}>
                {n.app} · {n.label}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

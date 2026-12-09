'use client';
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  type NodeProps,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { WorkflowDefinition } from '@forge/contracts';
import { StepIcon } from '../../ui';
type CanvasNode = Node<{ label: string; type: string }, 'step'>;
function Step({ data }: NodeProps<CanvasNode>) {
  return (
    <div className="flow-step">
      <Handle id="in" type="target" position={Position.Left} />
      <StepIcon type={data.type} />
      <span>{data.label}</span>
      {data.type === 'logic.condition' ? (
        <>
          <Handle type="source" id="true" position={Position.Right} style={{ top: '30%' }} />
          <Handle type="source" id="false" position={Position.Right} style={{ top: '75%' }} />
        </>
      ) : (
        <Handle type="source" id="out" position={Position.Right} />
      )}
    </div>
  );
}
const nodeTypes = { step: Step };
export function WorkflowCanvas({
  graph,
  onChange,
  onSelect,
  readOnly,
}: {
  graph: WorkflowDefinition;
  onChange: (g: WorkflowDefinition) => void;
  onSelect: (id: string) => void;
  readOnly: boolean;
}) {
  return (
    <div style={{ height: 420 }}>
      <ReactFlow
        nodeTypes={nodeTypes}
        nodes={graph.nodes.map((n, i) => ({
          id: n.id,
          type: 'step',
          position: n.position || { x: i * 270, y: 80 },
          data: { label: n.label, type: n.type },
        }))}
        edges={graph.edges.map((e) => ({
          ...e,
          sourceHandle: e.sourcePort,
          targetHandle: e.targetPort,
        }))}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        edgesReconnectable={!readOnly}
        onNodeClick={(_, n) => onSelect(n.id)}
        onNodeDragStop={(_, n) =>
          onChange({
            ...graph,
            nodes: graph.nodes.map((x) => (x.id === n.id ? { ...x, position: n.position } : x)),
          })
        }
        onConnect={(c) => {
          if (!readOnly && c.source && c.target)
            onChange({
              ...graph,
              edges: [
                ...graph.edges,
                {
                  id: crypto.randomUUID(),
                  source: c.source,
                  target: c.target,
                  sourcePort: (c.sourceHandle || 'out') as 'out' | 'true' | 'false',
                  targetPort: 'in',
                },
              ],
            });
        }}
        onEdgesDelete={(edges) => {
          if (!readOnly)
            onChange({
              ...graph,
              edges: graph.edges.filter((e) => !edges.some((x) => x.id === e.id)),
            });
        }}
        fitView
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
}

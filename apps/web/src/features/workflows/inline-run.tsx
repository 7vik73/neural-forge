'use client';
import { useEffect, useState } from 'react';
import { api, post, type Run } from '../../lib';
import { ErrorMessage, Status } from '../../ui';
export function DataValues({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object') return <p>{String(value ?? 'No data yet.')}</p>;
  return (
    <dl className="data-values">
      {Object.entries(value)
        .filter(([key]) => key !== 'connectionId' || !('account' in value))
        .map(([k, v]) => (
          <div key={k}>
            <dt>
              {(
                {
                  text: 'Text',
                  subject: 'Subject',
                  from: 'Sender',
                  to: 'Recipient',
                  account: 'Receiving email address',
                  connectionId: 'Source connection',
                  id: 'ID',
                  model: 'AI model',
                  durationMs: 'Duration (ms)',
                  simulated: 'Simulated',
                  notice: 'Notice',
                } as Record<string, string>
              )[k] || k.replace(/([A-Z])/g, ' $1')}
            </dt>
            <dd>{typeof v === 'string' ? v : JSON.stringify(v, null, 2)}</dd>
          </div>
        ))}
    </dl>
  );
}
export function InlineRun({ id, onStep }: { id: string; onStep: (nodeId: string) => void }) {
  const [run, setRun] = useState<Run>(),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const next = await api<Run>(`runs/${id}`);
        if (active) setRun(next);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    }
    void load();
    const timer = setInterval(() => void load(), 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id]);
  return (
    <section className="simple-stack inline-run" aria-label="Run results">
      <h2>Run results</h2>
      <ErrorMessage message={error} />
      {run ? (
        <>
          <div className="button-group">
            <Status status={run.status} />
            <span>{run.preview ? 'Test · writes simulated' : 'Live run · real actions'}</span>
            {['queued', 'running', 'waiting'].includes(run.status) && (
              <button
                className="text-button danger"
                onClick={() => void post(`runs/${id}/cancel`).catch((e) => setError(e.message))}
              >
                Cancel run
              </button>
            )}
          </div>
          <ErrorMessage message={run.error || ''} />
          {run.nodes?.map((n) => (
            <details key={n.id} open={n.status === 'failed' || n.status === 'unknown'}>
              <summary>
                {run.scopes
                  ?.find((scope) => scope.key === n.scope)
                  ?.definition.nodes.find((node) => node.id === n.nodeId)?.label ||
                  'Step result'}{' '}
                · {n.status === 'unknown' ? 'Delivery uncertain' : n.status}
              </summary>
              <div className="simple-stack">
                <ErrorMessage message={n.error || ''} />
                <button className="text-button" onClick={() => onStep(n.nodeId)}>
                  Open step setup
                </button>
                <h3>Input</h3>
                <DataValues value={n.input} />
                <h3>Output</h3>
                <DataValues value={n.output} />
              </div>
            </details>
          ))}
        </>
      ) : (
        <p>Waiting for execution…</p>
      )}
    </section>
  );
}

export function StepRunData({ runId, nodeId }: { runId: string; nodeId: string }) {
  const [run, setRun] = useState<Run>(),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = () =>
      void api<Run>(`runs/${runId}`)
        .then((r) => {
          if (active) setRun(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    load();
    const timer = setInterval(load, 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [runId]);
  const node = run?.nodes?.find((n) => n.nodeId === nodeId);
  return (
    <div className="simple-stack">
      <ErrorMessage message={error} />
      {node ? (
        <>
          <Status status={node.status} />
          <h3>Input</h3>
          <DataValues value={node.input} />
          <h3>Output</h3>
          <DataValues value={node.output} />
          <ErrorMessage message={node.error || ''} />
        </>
      ) : (
        <p>No result for this step yet.</p>
      )}
    </div>
  );
}

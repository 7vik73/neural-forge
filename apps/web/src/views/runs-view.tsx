'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, apiUrl, post, pretty, shortDate, type Run } from '../lib';
import { Empty, ErrorMessage, Icon, Modal, Status, StepIcon } from '../ui';
export function RunsView() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Run>();
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState('');
  const [inspected, setInspected] = useState(false);
  const load = useCallback(
    () =>
      api<Run[]>('runs')
        .then(setRuns)
        .catch((e) => setError(e.message)),
    [],
  );
  const detail = useCallback(
    (id: string) =>
      api<Run>(`runs/${id}`)
        .then(setSelected)
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    if (!selected?.id) return;
    const id = selected.id;
    const stream = new EventSource(apiUrl(`runs/${id}/events`));
    stream.onmessage = () => {
      void detail(id);
      void load();
    };
    stream.onerror = () => {};
    return () => stream.close();
  }, [selected?.id, detail, load]);
  async function action(path: string, body?: unknown) {
    if (!selected) return;
    try {
      await post(`runs/${selected.id}/${path}`, body);
      await detail(selected.id);
      await load();
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Every step, in the open.</h1>
          <p>See what ran, what happened, and what needs a little attention.</p>
        </div>
        <span className="live-label">
          <span className="health-dot online" />
          Updates automatically
        </span>
      </div>
      <div className="category-tabs">
        {['all', 'succeeded', 'running', 'waiting', 'failed', 'unknown'].map((s) => (
          <button key={s} className={filter === s ? 'active' : ''} onClick={() => setFilter(s)}>
            {s === 'all'
              ? 'All runs'
              : s === 'unknown'
                ? 'Outcome unknown'
                : s[0]!.toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>
      <ErrorMessage message={error} />
      {runs.length ? (
        <div className="run-table">
          <div className="run-table-heading">
            <span>WORKFLOW</span>
            <span>STATUS</span>
            <span>STARTED</span>
            <span>MODE</span>
            <span />
          </div>
          {runs
            .filter((r) => filter === 'all' || r.status === filter)
            .map((run) => (
              <button
                key={run.id}
                className="run-row"
                onClick={() => {
                  setInspected(false);
                  void detail(run.id);
                }}
              >
                <span>
                  <Icon name="Workflow" size={19} />
                  <strong>{run.workflow.name}</strong>
                </span>
                <Status status={run.status} />
                <span>{shortDate(run.createdAt)}</span>
                <span className={`mode-label ${run.preview ? 'preview' : ''}`}>
                  {run.preview ? 'Preview' : 'Live run'}
                </span>
                <Icon name="ChevronRight" size={16} />
              </button>
            ))}
        </div>
      ) : (
        <Empty
          icon="Activity"
          title="Your first run will appear here"
          text="Open a workflow and choose Preview to see each step in action."
        />
      )}
      {selected && (
        <Modal
          title={selected.workflow.name}
          subtitle={`${selected.preview ? 'Preview' : 'Live run'} · ${shortDate(selected.createdAt)}`}
          onClose={() => setSelected(undefined)}
          wide
        >
          <div className="run-detail">
            <div className="run-detail-summary">
              <Status status={selected.status} />
              <span>
                {selected.nodes?.filter((n) => n.status === 'succeeded').length ?? 0} steps
                completed
              </span>
              {!['succeeded', 'failed', 'unknown', 'cancelled'].includes(selected.status) && (
                <button className="button secondary compact" onClick={() => void action('cancel')}>
                  <Icon name="Square" size={13} />
                  Cancel run
                </button>
              )}
            </div>
            <ErrorMessage message={selected.error || error} />
            {selected.restoredAt && (
              <p className="help-text">
                Restored runs are history only. Start a new run from the workflow to use this
                workspace’s resources.
              </p>
            )}
            {selected.nodes?.map((task) => {
              const node = selected.scopes
                ?.find((s) => s.key === task.scope)
                ?.definition.nodes.find((n) => n.id === task.nodeId);
              return (
                <section className="run-step" key={task.id}>
                  <div className="run-step-header">
                    <StepIcon type={node?.type ?? 'data'} small />
                    <strong>{node?.label ?? task.nodeId}</strong>
                    {task.scope !== 'root' && <small>List item</small>}
                    <Status status={task.status} />
                  </div>
                  {task.error && <ErrorMessage message={task.error} />}
                  {task.output && <Result output={task.output} />}
                  {task.status === 'waiting' && task.reason === 'approval' && (
                    <div className="approval-card">
                      <strong>{String(node?.config.message ?? 'Review before continuing')}</strong>
                      {task.input && <Result output={task.input} />}
                      <div className="button-group">
                        <button
                          className="button primary compact"
                          onClick={() =>
                            void action('approval', { taskId: task.id, approve: true })
                          }
                        >
                          <Icon name="Check" size={15} />
                          Approve
                        </button>
                        <button
                          className="button secondary compact"
                          onClick={() =>
                            void action('approval', { taskId: task.id, approve: false })
                          }
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}
                  {!selected.restoredAt && ['failed', 'unknown'].includes(task.status) && (
                    <div className="retry-actions">
                      {task.status === 'unknown' && (
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={inspected}
                            onChange={(e) => setInspected(e.target.checked)}
                          />
                          I inspected the destination and want to retry this operation.
                        </label>
                      )}
                      <button
                        className="button secondary compact"
                        disabled={task.status === 'unknown' && !inspected}
                        onClick={() =>
                          void action('retry', { taskId: task.id, inspectedDestination: inspected })
                        }
                      >
                        <Icon name="RotateCcw" size={14} />
                        Retry this step
                      </button>
                    </div>
                  )}
                  <details className="technical-details">
                    <summary>Input and attempts ({task.attempt})</summary>
                    <pre>{pretty(task.input)}</pre>
                    {task.attempts?.map((a) => (
                      <p key={a.number}>
                        Attempt {a.number}: {a.status} {a.error}
                      </p>
                    ))}
                  </details>
                </section>
              );
            })}
          </div>
        </Modal>
      )}
    </>
  );
}

function Result({ output }: { output: Record<string, unknown> }) {
  const text =
    typeof output.text === 'string'
      ? output.text
      : typeof output.label === 'string'
        ? output.label
        : undefined;
  return (
    <div className="step-result">
      {output.simulated === true && (
        <span className="pill neutral">Simulated — no changes made</span>
      )}
      {text ? (
        <p className="result-text">{text}</p>
      ) : (
        <div className="result-fields">
          {Object.entries(output)
            .filter(([key]) => !['simulated', 'notice'].includes(key))
            .map(([key, value]) => (
              <div key={key}>
                <span>{key}</span>
                <p>{typeof value === 'object' ? pretty(value) : String(value)}</p>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

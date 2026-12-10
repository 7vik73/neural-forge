'use client';
import type {
  JsonObject,
  NodeDefinition,
  ValidationIssue,
  WorkflowDefinition,
  WorkflowNode,
  WorkspaceSettings,
} from '@forge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, download, post, registerPendingSave, type Connection, type Workflow } from './lib';
import { ErrorMessage, Icon, Loading, Modal, StepIcon } from './ui';
import { AIControls } from './ai-controls';
import { TimezoneField } from './components/timezone-field';
import { ConnectDialog, compatible } from './views/connections-view';
import { OperationPicker } from './features/workflows/operation-picker';
import { ScheduleSetup } from './features/workflows/schedule-setup';
import { EmailSetup } from './features/workflows/email-setup';
import { GmailSearchSetup } from './features/workflows/gmail-search-setup';
import { EmailPicker } from './features/workflows/email-picker';
import { OutlookSearchSetup } from './features/workflows/outlook-search-setup';
import { FieldControl } from './features/workflows/field-control';
import { DataValues, InlineRun, StepRunData } from './features/workflows/inline-run';

function scheduledTime(value: string, timezone: string) {
  try {
    return new Date(value).toLocaleString(undefined, { timeZone: timezone });
  } catch {
    return 'Choose a valid timezone';
  }
}

export function Builder({
  id,
  onBack,
  onRun,
  readOnly = false,
}: {
  id: string;
  onBack: () => void;
  onRun: () => void;
  readOnly?: boolean;
}) {
  const [workflow, setWorkflow] = useState<Workflow>(),
    [catalog, setCatalog] = useState<NodeDefinition[]>([]),
    [connections, setConnections] = useState<Connection[]>([]),
    [defaults, setDefaults] = useState<WorkspaceSettings>();
  const [replacingTrigger, setReplacingTrigger] = useState(false);
  const [selected, setSelected] = useState(''),
    [picker, setPicker] = useState(false),
    [tab, setTab] = useState<'setup' | 'data'>('setup'),
    [issues, setIssues] = useState<ValidationIssue[]>([]),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [saveStatus, setSaveStatus] = useState('Saved'),
    [connectApp, setConnectApp] = useState(''),
    [confirm, setConfirm] = useState<'run' | 'enable'>(),
    [input, setInput] = useState<JsonObject>({ text: '' }),
    [samples, setSamples] = useState<JsonObject[]>([]),
    [runId, setRunId] = useState('');
  const current = useRef(workflow);
  current.current = workflow;
  const saved = useRef(''),
    revision = useRef(0),
    pending = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([
      api<Workflow>(`workflows/${id}`),
      api<NodeDefinition[]>('catalog'),
      api<Connection[]>('connections'),
      api<WorkspaceSettings>('settings'),
    ])
      .then(([w, c, cs, s]) => {
        if (!active) return;
        setWorkflow(w);
        setCatalog(c);
        setConnections(cs);
        setDefaults(s);
        setSelected(w.draft.nodes[0]?.id || '');
        setPicker(!w.draft.nodes.length);
        saved.current = JSON.stringify({ name: w.name, definition: w.draft });
        revision.current = w.revision;
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    let active = true;
    const timer = setInterval(() => {
      void api<Workflow>(`workflows/${id}`)
        .then((r) => {
          if (active)
            setWorkflow((w) =>
              w
                ? {
                    ...w,
                    enabled: r.enabled,
                    triggerStatus: r.triggerStatus,
                    sourceStatus: r.sourceStatus,
                    nextRun: r.nextRun,
                    pendingEvents: r.pendingEvents,
                  }
                : w,
            );
        })
        .catch(() => {});
    }, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id]);
  const save = useCallback(async () => {
    if (pending.current) await pending.current;
    const w = current.current;
    if (!w || readOnly) return;
    const snapshot = JSON.stringify({ name: w.name, definition: w.draft });
    if (snapshot === saved.current) return;
    setSaveStatus('Saving…');
    const work = api<{ revision: number }>(`workflows/${id}`, {
      method: 'PATCH',
      body: { name: w.name, definition: w.draft, revision: revision.current },
    })
      .then((r) => {
        revision.current = r.revision;
        saved.current = snapshot;
        setSaveStatus('Saved');
      })
      .catch((e) => {
        setSaveStatus('Save failed');
        setError(e.message);
        throw e;
      });
    pending.current = work;
    try {
      await work;
    } finally {
      pending.current = null;
    }
  }, [id, readOnly]);
  useEffect(() => registerPendingSave(save), [save]);
  useEffect(() => {
    if (!workflow || readOnly) return;
    setSaveStatus(
      JSON.stringify({ name: workflow.name, definition: workflow.draft }) === saved.current
        ? 'Saved'
        : 'Unsaved changes',
    );
    const timer = setTimeout(() => void save().catch(() => {}), 700);
    return () => clearTimeout(timer);
  }, [workflow, save, readOnly]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const w = current.current;
      if (w && JSON.stringify({ name: w.name, definition: w.draft }) !== saved.current)
        e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  if (!workflow || !defaults)
    return error ? <ErrorMessage message={error} /> : <Loading text="Opening workflow…" />;
  const graph = workflow.draft,
    node = graph.nodes.find((n) => n.id === selected),
    definition = catalog.find((n) => n.type === node?.type),
    optionalFields =
      definition?.fields.filter(
        (f) =>
          f.advanced &&
          ![
            'connectionId',
            'connectionIds',
            'model',
            'timezone',
            'filterMode',
            'from',
            'to',
            'subject',
            'bodyContains',
            'label',
            'query',
            'hasAttachment',
            'runAt',
            ...(['gmail.read', 'outlook.read', 'gmail.label'].includes(node?.type || '')
              ? ['id', 'ids', 'selectedEmails', 'emailMode']
              : []),
          ].includes(f.key),
      ) ?? [],
    trigger = graph.nodes.find((n) => n.type.startsWith('trigger.'));
  const branching = graph.nodes.some((n) =>
    ['logic.condition', 'logic.split', 'logic.join'].includes(n.type),
  );
  function change(next: WorkflowDefinition) {
    if (readOnly) return;
    next = {
      ...next,
      nodes: next.nodes.map((n) =>
        n.type === 'trigger.schedule'
          ? { ...n, config: { ...n.config, timezone: next.settings.timezone } }
          : n,
      ),
    };
    setWorkflow((w) => (w ? { ...w, draft: next } : w));
    setIssues([]);
    setNotice('');
    setSamples([]);
  }
  function update(next: WorkflowNode) {
    change({ ...graph, nodes: graph.nodes.map((n) => (n.id === next.id ? next : n)) });
  }
  function add(meta: NodeDefinition) {
    const next: WorkflowNode = {
      id: 'step_' + crypto.randomUUID().slice(0, 8),
      type: meta.type,
      version: 1,
      label: meta.label,
      inputs: {},
      config: Object.fromEntries(
        meta.fields
          .filter((f) => f.target === 'config' && f.default !== undefined)
          .map((f) => [f.key, structuredClone(f.default!)]),
      ),
    };
    if (meta.type === 'trigger.schedule')
      next.config = { cron: '0 9 * * *', timezone: graph.settings.timezone };
    const cs = connections.filter((c) => compatible(c, meta.app || ''));
    const defaultId =
      defaults?.defaultConnections?.[meta.app || ''] || (cs.length === 1 ? cs[0]?.id : '');
    if (meta.type === 'trigger.gmail')
      next.config = { connectionIds: defaultId ? [defaultId] : [], filterMode: 'all' };
    else if (meta.connectionKind && defaultId) next.config.connectionId = defaultId;
    if (replacingTrigger && graph.nodes[0]) {
      next.id = graph.nodes[0].id;
      change({ ...graph, nodes: [next, ...graph.nodes.slice(1)] });
      setReplacingTrigger(false);
      setSelected(next.id);
      setPicker(false);
      setTab('setup');
      return;
    }
    const previous = graph.nodes.at(-1);
    for (const field of meta.fields.filter((f) => f.target === 'inputs')) {
      const preferred =
        graph.nodes
          .slice()
          .reverse()
          .find((n) => n.type.startsWith('ai.')) || previous;
      if (
        preferred &&
        ['text', 'subject', 'id'].includes(field.key) &&
        catalog.find((n) => n.type === preferred.type)?.outputs.includes(field.key)
      )
        next.inputs[field.key] = {
          kind: 'reference',
          nodeId: preferred.id,
          path: field.key,
          format: 'none',
        };
    }
    change({
      ...graph,
      nodes: [...graph.nodes, next],
      edges: previous
        ? [
            ...graph.edges,
            {
              id: crypto.randomUUID(),
              source: previous.id,
              target: next.id,
              sourcePort: previous.type === 'logic.condition' ? 'true' : 'out',
              targetPort: 'in',
            },
          ]
        : graph.edges,
    });
    setSelected(next.id);
    setPicker(false);
    setTab('setup');
  }
  function remove() {
    if (!node || node.type.startsWith('trigger.')) return;
    if (
      graph.nodes.some((n) =>
        Object.values(n.inputs).some((b) => b.kind === 'reference' && b.nodeId === node.id),
      )
    ) {
      setError('Another step uses this output. Change that step’s input before removing it.');
      return;
    }
    const incoming = graph.edges.filter((e) => e.target === node.id),
      outgoing = graph.edges.filter((e) => e.source === node.id);
    if (incoming.length > 1 || outgoing.length > 1) {
      setError(
        'This branching step cannot be removed from the simple editor because another step depends on its branches.',
      );
      return;
    }
    change({
      ...graph,
      nodes: graph.nodes.filter((n) => n.id !== node.id),
      edges: [
        ...graph.edges.filter((e) => e.source !== node.id && e.target !== node.id),
        ...incoming.flatMap((a) =>
          outgoing.map((b) => ({ ...a, id: crypto.randomUUID(), target: b.target })),
        ),
      ],
    });
    setSelected('');
  }
  function moveStep(delta: number) {
    if (!node || branching) return;
    const from = graph.nodes.findIndex((n) => n.id === node.id),
      to = from + delta;
    if (from < 1 || to < 1 || to >= graph.nodes.length) return;
    const nodes = [...graph.nodes];
    [nodes[from], nodes[to]] = [nodes[to]!, nodes[from]!];
    if (
      nodes.some((n, i) =>
        Object.values(n.inputs).some(
          (b) =>
            b.kind === 'reference' &&
            b.nodeId !== '$input' &&
            nodes.findIndex((x) => x.id === b.nodeId) >= i,
        ),
      )
    ) {
      setError(
        'This move would place an action before the output it uses. Change its input first.',
      );
      return;
    }
    change({
      ...graph,
      nodes,
      edges: nodes.slice(1).map((n, i) => ({
        id: crypto.randomUUID(),
        source: nodes[i]!.id,
        target: n.id,
        sourcePort: 'out',
        targetPort: 'in',
      })),
    });
  }
  async function check() {
    setError('');
    await save();
    const result = await post<{ issues: ValidationIssue[] }>(`workflows/${id}/validate`, {
      definition: current.current!.draft,
    });
    setIssues(result.issues);
    setNotice(
      result.issues.length
        ? ''
        : 'Setup looks good. Test the workflow to verify processing and delivery.',
    );
    if (result.issues.length) setConfirm(undefined);
    if (result.issues[0]?.nodeId) {
      setSelected(result.issues[0].nodeId);
      setPicker(false);
    }
    return !result.issues.length;
  }
  async function sample(): Promise<JsonObject | undefined> {
    setBusy(true);
    setError('');
    try {
      await save();
      const result = await post<{
        samples: JsonObject[];
        errors: { connectionId: string; message: string }[];
      }>(`workflows/${id}/sample`, { definition: current.current!.draft });
      setSamples(result.samples);
      if (result.samples[0]) setInput(result.samples[0]);
      setNotice(
        result.samples.length
          ? 'Sample loaded. No sends or live checkpoints changed.'
          : 'No existing email matches these filters. Try another selected inbox or filter.',
      );
      if (result.errors.length)
        setError(
          result.errors
            .map(
              (e) =>
                `${connections.find((c) => c.id === e.connectionId)?.name || e.connectionId}: ${e.message}`,
            )
            .join('; '),
        );
      return result.samples[0];
    } catch (e) {
      setConfirm(undefined);
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  async function execute(preview: boolean) {
    setBusy(true);
    setError('');
    try {
      let runInput = input;
      if (['trigger.gmail', 'trigger.outlook'].includes(trigger?.type || '') && !runInput.id) {
        const loaded = await sample();
        if (!loaded?.id)
          throw new Error(
            'No matching sample email was found. Adjust the inbox or filters and try again.',
          );
        runInput = loaded;
      }
      if (!(await check())) return;
      const r = await post<{ id?: string; issues?: ValidationIssue[] }>(`workflows/${id}/runs`, {
        preview,
        input: runInput,
      });
      if (r.issues) {
        setIssues(r.issues);
        return;
      }
      if (r.id) {
        setRunId(r.id);
        onRun();
      }
      setConfirm(undefined);
    } catch (e) {
      setConfirm(undefined);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function enable() {
    setBusy(true);
    try {
      if (!(await check())) return;
      const r = await post<any>(`workflows/${id}/enable`, { revision: revision.current });
      if (r.issues?.length) {
        setIssues(r.issues);
        return;
      }
      setWorkflow((w) => (w ? { ...w, enabled: true, publishedId: r.versionId } : w));
      setNotice(
        r.webhookToken && trigger?.type === 'trigger.webhook'
          ? `Webhook token (save now): ${r.webhookToken}`
          : 'Turned on. Trigger checks start in the background; keep this computer and its services running.',
      );
      setConfirm(undefined);
    } catch (e) {
      setConfirm(undefined);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="simple-builder">
      <button
        className="text-button"
        onClick={() =>
          void save()
            .then(onBack)
            .catch(() => {})
        }
      >
        ← All workflows
      </button>
      <header className="simple-builder-heading">
        <div>
          <input
            aria-label="Workflow name"
            className="workflow-name-input"
            disabled={readOnly}
            value={workflow.name}
            onChange={(e) => setWorkflow({ ...workflow, name: e.target.value })}
          />
          <small>
            {saveStatus} ·{' '}
            {workflow.enabled
              ? 'Live version running; publish edits with Apply changes'
              : 'Draft / Off — saved, but automatic triggers are not running'}
          </small>
        </div>
        <div className="button-group">
          <span className={`workflow-state ${workflow.enabled ? 'is-on' : 'is-off'}`} role="status">
            Automatic triggers: {workflow.enabled ? 'On' : 'Off'}
          </span>
          {!readOnly &&
            (workflow.enabled ? (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() =>
                  void post(`workflows/${id}/disable`)
                    .then(() => {
                      setWorkflow((w) => (w ? { ...w, enabled: false } : w));
                      setNotice('Turned off. Automatic triggers are paused; your draft is kept.');
                    })
                    .catch((e) => setError(e.message))
                }
              >
                Turn off
              </button>
            ) : (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setConfirm('enable')}
              >
                Turn on automatic triggers
              </button>
            ))}
          <button
            className="button secondary"
            disabled={busy || readOnly}
            onClick={() => void check().catch((e) => setError(e.message))}
          >
            Check setup
          </button>
          <button
            className="button secondary"
            disabled={busy || readOnly}
            onClick={() => void execute(true)}
          >
            Test
          </button>
          <button
            className="button primary"
            disabled={busy || readOnly}
            onClick={() => setConfirm('run')}
          >
            Run now
          </button>
        </div>
      </header>
      <ErrorMessage message={error} />
      {workflow.enabled && (
        <section className="simple-stack">
          <strong>Automatic trigger: {workflow.triggerStatus || 'Starting'}</strong>
          {!!workflow.pendingEvents && (
            <p>{workflow.pendingEvents} matching email(s) waiting for execution slots.</p>
          )}
          {workflow.sourceStatus?.map((s) => (
            <div key={s.connectionId}>
              <span>
                {connections.find((c) => c.id === s.connectionId)?.name || s.connectionId} ·{' '}
                {s.error
                  ? 'Needs attention'
                  : s.initialized
                    ? 'Watching for new events'
                    : 'Starting'}
              </span>
              {s.lastCheckedAt && (
                <small> · Last checked {new Date(s.lastCheckedAt).toLocaleTimeString()}</small>
              )}
              <ErrorMessage message={s.error || ''} />
              {s.error?.includes('checkpoint expired') && !readOnly && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Reset this Gmail inbox? Pending emails will be skipped. Only emails arriving after the new baseline will start this workflow.',
                      )
                    )
                      void post(`workflows/${id}/inboxes/${s.connectionId}/reset`, {
                        skipPending: true,
                      })
                        .then(() =>
                          setNotice('Inbox reset. Establishing a new baseline for future emails.'),
                        )
                        .catch((e) => setError(e.message));
                  }}
                >
                  Reset this Gmail inbox
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      {notice && (
        <div className="success-message" role="status">
          {notice}
        </div>
      )}
      {issues.length > 0 && (
        <div className="error-message" role="alert">
          <strong>Fix these before continuing</strong>
          {issues.map((issue, i) => (
            <button
              key={i}
              className="text-button"
              onClick={() => {
                if (issue.nodeId) setSelected(issue.nodeId);
                setPicker(false);
                setTab('setup');
              }}
            >
              {graph.nodes.find((n) => n.id === issue.nodeId)?.label || 'Workflow'}: {issue.message}
            </button>
          ))}
        </div>
      )}
      <div className="simple-editor-grid">
        <aside className="simple-steps">
          <small>WHEN THIS HAPPENS</small>
          {graph.nodes.map((n, i) => (
            <div key={n.id}>
              {i === 1 && <small>DO THIS</small>}
              <button
                className={`simple-step ${selected === n.id && !picker ? 'selected' : ''}`}
                onClick={() => {
                  setSelected(n.id);
                  setPicker(false);
                  setTab('setup');
                }}
              >
                <span>{i + 1}</span>
                <StepIcon type={n.type} />
                <span>
                  <strong>{n.label}</strong>
                  <small>{catalog.find((d) => d.type === n.type)?.app}</small>
                </span>
              </button>
            </div>
          ))}
          <button
            className="button secondary"
            disabled={readOnly}
            onClick={() => {
              setReplacingTrigger(false);
              setPicker(true);
            }}
          >
            {graph.nodes.length ? '+ Add action' : 'Choose a trigger'}
          </button>
          <button
            className="text-button"
            onClick={() =>
              void save()
                .then(() => api(`workflows/${id}/export`))
                .then((data) => download(workflow.name + '.json', data))
                .catch((e) => setError(e.message))
            }
          >
            Export workflow
          </button>
        </aside>
        <section className="simple-setup">
          {picker && !readOnly ? (
            <OperationPicker
              key={replacingTrigger || !graph.nodes.length ? 'triggers' : 'actions'}
              kind={replacingTrigger || !graph.nodes.length ? 'trigger' : 'action'}
              onChoose={add}
            />
          ) : node && definition ? (
            <div className="simple-stack">
              <div className="section-heading">
                <div className="button-group">
                  <StepIcon type={node.type} />
                  <h2>{node.label}</h2>
                </div>
                {!readOnly && node.type.startsWith('trigger.') && (
                  <button
                    className="text-button"
                    onClick={() => {
                      setReplacingTrigger(true);
                      setPicker(true);
                    }}
                  >
                    Change trigger
                  </button>
                )}
                {!readOnly && !node.type.startsWith('trigger.') && (
                  <div className="button-group">
                    <button
                      className="text-button"
                      disabled={branching}
                      onClick={() => moveStep(-1)}
                    >
                      Move earlier
                    </button>
                    <button
                      className="text-button"
                      disabled={branching}
                      onClick={() => moveStep(1)}
                    >
                      Move later
                    </button>
                    <button className="text-button danger" onClick={remove}>
                      Remove step
                    </button>
                  </div>
                )}
              </div>
              <div className="category-tabs">
                <button className={tab === 'setup' ? 'active' : ''} onClick={() => setTab('setup')}>
                  Setup
                </button>
                <button className={tab === 'data' ? 'active' : ''} onClick={() => setTab('data')}>
                  Input & output
                </button>
              </div>
              {tab === 'data' ? (
                <>
                  <p>Trigger samples and step results show the values available to later steps.</p>
                  {['trigger.gmail', 'trigger.outlook'].includes(node.type) && (
                    <button
                      className="button secondary"
                      disabled={busy || readOnly}
                      onClick={() => void sample()}
                    >
                      Get sample email
                    </button>
                  )}
                  {runId && !node.type.startsWith('trigger.') ? (
                    <StepRunData runId={runId} nodeId={node.id} />
                  ) : (
                    <DataValues
                      value={
                        node.type.startsWith('trigger.')
                          ? input
                          : runId
                            ? { notice: 'Inspect this step in Run results below.' }
                            : { notice: 'Test this workflow to see output.' }
                      }
                    />
                  )}
                </>
              ) : (
                <fieldset disabled={readOnly || busy} className="simple-stack">
                  {node.type === 'trigger.gmail' ? (
                    <EmailSetup
                      node={node}
                      connections={connections}
                      onChange={update}
                      onConnect={() => setConnectApp('gmail')}
                    />
                  ) : node.type === 'trigger.manual' ? (
                    <p>Click Run now to start this workflow. Add actions below.</p>
                  ) : null}
                  {node.type === 'gmail.search' && (
                    <GmailSearchSetup node={node} onChange={update} />
                  )}
                  {node.type === 'outlook.search' && (
                    <OutlookSearchSetup node={node} onChange={update} />
                  )}
                  {node.type === 'trigger.schedule' && (
                    <>
                      <ScheduleSetup
                        cron={String(node.config.cron || '0 9 * * *')}
                        runAt={String(node.config.runAt || '')}
                        onChange={(cron, runAt) =>
                          update({
                            ...node,
                            config: {
                              ...node.config,
                              cron,
                              runAt: runAt || '',
                              timezone: graph.settings.timezone,
                            },
                          })
                        }
                      />
                      <TimezoneField
                        value={graph.settings.timezone}
                        onChange={(timezone) =>
                          change({
                            ...graph,
                            settings: { ...graph.settings, timezone },
                            nodes: graph.nodes.map((n) =>
                              n.type === 'trigger.schedule'
                                ? { ...n, config: { ...n.config, timezone } }
                                : n,
                            ),
                          })
                        }
                      />
                    </>
                  )}
                  {node.type.startsWith('ai.') && (
                    <>
                      <p>
                        AI: {graph.settings.ai?.provider || 'Not selected'} ·{' '}
                        {graph.settings.ai?.model || 'Choose a model'}
                      </p>
                      <details open={!graph.settings.ai?.model}>
                        <summary>Change AI connection or model</summary>
                        <AIControls
                          value={graph.settings.ai}
                          onChange={(ai) =>
                            change({ ...graph, settings: { ...graph.settings, ai } })
                          }
                        />
                      </details>
                    </>
                  )}
                  {['gmail.read', 'outlook.read', 'gmail.label'].includes(node.type) && (
                    <EmailPicker
                      node={node}
                      graph={graph}
                      catalog={catalog}
                      connections={connections}
                      onChange={update}
                      onConnect={setConnectApp}
                    />
                  )}
                  {node.type !== 'trigger.gmail' &&
                    node.type !== 'gmail.search' &&
                    node.type !== 'outlook.search' &&
                    !['gmail.read', 'outlook.read', 'gmail.label'].includes(node.type) &&
                    definition.fields
                      .filter(
                        (f) =>
                          !f.advanced &&
                          f.kind !== 'connections' &&
                          !(node.type === 'trigger.schedule' && f.key === 'timezone'),
                      )
                      .map((field) => (
                        <FieldControl
                          key={node.id + field.key}
                          field={field}
                          node={node}
                          graph={graph}
                          catalog={catalog}
                          connections={connections}
                          onChange={update}
                          onConnect={setConnectApp}
                        />
                      ))}
                  {['trigger.gmail', 'trigger.outlook'].includes(node.type) && (
                    <button className="button secondary" onClick={() => void sample()}>
                      Get sample email
                    </button>
                  )}
                  {samples.length > 0 && (
                    <>
                      <label>
                        Sample email
                        <select
                          value={String(input.id || '')}
                          onChange={(e) =>
                            setInput(samples.find((s) => s.id === e.target.value) || samples[0]!)
                          }
                        >
                          {samples.map((s) => (
                            <option key={String(s.id)} value={String(s.id)}>
                              {String(s.account)} · {String(s.subject)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <DataValues value={input} />
                    </>
                  )}
                  {(optionalFields.length > 0 || node.type === 'trigger.schedule') && (
                    <details>
                      <summary>Optional settings</summary>
                      {optionalFields.map((field) => (
                        <FieldControl
                          key={node.id + field.key}
                          field={field}
                          node={node}
                          graph={graph}
                          catalog={catalog}
                          connections={connections}
                          onChange={update}
                          onConnect={setConnectApp}
                        />
                      ))}
                      {node.type === 'trigger.schedule' && (
                        <label>
                          Custom schedule (cron)
                          <input
                            value={String(node.config.cron || '')}
                            onChange={(e) =>
                              update({ ...node, config: { ...node.config, cron: e.target.value } })
                            }
                          />
                        </label>
                      )}
                    </details>
                  )}
                  <button
                    className="button primary"
                    onClick={() => {
                      setSelected('');
                      setPicker(false);
                    }}
                  >
                    Continue
                  </button>
                </fieldset>
              )}
            </div>
          ) : (
            <div className="simple-stack">
              <h2>Review your workflow</h2>
              {trigger?.type === 'trigger.schedule' && workflow.nextRun && (
                <p>
                  Next scheduled time: {scheduledTime(workflow.nextRun, graph.settings.timezone)} ·{' '}
                  {graph.settings.timezone}
                </p>
              )}
              {graph.nodes.map((n, i) => (
                <div key={n.id}>
                  <strong>
                    {i + 1}. {n.label}
                  </strong>
                  <p>
                    {n.type === 'trigger.gmail'
                      ? connections
                          .filter(
                            (c) =>
                              Array.isArray(n.config.connectionIds) &&
                              n.config.connectionIds.includes(c.id),
                          )
                          .map((c) => c.name)
                          .join(', ')
                      : n.config.connectionId
                        ? connections.find((c) => c.id === n.config.connectionId)?.name ||
                          'Connection unavailable'
                        : n.type.startsWith('ai.')
                          ? graph.settings.ai?.model
                          : n.type === 'trigger.manual'
                            ? 'When you click Run now'
                            : ''}
                  </p>
                </div>
              ))}
              <p>
                Test uses real reads and AI calls but simulates sends and writes. Run now performs
                real actions.
              </p>
              <label>
                Text for a manual test
                <textarea
                  value={String(input.text || '')}
                  onChange={(e) => setInput({ ...input, text: e.target.value })}
                />
              </label>
              {['trigger.gmail', 'trigger.outlook'].includes(trigger?.type || '') && !input.id && (
                <p className="muted">
                  Run now will automatically load the newest matching sample email.
                </p>
              )}
              {trigger && !readOnly && workflow.enabled && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => setConfirm('enable')}
                >
                  Apply changes
                </button>
              )}
              <details>
                <summary>Workflow timezone and AI defaults</summary>
                <TimezoneField
                  disabled={readOnly}
                  value={graph.settings.timezone}
                  onChange={(timezone) =>
                    change({ ...graph, settings: { ...graph.settings, timezone } })
                  }
                />
                <AIControls
                  readOnly={readOnly}
                  value={graph.settings.ai}
                  onChange={(ai) => change({ ...graph, settings: { ...graph.settings, ai } })}
                />
              </details>
            </div>
          )}
        </section>
      </div>
      {runId && (
        <InlineRun
          id={runId}
          onStep={(id) => {
            setSelected(id);
            setPicker(false);
            setTab('data');
          }}
        />
      )}
      {connectApp && (
        <ConnectDialog
          app={connectApp}
          onClose={() => setConnectApp('')}
          onSaved={() => void api<Connection[]>('connections').then(setConnections)}
        />
      )}{' '}
      {confirm && (
        <Modal
          title={confirm === 'enable' ? 'Activate automatic workflow?' : 'Run real actions now?'}
          subtitle={
            confirm === 'enable'
              ? trigger?.type === 'trigger.outlook' && trigger.config.initialHistory === 'last7'
                ? 'On first activation, emails from the last 7 days and future matching emails can run real actions.'
                : 'Future matching events will run this workflow automatically.'
              : 'This may send email or messages using your selected service connections.'
          }
          onClose={() => setConfirm(undefined)}
        >
          <div className="simple-stack">
            <p>
              {confirm === 'enable'
                ? trigger?.type === 'trigger.outlook' && trigger.config.initialHistory === 'last7'
                  ? 'On first activation for this Outlook account, process Inbox emails from the last 7 days, then watch for new emails. Existing progress is preserved when applying edits or re-enabling. Keep this computer awake and the services running.'
                  : 'Keep this computer awake and the automation services running. New events only; historical emails are not replayed.'
                : 'Check the recipients and destinations in each step before continuing.'}
            </p>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => (confirm === 'enable' ? void enable() : void execute(false))}
            >
              {busy ? 'Working…' : confirm === 'enable' ? 'Turn on / Apply changes' : 'Run now'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

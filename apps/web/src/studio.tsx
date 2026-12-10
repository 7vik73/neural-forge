'use client';
import { useCallback, useEffect, useState } from 'react';
import { AccountView, AuthView as Setup, WorkspaceManager, MembersView } from './accounts-view';
import {
  api,
  emptyGraph,
  flushPendingSaves,
  post,
  shortDate,
  type Account,
  type Workflow,
  type Workspace,
} from './lib';
import { Empty, ErrorMessage, Icon, Loading, Status } from './ui';
import { ConnectionsView } from './views/connections-view';
import { RunsView } from './views/runs-view';
import { SettingsView } from './views/settings-view';
import { Builder } from './workflow-builder';
import { NotesView } from './views/notes-view';
import type { WorkflowDefinition, WorkflowNode } from '@forge/contracts';
type View =
  | 'home'
  | 'workflows'
  | 'runs'
  | 'connections'
  | 'settings'
  | 'members'
  | 'notes'
  | 'templates'
  | 'builder'
  | 'account';
export function Studio() {
  const [auth, setAuth] = useState<'loading' | 'setup' | 'login' | 'ready'>('loading');
  const [account, setAccount] = useState<Account>();
  const [workspace, setWorkspace] = useState<Workspace>();
  const [workspaceManager, setWorkspaceManager] = useState(false);
  const [view, setView] = useState<View>('workflows');
  const [workflowId, setWorkflowId] = useState('');
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [health, setHealth] = useState<{ database: boolean; redis: boolean; worker: boolean }>();
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const refresh = useCallback(async () => {
    try {
      if (!workspace) return;
      const [w, h] = await Promise.all([api<Workflow[]>('workflows'), api<any>('system/health')]);
      setWorkflows(w);
      setHealth(h);
    } catch (e) {
      if ((e as Error).message.includes('workspace is unavailable')) {
        const spaces = await api<Workspace[]>('workspaces');
        const target =
          spaces.find((w) => w.role === 'owner' && !w.shared) ||
          spaces.find((w) => w.role === 'owner');
        if (target) {
          window.location.replace(`/w/${target.id}`);
          return;
        }
      }
      setError((e as Error).message);
    }
  }, [workspace]);
  const navigate = useCallback((next: View, id?: string) => {
    void flushPendingSaves()
      .then(() => {
        setView(next);
        setSearch('');
        if (id) setWorkflowId(id);
        window.history.pushState(
          {},
          '',
          `${window.location.pathname}?view=${next}${id ? `&id=${id}` : ''}`,
        );
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    void (async () => {
      try {
        const state = await api<{ initialized: boolean }>('system/bootstrap');
        if (!state.initialized) {
          window.location.replace('/signup');
          return;
        }
        const inviteToken = new URLSearchParams(window.location.hash.slice(1)).get('invite');
        if (inviteToken) {
          try {
            await api<Account>('auth/me');
            const details = await api<{ workspaceName: string; role: string }>(
              `auth/invites/${encodeURIComponent(inviteToken)}`,
            );
            if (
              !window.confirm(
                `Join ${details.workspaceName} as ${details.role}? This will add your account to the workspace.`,
              )
            ) {
              window.history.replaceState({}, '', window.location.pathname);
              window.location.replace('/');
              return;
            }
            const joined = await post<{ workspaceId: string }>('auth/invites/accept', {
              token: inviteToken,
            });
            window.location.replace(`/w/${joined.workspaceId}?view=members`);
            return;
          } catch (e) {
            if ((e as Error).message !== 'Sign in to continue.') {
              setError((e as Error).message);
              setAuth('login');
              return;
            }
            setAuth('login');
            return;
          }
        }
        if (/#reset=/.test(window.location.hash)) {
          setAuth('login');
          return;
        }
        try {
          const user = await api<Account>('auth/me');
          setAccount(user);
          if (user.mustCompleteProfile) {
            setView('account');
            setAuth('ready');
            return;
          }
          const spaces = await api<Workspace[]>('workspaces');
          const id = window.location.pathname.match(/^\/w\/([^/]+)/)?.[1];
          const selected = spaces.find((w) => w.id === id);
          if (!selected && !id && spaces.length) {
            const previous = localStorage.getItem(`forge-last-workspace:${user.id}`);
            window.location.replace(
              `/w/${spaces.find((w) => w.role === 'owner' && !w.shared)?.id ?? spaces.find((w) => w.id === previous)?.id ?? spaces.find((w) => w.role === 'owner')?.id ?? spaces[0]!.id}${window.location.search}`,
            );
            return;
          }
          if (selected) {
            setWorkspace(selected);
            localStorage.setItem(`forge-last-workspace:${user.id}`, selected.id);
          } else if (id && spaces.length) {
            window.location.replace(
              `/w/${spaces.find((w) => w.role === 'owner' && !w.shared)?.id ?? spaces.find((w) => w.role === 'owner')?.id ?? spaces[0]!.id}`,
            );
            return;
          } else if (id) setError('This workspace is unavailable. Choose one of your workspaces.');
          setAuth('ready');
        } catch {
          setAuth('login');
        }
      } catch (e) {
        setError((e as Error).message);
        setAuth('login');
      }
    })();
    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      const next = params.get('view') as View;
      if (
        [
          'home',
          'workflows',
          'runs',
          'connections',
          'settings',
          'members',
          'notes',
          'templates',
          'builder',
          'account',
        ].includes(next)
      )
        setView(next);
      else setView('workflows');
      setWorkflowId(params.get('id') ?? '');
    };
    const returnTo = sessionStorage.getItem('forge-connection-return');
    if (
      new URLSearchParams(window.location.search).get('connected') === '1' &&
      returnTo &&
      /^\/w\/[^/]+(?:\?|$)/.test(returnTo)
    ) {
      sessionStorage.removeItem('forge-connection-return');
      window.location.replace(returnTo);
      return;
    }
    sync();
    window.addEventListener('popstate', sync);
    const ended = () => {
      setWorkflows([]);
      setAccount(undefined);
      setWorkspace(undefined);
      setAuth('login');
    };
    const externalSignout = (event: StorageEvent) => {
      if (event.key === 'forge-auth-event') window.location.reload();
    };
    window.addEventListener('forge-session-ended', ended);
    window.addEventListener('storage', externalSignout);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('forge-session-ended', ended);
      window.removeEventListener('storage', externalSignout);
    };
  }, []);
  useEffect(() => {
    if (auth === 'ready') {
      void refresh();
      const timer = setInterval(() => void refresh(), 15000);
      return () => clearInterval(timer);
    }
  }, [auth, refresh]);
  async function create(definition = emptyGraph(), title = 'Untitled workflow') {
    try {
      const workflow = await post<{ id: string }>('workflows', { name: title, definition });
      await refresh();
      navigate('builder', workflow.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const templateNode = (type: string, id: string, label: string): WorkflowNode => ({
    id,
    type,
    version: 1,
    label,
    inputs: {},
    config: {},
  });
  const templates: { name: string; description: string; definition: WorkflowDefinition }[] = [
    {
      name: 'Read selected Outlook emails',
      description:
        'Choose an Outlook account and up to 50 existing emails. Starts manually and stays off until enabled.',
      definition: {
        ...emptyGraph(),
        nodes: [
          templateNode('trigger.manual', 'trigger', 'Start when I click Run'),
          {
            ...templateNode('outlook.read', 'emails', 'Read selected Outlook emails'),
            config: { emailMode: 'existing' },
          },
        ],
        edges: [
          {
            id: 'read-emails',
            source: 'trigger',
            target: 'emails',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },
    {
      name: 'Summarize incoming Outlook emails',
      description:
        'Choose an Outlook account and AI model. First handles the last 7 days, then new emails after you turn it on.',
      definition: {
        ...emptyGraph(),
        nodes: [
          {
            ...templateNode('trigger.outlook', 'trigger', 'New Outlook email'),
            config: { initialHistory: 'last7' },
          },
          {
            ...templateNode('ai.summarize', 'summary', 'Summarize email'),
            inputs: {
              text: { kind: 'reference', nodeId: 'trigger', path: 'text', format: 'none' },
            },
          },
        ],
        edges: [
          {
            id: 'outlook-summary',
            source: 'trigger',
            target: 'summary',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },
    {
      name: 'Send Outlook email summaries',
      description:
        'Configure the source Outlook account, AI model, sending account and recipient. Test simulates delivery. Turn on performs real sends, including the chosen history period.',
      definition: {
        ...emptyGraph(),
        nodes: [
          {
            ...templateNode('trigger.outlook', 'trigger', 'New Outlook email'),
            config: { initialHistory: 'last7' },
          },
          {
            ...templateNode('ai.summarize', 'summary', 'Summarize email'),
            inputs: {
              text: { kind: 'reference', nodeId: 'trigger', path: 'text', format: 'none' },
            },
          },
          {
            ...templateNode('outlook.send', 'send', 'Send summary with Outlook'),
            inputs: {
              subject: { kind: 'reference', nodeId: 'trigger', path: 'subject', format: 'none' },
              text: { kind: 'reference', nodeId: 'summary', path: 'text', format: 'none' },
            },
          },
        ],
        edges: [
          {
            id: 'summary-input',
            source: 'trigger',
            target: 'summary',
            sourcePort: 'out',
            targetPort: 'in',
          },
          {
            id: 'summary-send',
            source: 'summary',
            target: 'send',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },

    {
      name: 'Summarize a new email',
      description: 'Start with an email trigger and an AI summary.',
      definition: {
        ...emptyGraph(),
        nodes: [
          templateNode('trigger.gmail', 'trigger', 'New email received'),
          templateNode('ai.summarize', 'summary', 'Summarize with AI'),
        ],
        edges: [
          {
            id: 'template-1',
            source: 'trigger',
            target: 'summary',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },
    {
      name: 'Send a message when I run it',
      description: 'A simple manual workflow ready for a message action.',
      definition: {
        ...emptyGraph(),
        nodes: [
          templateNode('trigger.manual', 'trigger', 'Start when I click Run'),
          templateNode('slack.send', 'send', 'Send a Slack message'),
        ],
        edges: [
          {
            id: 'template-2',
            source: 'trigger',
            target: 'send',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },
    {
      name: 'Review new calendar events',
      description: 'List upcoming events and summarize them with AI.',
      definition: {
        ...emptyGraph(),
        nodes: [
          templateNode('trigger.manual', 'trigger', 'Start when I click Run'),
          templateNode('calendar.list', 'events', 'List calendar events'),
          templateNode('ai.summarize', 'summary', 'Summarize with AI'),
        ],
        edges: [
          {
            id: 'template-3a',
            source: 'trigger',
            target: 'events',
            sourcePort: 'out',
            targetPort: 'in',
          },
          {
            id: 'template-3b',
            source: 'events',
            target: 'summary',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },
    {
      name: 'Draft a helpful message',
      description: 'A starter workflow for preparing repeatable text with AI.',
      definition: {
        ...emptyGraph(),
        nodes: [
          templateNode('trigger.manual', 'trigger', 'Start when I click Run'),
          templateNode('ai.generate', 'draft', 'Write text with AI'),
        ],
        edges: [
          {
            id: 'template-4',
            source: 'trigger',
            target: 'draft',
            sourcePort: 'out',
            targetPort: 'in',
          },
        ],
      },
    },
  ];

  async function trash(workflow: Workflow) {
    if (
      !window.confirm(
        `Move “${workflow.name}” to Trash? Future automation stops. Restore it later from Settings.`,
      )
    )
      return;
    try {
      await post(`workflows/${workflow.id}/trash`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (auth === 'loading') return <Loading />;
  if (auth !== 'ready')
    return (
      <Setup
        initialized={auth === 'login'}
        onReady={() => {
          localStorage.setItem('forge-auth-event', String(Date.now()));
          window.location.assign('/');
        }}
      />
    );
  const canEdit = workspace?.role !== 'viewer';
  return (
    <div className="simple-app">
      <header className="simple-sidebar">
        <a
          className="simple-brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate('workflows');
          }}
        >
          <Icon name="Workflow" />
          Multi-user Workflow Automation Platform
        </a>
        <nav aria-label="Main navigation">
          {(['workflows', 'connections', 'runs'] as const).map((v) => (
            <button
              key={v}
              aria-current={
                view === v || (v === 'workflows' && view === 'home') ? 'page' : undefined
              }
              onClick={() => navigate(v)}
            >
              {v === 'runs' ? 'Activity' : v === 'workflows' ? 'Workflows' : 'Connections'}
            </button>
          ))}
          <button
            aria-current={view === 'members' ? 'page' : undefined}
            onClick={() => navigate('members')}
          >
            Members
          </button>
          <button
            aria-current={view === 'notes' ? 'page' : undefined}
            onClick={() => navigate('notes')}
          >
            Notes
          </button>
          <button
            aria-current={view === 'templates' ? 'page' : undefined}
            onClick={() => navigate('templates')}
          >
            Templates
          </button>
          <button
            aria-current={view === 'settings' ? 'page' : undefined}
            onClick={() => navigate('settings')}
          >
            Workspace settings
          </button>
        </nav>
        <details className="workspace-menu profile-menu">
          <summary aria-label="Open profile menu">
            <span className="profile-avatar">
              {(account?.displayName || account?.username || 'U').slice(0, 1).toUpperCase()}
            </span>
          </summary>
          <div className="simple-stack">
            <button className="text-button" onClick={() => navigate('settings')}>
              Workspace settings & Trash
            </button>
            <button className="text-button" onClick={() => setWorkspaceManager(true)}>
              Switch workspace
            </button>
            <button className="text-button" onClick={() => navigate('account')}>
              Profile and account
            </button>
            <button
              className="text-button"
              onClick={() =>
                void flushPendingSaves()
                  .then(() => post('auth/logout'))
                  .then(() => {
                    localStorage.setItem('forge-auth-event', String(Date.now()));
                    window.location.assign('/');
                  })
                  .catch((e) => setError(e.message))
              }
            >
              Sign out
            </button>
          </div>
        </details>
      </header>
      <div className="automation-status" role="status">
        <span className={`health-dot ${health?.worker ? 'online' : ''}`} />
        {health?.worker ? 'Automation service running' : 'Automation service unavailable'} · This
        computer must stay awake for automatic workflows.
      </div>
      <main className="simple-main">
        <ErrorMessage message={error} />
        {account?.mustCompleteProfile ? (
          <AccountView account={account} onChanged={() => window.location.reload()} />
        ) : !workspace && view !== 'account' ? (
          <Empty title="Choose a workspace" text="Create or select a private workspace to begin.">
            <button className="button primary" onClick={() => setWorkspaceManager(true)}>
              Choose workspace
            </button>
          </Empty>
        ) : view === 'builder' && workflowId ? (
          <Builder
            key={workflowId}
            id={workflowId}
            readOnly={!canEdit}
            onBack={() => {
              navigate('workflows');
              void refresh();
            }}
            onRun={() => void refresh()}
          />
        ) : (
          <>
            {(view === 'workflows' || view === 'home') && (
              <div className="simple-stack">
                <div className="page-heading">
                  <div>
                    <h1>Your workflows</h1>
                    <p>Choose what starts a task. Add what happens next.</p>
                  </div>
                  <button
                    className="button primary"
                    disabled={!canEdit}
                    onClick={() => void create()}
                  >
                    <Icon name="Plus" size={16} />
                    Create workflow
                  </button>
                </div>
                {workflows.length > 0 && (
                  <label>
                    Find a workflow
                    <input
                      type="search"
                      placeholder="Search workflows by name"
                      aria-label="Find a workflow"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                )}
                {workflows.length ? (
                  <div className="simple-stack">
                    {workflows
                      .filter((w) => w.name.toLowerCase().includes(search.toLowerCase()))
                      .map((w) => (
                        <div className="simple-workflow-row" key={w.id}>
                          <button
                            className="workflow-row"
                            onClick={() => navigate('builder', w.id)}
                          >
                            <Icon name="Workflow" />
                            <span className="workflow-row-name">
                              <strong>{w.name}</strong>
                              <small>
                                {w.draft.nodes.length} steps · Edited {shortDate(w.updatedAt)}
                              </small>
                            </span>
                            <span>{w.enabled ? 'On' : 'Draft / Off'}</span>
                            {w.runs?.[0] && <Status status={w.runs[0].status} />}
                          </button>
                          <a
                            className="text-button"
                            href={`/w/${workspace?.id}?view=builder&id=${w.id}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${w.name} in a new tab`}
                          >
                            New tab
                          </a>
                          <button
                            className="text-button danger"
                            disabled={!canEdit}
                            onClick={() => void trash(w)}
                            aria-label={`Move ${w.name} to Trash`}
                          >
                            <Icon name="Trash2" size={17} />
                            Trash
                          </button>
                        </div>
                      ))}
                  </div>
                ) : (
                  <Empty
                    title="Your first automation starts here"
                    text="Send an email when you click Run, or summarize new emails automatically."
                  />
                )}
              </div>
            )}
            {view === 'connections' && <ConnectionsView readOnly={!canEdit} />}
            {view === 'runs' && <RunsView />}
            {view === 'members' && workspace && <MembersView workspace={workspace} />}
            {view === 'notes' && <NotesView canEdit={canEdit} />}
            {view === 'templates' && (
              <div className="simple-stack">
                <div className="page-heading">
                  <div>
                    <h1>Templates</h1>
                    <p>
                      Start quickly with a ready-made workflow, then edit the steps for your needs.
                    </p>
                  </div>
                </div>
                <section className="template-gallery settings-card">
                  <div className="template-grid">
                    {templates.map((template) => (
                      <article className="template-card" key={template.name}>
                        <h2>{template.name}</h2>
                        <p>{template.description}</p>
                        <button
                          className="button secondary"
                          disabled={!canEdit}
                          onClick={() => void create(template.definition, template.name)}
                        >
                          Use template
                        </button>
                      </article>
                    ))}
                  </div>
                </section>
              </div>
            )}
            {view === 'settings' &&
              (workspace?.role === 'owner' ? (
                <SettingsView />
              ) : (
                <p>
                  Only the workspace owner can change defaults. You can still override service
                  connections in workflows if you have editor access.
                </p>
              ))}
            {view === 'account' && account && (
              <AccountView account={account} onChanged={() => window.location.reload()} />
            )}{' '}
          </>
        )}
      </main>
      {workspaceManager && (
        <WorkspaceManager
          current={workspace}
          onClose={() => setWorkspaceManager(false)}
          onChanged={() => {
            void api<Workspace[]>('workspaces')
              .then((spaces) => setWorkspace(spaces.find((w) => w.id === workspace?.id)))
              .catch((e) => setError(e.message));
          }}
        />
      )}
    </div>
  );
}

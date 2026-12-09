'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, flushPendingSaves, post, type Connection } from '../lib';
import { ErrorMessage, Icon, Loading, Modal, Status, StepIcon } from '../ui';
export const appLabels: Record<string, string> = {
  gmail: 'Gmail',
  outlook: 'Microsoft Outlook',
  slack: 'Slack',
  telegram: 'Telegram',
  discord: 'Discord',
  drive: 'Google Drive',
  calendar: 'Google Calendar',
  gemini: 'Google Gemini',
};
const kinds: Record<string, string> = {
  gmail: 'google',
  drive: 'google',
  calendar: 'google',
  outlook: 'microsoft',
  slack: 'slack',
  telegram: 'telegram',
  discord: 'discord',
  gemini: 'gemini',
};
export function compatible(connection: Connection, app: string) {
  return connection.kind === kinds[app] && (!connection.apps || connection.apps.includes(app));
}
export function ConnectDialog({
  app,
  onClose,
  onSaved,
}: {
  app: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const kind = kinds[app] || app,
    [name, setName] = useState(''),
    [credential, setCredential] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function connect() {
    setBusy(true);
    setError('');
    try {
      await flushPendingSaves();
      const secret =
        kind === 'google' || kind === 'microsoft'
          ? { apps: app }
          : kind === 'gemini'
            ? { apiKey: credential }
            : kind === 'discord'
              ? { webhook: credential }
              : { token: credential };
      const connection = await post<Connection>('connections', { name, kind, secret });
      if (kind === 'google' || kind === 'microsoft') {
        sessionStorage.setItem(
          'forge-connection-return',
          window.location.pathname + window.location.search,
        );
        const result = await post<{ url: string }>(`connections/${connection.id}/authorize`);
        window.location.assign(result.url);
        return;
      }
      await post(`connections/${connection.id}/test`);
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Connect ${appLabels[app] || app}`}
      subtitle="Add a service connection to this workspace."
      onClose={onClose}
    >
      <div className="simple-stack">
        <label>
          {app === 'gmail' ? 'Gmail address or connection label' : 'Connection label'}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              app === 'gmail' ? 'you@gmail.com' : `Your ${appLabels[app] || app} connection`
            }
          />
        </label>
        {kind === 'google' || kind === 'microsoft' ? (
          <p>
            Sign in to your existing {kind === 'google' ? 'Google' : 'Microsoft'} account and grant
            access to {appLabels[app]}. Your platform login is separate.
          </p>
        ) : (
          <label>
            {kind === 'gemini'
              ? 'Gemini API key'
              : kind === 'discord'
                ? 'Discord channel webhook URL'
                : kind === 'telegram'
                  ? 'Telegram bot token'
                  : 'Slack bot token'}
            <input
              type="password"
              autoComplete="new-password"
              value={credential}
              onChange={(e) => setCredential(e.target.value)}
            />
          </label>
        )}
        {kind === 'telegram' && (
          <p className="field-note">
            Create a bot using BotFather in Telegram, then paste its token. Send a message to your
            bot before choosing a chat in a workflow.
          </p>
        )}
        <ErrorMessage message={error} />
        <button
          className="button primary"
          disabled={
            busy || !name.trim() || (!['google', 'microsoft'].includes(kind) && !credential)
          }
          onClick={() => void connect()}
        >
          {busy
            ? 'Connecting…'
            : kind === 'google'
              ? 'Continue with Google'
              : kind === 'microsoft'
                ? 'Continue with Microsoft'
                : 'Connect and check'}
        </button>
        <details>
          <summary>Connection requirements</summary>
          <p>
            {['google', 'microsoft'].includes(kind)
              ? 'The workspace owner must configure the app credentials before members can connect this service. If authorization fails, the error will appear here.'
              : kind === 'slack'
                ? 'Use a Slack bot token with the permissions needed by your workflow. Invite the bot to channels where it should read or post.'
                : 'Credentials are encrypted before storage and are not included in workflow exports.'}
          </p>
        </details>
      </div>
    </Modal>
  );
}
export function ConnectionsView({ readOnly = false }: { readOnly?: boolean }) {
  const [connections, setConnections] = useState<Connection[]>([]),
    [connectApp, setConnectApp] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(''),
    [loaded, setLoaded] = useState(false);
  const load = useCallback(
    () =>
      api<Connection[]>('connections')
        .then(setConnections)
        .catch((e) => setError(e.message))
        .finally(() => setLoaded(true)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function test(c: Connection) {
    setBusy(c.id);
    try {
      await post(`connections/${c.id}/test`);
      setNotice(`${c.name} is ready.`);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
      void load();
    }
  }
  async function disconnect(c: Connection, app: string) {
    if (
      !window.confirm(
        `Disconnect ${appLabels[app]} · ${c.name}? Workflows using this connection will stop. You can reconnect later.`,
      )
    )
      return;
    setBusy(c.id);
    try {
      await post(`connections/${c.id}/disconnect`, { appId: app });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  if (!loaded) return <Loading />;
  return (
    <div className="simple-stack">
      <div className="page-heading">
        <div>
          <h1>Connections</h1>
          <p>Connect services once. Select which service accounts each workflow uses.</p>
        </div>
      </div>
      <ErrorMessage message={error} />
      {notice && (
        <p className="success-message" role="status">
          {notice}
        </p>
      )}
      <div className="app-catalog">
        {Object.entries(appLabels).map(([app, label]) => {
          const matches = connections.filter((c) => compatible(c, app));
          return (
            <section className="settings-card simple-stack" key={app}>
              <div className="button-group">
                <StepIcon type={app} />
                <h2>{label}</h2>
              </div>
              <p>
                {matches.length
                  ? `${matches.length} connection${matches.length === 1 ? '' : 's'}`
                  : 'No connection yet'}
              </p>
              {matches.map((c) => (
                <details key={c.id}>
                  <summary>
                    {label} · {c.name} — {c.status}
                  </summary>
                  <div className="simple-stack">
                    <Status status={c.status} />
                    <div className="button-group">
                      <button
                        disabled={readOnly || !!busy}
                        className="button secondary"
                        onClick={() => void test(c)}
                      >
                        Check connection
                      </button>
                      {['google', 'microsoft'].includes(c.kind) && (
                        <button
                          disabled={readOnly || !!busy}
                          className="button secondary"
                          onClick={() => {
                            void flushPendingSaves()
                              .then(() => post<{ url: string }>(`connections/${c.id}/authorize`))
                              .then((r) => window.location.assign(r.url))
                              .catch((e) => setError(e.message));
                          }}
                        >
                          Reconnect
                        </button>
                      )}
                      <button
                        disabled={readOnly || !!busy}
                        className="text-button danger"
                        onClick={() => void disconnect(c, app)}
                      >
                        Disconnect {label}
                      </button>
                    </div>
                  </div>
                </details>
              ))}
              <button
                disabled={readOnly}
                className="button secondary"
                onClick={() => setConnectApp(app)}
              >
                <Icon name="Plus" size={16} />
                Connect {matches.length ? 'another ' : ''}
                {app === 'gmail' ? 'Gmail account' : app === 'outlook' ? 'Outlook account' : label}
              </button>
            </section>
          );
        })}
      </div>
      {connectApp && (
        <ConnectDialog
          app={connectApp}
          onClose={() => setConnectApp('')}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}

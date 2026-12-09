'use client';
import { useCallback, useEffect, useState } from 'react';
import type { WorkspaceSettings } from '@forge/contracts';
import { AIControls } from '../ai-controls';
import { TimezoneField } from '../components/timezone-field';
import { ConnectDialog, appLabels, compatible } from './connections-view';
import { api, download, post, type Connection, type Workflow } from '../lib';
import { ErrorMessage, Icon, Loading, Status } from '../ui';
export function SettingsView() {
  const [settings, setSettings] = useState<WorkspaceSettings>();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [trash, setTrash] = useState<Workflow[]>([]);
  const [connectApp, setConnectApp] = useState('');
  const [health, setHealth] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [restore, setRestore] = useState<any>();
  const load = useCallback(async () => {
    try {
      const [s, h, c, t] = await Promise.all([
        api<WorkspaceSettings>('settings'),
        api<any>('system/health'),
        api<Connection[]>('connections'),
        api<Workflow[]>('workflows?trash=true'),
      ]);
      setConnections(c);
      setTrash(t);
      setSettings(s);
      setHealth(h);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!settings) return <Loading />;
  async function save() {
    setBusy(true);
    try {
      const data = settings!;
      await api('settings', { method: 'PATCH', body: data });
      setNotice('Settings saved.');
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Workspace settings</h1>
          <p>Workspace preferences, system health, and encrypted backups.</p>
        </div>
        <button className="button primary" disabled={busy} onClick={() => void save()}>
          <Icon name="Save" size={16} />
          Save changes
        </button>
      </div>
      <ErrorMessage message={error} />
      {notice && (
        <div className="success-message">
          <Icon name="CheckCircle2" size={16} />
          {notice}
        </div>
      )}
      <div className="settings-grid">
        <section className="settings-card full simple-stack">
          <h2>Defaults for each service</h2>
          <p>New steps use these choices. Changing defaults does not change existing workflows.</p>
          <div className="service-defaults-grid">
            {Object.entries(appLabels).map(([app, label]) => (
              <label key={app}>
                {app === 'gmail'
                  ? 'Default Gmail sender'
                  : app === 'outlook'
                    ? 'Default Outlook sender'
                    : `Default ${label} connection`}
                <select
                  aria-label={
                    app === 'gmail'
                      ? 'Default Gmail sender'
                      : app === 'outlook'
                        ? 'Default Outlook sender'
                        : `Default ${label} connection`
                  }
                  value={settings.defaultConnections?.[app] || ''}
                  onChange={(e) =>
                    e.target.value === '__connect'
                      ? setConnectApp(app)
                      : setSettings({
                          ...settings,
                          defaultConnections: {
                            ...settings.defaultConnections,
                            [app]: e.target.value,
                          },
                        })
                  }
                >
                  <option value="">Choose in each step</option>
                  {connections
                    .filter((c) => compatible(c, app))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.status}
                      </option>
                    ))}
                  <option value="__connect">+ Connect another {label} connection</option>
                </select>
              </label>
            ))}
          </div>
          <details>
            <summary>Default AI provider and model</summary>
            <AIControls value={settings.ai} onChange={(ai) => setSettings({ ...settings, ai })} />
          </details>
        </section>
        <section className="settings-card">
          <div className="settings-card-heading">
            <span className="option-icon green">
              <Icon name="Radio" />
            </span>
            <div>
              <h2>Workspace health</h2>
              <p>A quick check behind the scenes.</p>
            </div>
          </div>
          {[
            ['database', 'Database'],
            ['redis', 'Workflow queue'],
            ['worker', 'Workflow worker'],
          ].map(([key, label]) => (
            <div className="health-row" key={key}>
              <span>{label}</span>
              <Status status={health[key!] ? 'connected' : 'unavailable'} />
            </div>
          ))}
          <button className="text-button" onClick={() => void load()}>
            <Icon name="RotateCcw" size={14} />
            Check again
          </button>
        </section>
        <section className="settings-card">
          <h2>Your preferences</h2>
          <TimezoneField
            label="Workspace timezone"
            value={settings.timezone}
            onChange={(timezone) => setSettings({ ...settings, timezone })}
          />
          <label>
            Keep completed run history for
            <select
              value={settings.retentionDays}
              onChange={(e) => setSettings({ ...settings, retentionDays: Number(e.target.value) })}
            >
              {[7, 30, 90, 365].map((days) => (
                <option key={days} value={days}>
                  {days} days
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={settings.retainAIDetails}
              onChange={(e) => setSettings({ ...settings, retainAIDetails: e.target.checked })}
            />
            Keep detailed AI inputs in run history
          </label>
          <small>
            Workflow results remain available. AI-step input details are removed after execution.
            Trigger inputs and workflow results remain available.
          </small>
        </section>
        <section className="settings-card">
          <h2>Your workspace files</h2>
          <p>File steps can only access files inside this folder.</p>
          <p className="muted">
            This managed folder belongs only to this workspace. Other workspaces use separate
            folders. Supported files: text, Markdown, JSON, and CSV.
          </p>
          <div className="field-note">
            <Icon name="FolderOpen" size={17} />
            <p>File steps use this workspace’s private managed folder.</p>
          </div>
        </section>
        <section className="settings-card full">
          <h2>Take your workspace with you</h2>
          <p>
            Create an encrypted backup of workflows, connections, run history, and supported files.
            Keep the backup passphrase somewhere safe.
          </p>
          <div className="backup-controls">
            <label>
              Backup passphrase
              <input
                type="password"
                minLength={12}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="At least 12 characters"
                autoComplete="new-password"
              />
            </label>
            <button
              className="button secondary"
              disabled={busy || passphrase.length < 12}
              onClick={() => {
                setBusy(true);
                void post('backup', { passphrase })
                  .then((data) => {
                    download(
                      `neural-forge-${new Date().toISOString().slice(0, 10)}.backup.json`,
                      data,
                    );
                    setNotice('Encrypted backup downloaded.');
                    setPassphrase('');
                  })
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            >
              <Icon name="Download" size={16} />
              Download backup
            </button>
            <label className="button secondary file-button">
              <Icon name="Upload" size={16} />
              Choose backup
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file)
                    void file
                      .text()
                      .then(JSON.parse)
                      .then(setRestore)
                      .catch((e) => setError(e.message));
                }}
              />
            </label>
          </div>
          {restore && (
            <div className="restore-confirm">
              <p>
                Restore creates a new private workspace. Your account and existing workspaces stay
                unchanged. Restored workflows remain disabled until reviewed.
              </p>
              <button
                className="button primary"
                disabled={busy || passphrase.length < 12}
                onClick={() => {
                  setBusy(true);
                  void post('workspaces/restore', { passphrase, backup: restore })
                    .then((result) => window.location.assign(`/w/${result.workspaceId}`))
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              >
                Restore this backup
              </button>
            </div>
          )}
        </section>
      </div>
      <section className="settings-card full simple-stack">
        <h2>Workflow Trash</h2>
        {trash.length ? (
          trash.map((w) => (
            <div key={w.id} className="simple-workflow-row">
              <strong>{w.name}</strong>
              <div className="button-group">
                <button
                  className="button secondary"
                  onClick={() =>
                    void post(`workflows/${w.id}/restore`)
                      .then(load)
                      .catch((e) => setError(e.message))
                  }
                >
                  Restore as Off
                </button>
                <button
                  className="text-button danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Permanently delete “${w.name}” and its run history? This cannot be undone.`,
                      )
                    )
                      void api(`workflows/${w.id}`, { method: 'DELETE' })
                        .then(load)
                        .catch((e) => setError(e.message));
                  }}
                >
                  Delete permanently
                </button>
              </div>
            </div>
          ))
        ) : (
          <p>Nothing in Trash.</p>
        )}
      </section>
      {connectApp && (
        <ConnectDialog
          app={connectApp}
          onClose={() => setConnectApp('')}
          onSaved={() => void api<Connection[]>('connections').then(setConnections).catch(e=>setError(e.message))}
        />
      )}
    </>
  );
}

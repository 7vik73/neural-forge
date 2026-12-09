'use client';
import type { AISettings } from '@forge/contracts';
import { useEffect, useState } from 'react';
import { api, type Connection } from './lib';
import { ErrorMessage } from './ui';
export function AIControls({
  value,
  onChange,
  readOnly = false,
}: {
  value?: AISettings;
  onChange: (next: AISettings) => void;
  readOnly?: boolean;
}) {
  const selected = value || { provider: 'gemini' as const };
  const [connections, setConnections] = useState<Connection[]>([]),
    [models, setModels] = useState<{ name: string }[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    void api<Connection[]>('connections')
      .then(setConnections)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    let active = true;
    setModels([]);
    if (selected.provider === 'gemini' && !selected.connectionId) return;
    setBusy(true);
    void api<{ name: string }[]>(
      `ai/models?provider=${selected.provider}${selected.connectionId ? `&connectionId=${encodeURIComponent(selected.connectionId)}` : ''}`,
    )
      .then((r) => {
        if (active) {
          setModels(r);
          // A model can remain saved in a workflow after its provider retires
          // it. Clear that stale selection so it cannot be tested or published
          // again without choosing a currently available model.
          if (selected.model && !r.some((model) => model.name === selected.model)) {
            onChange({ ...selected, model: undefined });
          }
          setError(r.length ? '' : 'No usable models are available for this connection.');
        }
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
  }, [selected.provider, selected.connectionId, refresh]);
  return (
    <fieldset disabled={readOnly} className="simple-stack">
      <legend>AI connection and model</legend>
      <label>
        AI provider
        <select
          aria-label="AI provider"
          value={selected.provider}
          onChange={(e) => onChange({ provider: e.target.value as AISettings['provider'] })}
        >
          <option value="gemini">Google Gemini</option>
          <option value="ollama">Ollama · this computer</option>
        </select>
      </label>
      {selected.provider === 'gemini' && (
        <label>
          Gemini connection
          <select
            aria-label="Gemini connection"
            value={selected.connectionId || ''}
            onChange={(e) =>
              onChange({ ...selected, connectionId: e.target.value, model: undefined })
            }
          >
            <option value="">Choose a Gemini connection</option>
            {connections
              .filter((c) => c.kind === 'gemini')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.status}
                </option>
              ))}
          </select>
        </label>
      )}
      <label>
        AI model
        <select
          aria-label="AI model"
          disabled={busy}
          value={selected.model || ''}
          onChange={(e) => onChange({ ...selected, model: e.target.value })}
        >
          <option value="">
            {busy ? 'Loading available models…' : 'Choose an available model'}
          </option>
          {selected.model && !models.some((m) => m.name === selected.model) && (
            <option value={selected.model}>{selected.model} · unavailable or not loaded</option>
          )}
          {models.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="text-button" onClick={() => setRefresh((n) => n + 1)}>
        Refresh available models
      </button>
      <ErrorMessage message={error} />
    </fieldset>
  );
}

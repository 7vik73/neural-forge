'use client';
import { useEffect, useState } from 'react';
import { api, post } from '../lib';
import { ErrorMessage } from '../ui';

type Note = { id: string; title: string; text: string; updatedAt: string };
export function NotesView({ canEdit }: { canEdit: boolean }) {
  const [notes, setNotes] = useState<Note[]>([]), [selected, setSelected] = useState<Note>(), [error, setError] = useState('');
  const load = () => api<Note[]>('notes').then(setNotes);
  useEffect(() => { void load().catch((e) => setError(e.message)); }, []);
  async function save() {
    if (!selected) return;
    try {
      const saved = selected.id
        ? await api<Note>(`notes/${selected.id}`, { method: 'PATCH', body: { title: selected.title, text: selected.text } })
        : await post<Note>('notes', { title: selected.title, text: selected.text });
      setNotes((all) => [saved, ...all.filter((n) => n.id !== saved.id)]);
      setSelected(saved); setError('');
    } catch (e) { setError((e as Error).message); }
  }
  async function remove(id: string) {
    try { await api(`notes/${id}`, { method: 'DELETE' }); setNotes((all) => all.filter((n) => n.id !== id)); if (selected?.id === id) setSelected(undefined); }
    catch (e) { setError((e as Error).message); }
  }
  return <div className="simple-stack">
    <div className="page-heading"><div><h1>Notes</h1><p>Keep workspace notes, instructions, and ideas beside your automations.</p></div>{canEdit && <button className="button primary" onClick={() => setSelected({ id: '', title: 'Untitled note', text: '', updatedAt: '' })}>New note</button>}</div>
    <ErrorMessage message={error} />
    <div className="notes-layout">
      <section className="settings-card simple-stack"><h2>Your workspace notes</h2>{notes.map((note) => <button className="note-row" key={note.id} onClick={() => setSelected(note)}><strong>{note.title}</strong><small>{new Date(note.updatedAt).toLocaleString()}</small></button>)}{!notes.length && <p className="muted">No notes yet. Create one to document how your workflows work.</p>}</section>
      {selected && <section className="settings-card simple-stack"><input aria-label="Note title" disabled={!canEdit} value={selected.title} onChange={(e) => setSelected({ ...selected, title: e.target.value })} /><textarea aria-label="Note text" disabled={!canEdit} rows={14} value={selected.text} onChange={(e) => setSelected({ ...selected, text: e.target.value })} />{canEdit && <div className="button-group"><button className="button primary" onClick={() => void save()}>Save note</button>{selected.id && <button className="text-button danger" onClick={() => void remove(selected.id)}>Delete</button>}</div>}</section>}
    </div>
  </div>;
}

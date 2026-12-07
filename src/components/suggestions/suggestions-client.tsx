'use client';

import { useEffect, useRef, useState } from 'react';
import Prompt, { type Draft } from './prompt';
import Thread, { type Entry, type Saved } from './thread';

type Answer = Partial<Saved> & { reason?: string };

// Owns the session's thread: a submit shows the note at once, before the server answers, then the POST marks it saved
// or failed. Retry sends the same entry again. The thread is this session only (EXPERIENCE.md 16).
export default function SuggestionsClient() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const live = useRef(entries);

  useEffect(() => {
    live.current = entries;
  });
  useEffect(() => () => live.current.forEach((entry) => entry.thumbs.forEach((url) => URL.revokeObjectURL(url))), []);

  const update = (id: string, patch: Partial<Entry>) =>
    setEntries((all) => all.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));

  const send = async (entry: Entry) => {
    const body = new FormData();
    body.append('text', entry.text);
    entry.files.forEach((file) => body.append('image', file));
    try {
      const res = await fetch('/api/suggestions', { method: 'POST', body });
      // The flag-off 404 has an empty body and Next's own 404/405 are HTML, so a body that is not JSON is no answer.
      const answer: Answer = await res.json().catch(() => ({}));
      if (res.ok) {
        const { heading = '', words = 0, images = 0 } = answer;
        update(entry.id, { status: 'saved', saved: { heading, words, images } });
      } else {
        update(entry.id, { status: 'failed', reason: answer.reason ?? `the server answered ${res.status}` });
      }
    } catch {
      update(entry.id, { status: 'failed', reason: 'the server could not be reached' });
    }
  };

  // Called from the prompt's submit handler, so the append lands in the same commit as the prompt's clear (E06-REQ-15).
  const submit = ({ text, images }: Draft) => {
    const entry: Entry = {
      id: crypto.randomUUID(),
      text,
      files: images,
      thumbs: images.map((file) => URL.createObjectURL(file)),
      at: new Date().toISOString(),
      status: 'saving',
    };
    setEntries((all) => [...all, entry]);
    void send(entry);
  };

  const retry = (id: string) => {
    const entry = live.current.find((candidate) => candidate.id === id);
    if (!entry) return;
    update(id, { status: 'saving', reason: undefined });
    void send(entry);
  };

  // The composer sits under the thread, at its end, like every chat (Jakob's law).
  return (
    <div className="mt-[42px] flex flex-col gap-4">
      <Thread entries={entries} onRetry={retry} />
      <Prompt onSubmit={submit} />
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { X, Zap } from 'lucide-react';
import type { Cos2Priority, Cos2Task } from '@/types/cos2';
import { displayCode } from './Cos2Badges';

interface Cos2CameUpModalProps {
  open: boolean;
  todayTasks: Cos2Task[];
  todayIso: string;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    since: string;
    until?: string;
    move_codes: string[];
    priority?: Cos2Priority;
  }) => Promise<void>;
}

function currentIstTime(): string {
  return new Date().toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

export function Cos2CameUpModal({ open, todayTasks, todayIso, onClose, onSubmit }: Cos2CameUpModalProps) {
  const [title, setTitle] = useState('');
  const [sinceTime, setSinceTime] = useState(currentIstTime);
  const [isDone, setIsDone] = useState(false);
  const [untilTime, setUntilTime] = useState(currentIstTime);
  const [priority, setPriority] = useState<Cos2Priority>('P1');
  const [moveCodes, setMoveCodes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const openToday = todayTasks.filter((t) => t.state !== 'completed');

  const toggleMove = (code: string) => {
    setMoveCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        since: `${todayIso}T${sinceTime}:00+05:30`,
        until: isDone ? `${todayIso}T${untilTime}:00+05:30` : undefined,
        move_codes: moveCodes,
        priority,
      });
      setTitle('');
      setMoveCodes([]);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-light-on-surface/40">
      <div className="w-full max-w-lg rounded-lg border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-gutter-xl flex flex-col gap-gutter-md shadow-xl">
        <header className="flex items-start justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <div className="w-9 h-9 rounded-md bg-came-up-container text-on-came-up-container flex items-center justify-center">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                Something came up
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Logs the interruption and moves ticked planned tasks to tomorrow.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-light-on-surface-variant">
            <X className="w-5 h-5" />
          </button>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
          <input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What interrupted your day? e.g. Bank flagged client payout"
            className="w-full rounded border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md"
          />

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <label className="font-label text-label-sm text-light-on-surface-variant">
              Started at
              <input
                type="time"
                value={sinceTime}
                onChange={(e) => setSinceTime(e.target.value)}
                className="ml-2 rounded border-light-outline-variant py-1 px-2 font-mono text-mono-sm"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface">
              <input type="checkbox" checked={isDone} onChange={(e) => setIsDone(e.target.checked)} />
              <span>Already sorted</span>
            </label>

            {isDone && (
              <input
                type="time"
                value={untilTime}
                onChange={(e) => setUntilTime(e.target.value)}
                className="rounded border-light-outline-variant py-1 px-2 font-mono text-mono-sm"
              />
            )}

            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Cos2Priority)}
              className="ml-auto rounded border-light-outline-variant py-1 px-2 font-label text-label-sm"
            >
              <option value="P1">P1 Urgent</option>
              <option value="P2">P2</option>
              <option value="P3">P3</option>
            </select>
          </div>

          {openToday.length > 0 && (
            <div className="rounded-md border border-light-outline-variant p-gutter-md max-h-44 overflow-y-auto flex flex-col gap-1.5">
              <p className="font-label text-label-sm text-light-on-surface-variant">
                Push aside planned tasks to tomorrow (optional):
              </p>
              {openToday.map((t) => (
                <label key={t.code} className="flex items-center gap-2 py-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={moveCodes.includes(t.code)}
                    onChange={() => toggleMove(t.code)}
                  />
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">{displayCode(t)}</span>
                  <span className="font-body text-body-sm text-light-on-surface truncate">{t.title}</span>
                </label>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-gutter-lg py-gutter-xs rounded bg-came-up text-white font-label text-label-lg disabled:opacity-60"
            >
              {submitting ? 'Logging...' : 'Log interruption'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { CalendarClock, Check, Clock, FolderKanban, GitBranch, Lock, Pause, Play, ShieldAlert, X } from 'lucide-react';
import {
  COS2_STATE_LABELS,
  type Cos2Me,
  type Cos2Person,
  type Cos2Priority,
  type Cos2ScheduleBucket,
  type Cos2Task,
  type Cos2TaskDetailResponse,
  type Cos2TaskState,
} from '@/types/cos2';
import {
  PriorityBadge,
  StateBadge,
  canEditTask,
  canSetTaskPriority,
  displayCode,
  formatIstTimestamp,
  formatMinutes,
  getScheduleBucket,
} from './Cos2Badges';

interface Cos2TaskDrawerProps {
  me: Cos2Me | undefined;
  detail: Cos2TaskDetailResponse | undefined;
  loading: boolean;
  todayIso: string;
  people: Cos2Person[];
  canSetPriority: boolean;
  onClose: () => void;
  onOpenTask: (code: string) => void;
  onOpenObjective: (objectiveId: number) => void;
  onStart: (code: string) => void;
  onPause: (code: string) => void;
  onComplete: (code: string) => void;
  onCompleteCustom: (task: Cos2Task, completedAtIso: string) => Promise<void>;
  onAddSession: (code: string, payload: { started_at: string; ended_at: string; note?: string }) => Promise<void>;
  onPatchDates: (
    task: Cos2Task,
    payload: { start_date?: string | null; due_date?: string | null; reason?: string }
  ) => Promise<void>;
  onReopen: (code: string) => void;
  onSetState: (code: string, state: Cos2TaskState) => void;
  onSetPriority: (task: Cos2Task, priority: Cos2Priority | null) => void;
  onAckPriority: (code: string) => void;
  onMoveBucket: (task: Cos2Task, bucket: Cos2ScheduleBucket, reason?: string) => void;
  onScheduleSlot: (code: string, day: string | null, start: string | null, end: string | null) => void;
  onHandover: (code: string, toUserId: number, reason: string) => void;
  onBlock: (code: string, reason: string) => void;
  onUnblock: (code: string) => void;
  onAddComment: (code: string, text: string) => Promise<void>;
  onAddChecklist: (code: string, title: string) => Promise<void>;
  onToggleChecklist: (code: string, itemId: number, done: boolean) => Promise<void>;
}

const BUCKETS: Cos2ScheduleBucket[] = ['Today', 'Tomorrow', 'Next Week', 'Someday'];
const STATES: Cos2TaskState[] = ['not_started', 'in_progress', 'paused', 'completed'];

export function Cos2TaskDrawer({
  me,
  detail,
  loading,
  todayIso,
  people,
  canSetPriority,
  onClose,
  onOpenTask,
  onOpenObjective,
  onStart,
  onPause,
  onComplete,
  onCompleteCustom,
  onAddSession,
  onPatchDates,
  onReopen,
  onSetState,
  onSetPriority,
  onAckPriority,
  onMoveBucket,
  onScheduleSlot,
  onHandover,
  onBlock,
  onUnblock,
  onAddComment,
  onAddChecklist,
  onToggleChecklist,
}: Cos2TaskDrawerProps) {
  const [commentText, setCommentText] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [showBlockForm, setShowBlockForm] = useState(false);
  const [handoverTo, setHandoverTo] = useState<string>('');
  const [handoverReason, setHandoverReason] = useState('');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');

  const [startDateInput, setStartDateInput] = useState('');
  const [dueDateInput, setDueDateInput] = useState('');
  const [dueMoveReason, setDueMoveReason] = useState('');

  const [showCustomComplete, setShowCustomComplete] = useState(false);
  const [customDoneDate, setCustomDoneDate] = useState(todayIso);
  const [customDoneTime, setCustomDoneTime] = useState('18:00');

  const [showAddHours, setShowAddHours] = useState(false);
  const [sessionDate, setSessionDate] = useState(todayIso);
  const [sessionStart, setSessionStart] = useState('10:00');
  const [sessionEnd, setSessionEnd] = useState('12:00');
  const [sessionNote, setSessionNote] = useState('');

  const task = detail?.task;

  useEffect(() => {
    if (!task) return;
    setStartDateInput(task.start_date || '');
    setDueDateInput(task.due_date || '');
    setDueMoveReason('');
    setCustomDoneDate(todayIso);
    setSessionDate(todayIso);
    if (task.slot?.start) setSlotStart(task.slot.start);
    if (task.slot?.end) setSlotEnd(task.slot.end);
  }, [task?.code, task?.start_date, task?.due_date, task?.slot?.start, task?.slot?.end, todayIso]);

  if (!detail && !loading) return null;

  const editable = task ? canEditTask(me, task) : false;
  const priorityAllowed = task ? canSetPriority && canSetTaskPriority(me, task) : false;

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !commentText.trim()) return;
    await onAddComment(task.code, commentText.trim());
    setCommentText('');
  };

  const submitChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !checklistText.trim()) return;
    await onAddChecklist(task.code, checklistText.trim());
    setChecklistText('');
  };

  const submitDatesPatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    const dueChanged = (dueDateInput || null) !== (task.due_date || null);
    const startChanged = (startDateInput || null) !== (task.start_date || null);
    if (!dueChanged && !startChanged) return;
    if (dueChanged && task.due_date && dueMoveReason.trim().length < 3) return;
    await onPatchDates(task, {
      start_date: startChanged ? startDateInput || null : undefined,
      due_date: dueChanged ? dueDateInput || null : undefined,
      reason: dueChanged && task.due_date ? dueMoveReason.trim() : undefined,
    });
    setDueMoveReason('');
  };

  const submitCustomComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !customDoneDate || !customDoneTime) return;
    const iso = `${customDoneDate}T${customDoneTime}:00+05:30`;
    await onCompleteCustom(task, iso);
    setShowCustomComplete(false);
  };

  const submitAddHours = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !sessionDate || !sessionStart || !sessionEnd) return;
    await onAddSession(task.code, {
      started_at: `${sessionDate}T${sessionStart}:00+05:30`,
      ended_at: `${sessionDate}T${sessionEnd}:00+05:30`,
      note: sessionNote.trim() || undefined,
    });
    setSessionNote('');
    setShowAddHours(false);
  };

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-light-on-surface/30" />
      <aside
        aria-label="Task details"
        className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-l border-light-outline-variant dark:border-dark-outline-variant flex flex-col"
      >
        {loading || !task ? (
          <div className="p-gutter-xl font-body text-body-md text-light-on-surface-variant">
            Loading task details...
          </div>
        ) : (
          <>
            {/* Header */}
            <header className="p-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant flex items-start justify-between gap-gutter-md shrink-0">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <div className="flex items-center gap-gutter-sm flex-wrap">
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary">
                    {displayCode(task)}
                  </span>
                  {task.dept && (
                    <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm">
                      {task.dept.name}
                    </span>
                  )}
                  {task.objective && (
                    <button
                      type="button"
                      onClick={() => onOpenObjective(task.objective!.id)}
                      className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-light-surface-container-low hover:border-light-primary border border-transparent text-light-primary font-mono text-mono-sm"
                    >
                      <FolderKanban className="w-3 h-3" />
                      {task.objective.code} · {task.objective.title}
                    </button>
                  )}
                </div>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  {task.title}
                </h2>
                {task.parent && (
                  <button
                    type="button"
                    onClick={() => onOpenTask(task.parent!.code)}
                    className="inline-flex items-center gap-1 font-mono text-mono-sm text-light-primary hover:underline text-left"
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    Parent: {task.parent.path_code || task.parent.code} {task.parent.title ? `· ${task.parent.title}` : ''}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close detail view"
                className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            {/* Scrollable Detail Content */}
            <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-lg">
              {/* Badges & Priority Ack */}
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <PriorityBadge priority={task.priority} />
                <StateBadge state={task.state} />
                <span
                  className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                    task.plan_date
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-surface-variant text-light-on-surface-variant'
                  }`}
                >
                  {task.plan_date ? `Scheduled (${task.plan_date})` : 'Not scheduled'}
                </span>
                {task.blocked && (
                  <span className="px-gutter-md py-0.5 rounded-full bg-p1-container text-on-p1-container font-label text-label-lg">
                    Blocked
                  </span>
                )}
                {task.came_up && (
                  <span className="px-gutter-md py-0.5 rounded-full bg-came-up-container text-on-came-up-container font-label text-label-lg">
                    Came up
                  </span>
                )}
                {task.moved && task.moved.count > 0 && (
                  <span className="px-gutter-sm py-0.5 rounded-full bg-paused-container text-on-paused-container font-label text-label-sm">
                    Moved {task.moved.count}x
                  </span>
                )}
                {task.can?.acknowledge && task.priority && !task.priority_info?.acknowledged_at && (
                  <button
                    type="button"
                    onClick={() => onAckPriority(task.code)}
                    className="px-gutter-md py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                  >
                    Got it (Acknowledge {task.priority})
                  </button>
                )}
              </div>

              {/* Read-Only Notice for non-editable team/dept tasks */}
              {!editable && (
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-md flex items-center gap-gutter-sm text-light-on-surface-variant">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span className="font-body text-body-sm">
                    View only — you can read all details, subtasks, updates, and post comments. Editing is restricted to the owner, department lead, or CEO.
                  </span>
                </div>
              )}

              {/* Moved Reason Notice */}
              {task.moved && (task.moved.from || task.moved.reason) && (
                <div className="rounded-md border border-paused/40 bg-paused-container/50 p-gutter-sm text-on-paused-container font-body text-body-sm">
                  <b>Moved {task.moved.count}x:</b> {task.moved.from ? `From ${task.moved.from}` : ''}{' '}
                  {task.moved.reason ? `— ${task.moved.reason}` : ''}
                </div>
              )}

              {/* Blocker Notice */}
              {task.blocked && (
                <div className="rounded-md border border-p1 bg-p1-container p-gutter-md flex items-center justify-between gap-gutter-sm">
                  <div className="text-on-p1-container font-body text-body-sm">
                    <b>Blocked:</b> {task.blocked_reason || 'Stuck'}
                  </div>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => onUnblock(task.code)}
                      className="px-gutter-sm py-1 rounded bg-light-surface-container-lowest text-on-p1-container font-label text-label-sm border border-p1/30"
                    >
                      Unblock
                    </button>
                  )}
                </div>
              )}

              {/* Timer, Complete & Custom Backdated Completion Controls */}
              {editable && (
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap gap-gutter-sm items-center">
                    {task.state !== 'completed' ? (
                      <>
                        {task.running_user_ids.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => onPause(task.code)}
                            className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
                          >
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pause</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onStart(task.code)}
                            className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-lg"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Start</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onComplete(task.code)}
                          className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-success text-on-success font-label text-label-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Done Now</span>
                        </button>
                        {!task.blocked && (
                          <button
                            type="button"
                            onClick={() => setShowBlockForm((v) => !v)}
                            className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded border border-p1 bg-p1-container text-on-p1-container font-label text-label-lg ml-auto"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>I&apos;m stuck</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onReopen(task.code)}
                        className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
                      >
                        Reopen task
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowCustomComplete((v) => !v)}
                      className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-low text-light-primary font-label text-label-sm"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>{task.state === 'completed' ? 'Edit completion date/time' : 'Completed earlier?'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAddHours((v) => !v)}
                      className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-low text-light-primary font-label text-label-sm"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>+ Log hours</span>
                    </button>
                  </div>

                  {/* Backdated / Custom Completion Timestamp Form */}
                  {showCustomComplete && (
                    <form
                      onSubmit={(e) => void submitCustomComplete(e)}
                      className="p-gutter-md rounded-md border border-light-primary/40 bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-gutter-xs"
                    >
                      <p className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                        Set custom completion date &amp; time (IST)
                      </p>
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <input
                          type="date"
                          required
                          max={todayIso}
                          value={customDoneDate}
                          onChange={(e) => setCustomDoneDate(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                        />
                        <input
                          type="time"
                          required
                          value={customDoneTime}
                          onChange={(e) => setCustomDoneTime(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1 rounded bg-success text-on-success font-label text-label-sm"
                        >
                          Save completion time
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Manual Work Hours / Past Session Form */}
                  {showAddHours && (
                    <form
                      onSubmit={(e) => void submitAddHours(e)}
                      className="p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-gutter-xs"
                    >
                      <p className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface">
                        Log work hours spent (IST)
                      </p>
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <input
                          type="date"
                          required
                          max={todayIso}
                          value={sessionDate}
                          onChange={(e) => setSessionDate(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                        />
                        <input
                          type="time"
                          required
                          value={sessionStart}
                          onChange={(e) => setSessionStart(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                        />
                        <span className="font-body text-body-sm">to</span>
                        <input
                          type="time"
                          required
                          value={sessionEnd}
                          onChange={(e) => setSessionEnd(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                        />
                      </div>
                      <div className="flex items-center gap-gutter-xs">
                        <input
                          type="text"
                          value={sessionNote}
                          onChange={(e) => setSessionNote(e.target.value)}
                          placeholder="Optional note (e.g. finished last Friday)"
                          className="flex-1 rounded border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1 font-body text-body-sm"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                        >
                          Add hours
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {editable && showBlockForm && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (blockReason.trim().length < 3) return;
                    onBlock(task.code, blockReason.trim());
                    setShowBlockForm(false);
                    setBlockReason('');
                  }}
                  className="p-gutter-md rounded-md border border-p1 bg-p1-container flex flex-col gap-gutter-sm"
                >
                  <label className="font-label text-label-sm text-on-p1-container">
                    What is blocking you? (Shown to Team &amp; CEO)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="e.g. Waiting on bank OAuth credentials"
                    className="rounded border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-body text-body-md"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowBlockForm(false)} className="font-label text-label-sm px-2 py-1">
                      Cancel
                    </button>
                    <button type="submit" className="px-3 py-1 rounded bg-p1 text-on-p1 font-label text-label-sm">
                      Flag Blocked
                    </button>
                  </div>
                </form>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-gutter-md p-gutter-md rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                <div>
                  <p className="font-label text-label-sm text-light-on-surface-variant">Owner</p>
                  <p className="font-body text-body-md font-medium text-light-on-surface dark:text-dark-on-surface">
                    {task.owner?.name || 'Unassigned'}
                  </p>
                </div>

                <div>
                  <p className="font-label text-label-sm text-light-on-surface-variant">Total Hours Taken</p>
                  <p className="font-mono text-mono-md text-light-primary tabular-nums">
                    {formatMinutes(task.taken_minutes)}
                    {task.estimate_minutes != null ? ` / Est ${formatMinutes(task.estimate_minutes)}` : ''}
                  </p>
                </div>

                <div>
                  <p className="font-label text-label-sm text-light-on-surface-variant">Status</p>
                  {editable ? (
                    <select
                      value={task.state}
                      onChange={(e) => onSetState(task.code, e.target.value as Cos2TaskState)}
                      className="mt-1 w-full rounded border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high font-label text-label-lg py-1 px-2"
                    >
                      {STATES.map((s) => (
                        <option key={s} value={s}>
                          {COS2_STATE_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="mt-1">
                      <StateBadge state={task.state} />
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-label text-label-sm text-light-on-surface-variant">Schedule Bucket</p>
                  {editable ? (
                    <select
                      value={getScheduleBucket(task.plan_date, todayIso)}
                      onChange={(e) => onMoveBucket(task, e.target.value as Cos2ScheduleBucket)}
                      className="mt-1 w-full rounded border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high font-label text-label-lg py-1 px-2"
                    >
                      {BUCKETS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="mt-1 font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                      {getScheduleBucket(task.plan_date, todayIso)}
                    </p>
                  )}
                </div>

                {priorityAllowed && (
                  <div className="col-span-2">
                    <p className="font-label text-label-sm text-light-on-surface-variant mb-1">Priority</p>
                    <div className="flex gap-1.5">
                      {(['P1', 'P2', 'P3'] as Cos2Priority[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => onSetPriority(task, task.priority === p ? null : p)}
                          className={`px-3 py-1 rounded-full border font-label text-label-sm ${
                            task.priority === p
                              ? 'border-light-primary bg-light-primary text-light-on-primary'
                              : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Start Date, Deadline / Due Date & Move Due Date */}
              <div className="flex flex-col gap-gutter-xs p-gutter-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
                <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Start, Deadline &amp; Completion (IST)
                </h3>
                <div className="grid grid-cols-2 gap-gutter-xs font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  <span>Start date: {task.start_date || '—'}</span>
                  <span>Due date: {task.due_date || '—'}</span>
                  <span>Created: {formatIstTimestamp(task.created_at)}</span>
                  <span>Updated: {formatIstTimestamp(task.updated_at)}</span>
                  <span className="col-span-2 text-on-success-container">
                    Actual completed: {task.completed_at ? formatIstTimestamp(task.completed_at) : 'Not completed yet'}
                  </span>
                </div>

                {editable && (
                  <form onSubmit={(e) => void submitDatesPatch(e)} className="pt-gutter-xs border-t border-light-outline-variant/60 flex flex-col gap-gutter-xs">
                    <div className="grid grid-cols-2 gap-gutter-xs">
                      <label className="flex flex-col gap-0.5 font-label text-label-sm text-light-on-surface-variant">
                        Start date
                        <input
                          type="date"
                          value={startDateInput}
                          onChange={(e) => setStartDateInput(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm text-light-on-surface"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 font-label text-label-sm text-light-on-surface-variant">
                        {task.due_date ? 'Move due date' : 'Set due date'}
                        <input
                          type="date"
                          value={dueDateInput}
                          onChange={(e) => setDueDateInput(e.target.value)}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm text-light-on-surface"
                        />
                      </label>
                    </div>
                    {(dueDateInput || null) !== (task.due_date || null) && task.due_date && (
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={dueMoveReason}
                        onChange={(e) => setDueMoveReason(e.target.value)}
                        placeholder="Short reason for moving due date..."
                        className="rounded border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1 font-body text-body-sm"
                      />
                    )}
                    {((dueDateInput || null) !== (task.due_date || null) ||
                      (startDateInput || null) !== (task.start_date || null)) && (
                      <button
                        type="submit"
                        className="self-end px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                      >
                        Save dates
                      </button>
                    )}
                  </form>
                )}
              </div>

              {/* Time Slot Planner (09:00–19:00) */}
              {editable ? (
                <div className="p-gutter-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs">
                  <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    Time Block ({task.slot ? `${task.slot.start}–${task.slot.end || ''}` : 'Off the clock'})
                  </h3>
                  <div className="flex items-center gap-gutter-xs flex-wrap">
                    <input
                      type="time"
                      value={slotStart}
                      onChange={(e) => setSlotStart(e.target.value)}
                      className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                    />
                    <span className="font-body text-body-sm">to</span>
                    <input
                      type="time"
                      value={slotEnd}
                      onChange={(e) => setSlotEnd(e.target.value)}
                      className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-mono text-mono-sm"
                    />
                    <button
                      type="button"
                      onClick={() => onScheduleSlot(task.code, task.plan_date || todayIso, slotStart, slotEnd)}
                      className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm"
                    >
                      Set slot
                    </button>
                    {task.slot && (
                      <button
                        type="button"
                        onClick={() => onScheduleSlot(task.code, task.plan_date || todayIso, null, null)}
                        className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                task.slot && (
                  <div className="p-gutter-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
                    <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Scheduled Time Block
                    </h3>
                    <p className="font-mono text-mono-md text-light-primary mt-1">
                      {task.slot.start}–{task.slot.end || ''}
                    </p>
                  </div>
                )
              )}

              {/* Subtasks */}
              {(detail?.subtasks.length || 0) > 0 && (
                <div>
                  <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-gutter-xs">
                    Subtasks ({detail?.subtasks.length})
                  </h3>
                  <div className="flex flex-col gap-1.5">
                    {detail?.subtasks.map((sub) => (
                      <button
                        key={sub.code}
                        type="button"
                        onClick={() => onOpenTask(sub.code)}
                        className="w-full text-left p-gutter-sm rounded border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low/50 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-mono-sm text-light-primary">{displayCode(sub)}</span>
                        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface flex-1 truncate">
                          {sub.title}
                        </span>
                        <StateBadge state={sub.state} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Work Sessions Breakdown */}
              {(detail?.sessions.length || 0) > 0 && (
                <div>
                  <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-gutter-xs">
                    Work Sessions ({detail?.sessions.length})
                  </h3>
                  <div className="flex flex-col gap-1">
                    {detail?.sessions.slice(0, 10).map((s) => (
                      <div
                        key={s.id}
                        className="p-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-sm text-light-on-surface-variant"
                      >
                        {s.user_name} · {formatIstTimestamp(s.started_at)} → {s.ended_at ? formatIstTimestamp(s.ended_at) : 'Running'} ({s.source})
                        {s.note ? ` · ${s.note}` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Handover */}
              {editable && people.length > 0 && task.state !== 'completed' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!handoverTo || handoverReason.trim().length < 3) return;
                    onHandover(task.code, Number(handoverTo), handoverReason.trim());
                    setHandoverReason('');
                  }}
                  className="p-gutter-md rounded-md border border-light-outline-variant flex flex-col gap-gutter-xs"
                >
                  <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant">Hand Over Task</h3>
                  <div className="flex gap-gutter-xs">
                    <select
                      value={handoverTo}
                      onChange={(e) => setHandoverTo(e.target.value)}
                      className="rounded border-light-outline-variant bg-light-surface-container-lowest py-1 px-2 font-body text-body-sm flex-1"
                    >
                      <option value="">Select teammate...</option>
                      {people
                        .filter((p) => p.can_assign && p.id !== task.owner?.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm"
                    >
                      Hand over
                    </button>
                  </div>
                  {handoverTo && (
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={handoverReason}
                      onChange={(e) => setHandoverReason(e.target.value)}
                      placeholder="Short reason for handing over..."
                      className="rounded border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-body text-body-sm"
                    />
                  )}
                </form>
              )}

              {/* Checklist */}
              <div>
                <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-gutter-xs">
                  Checklist ({detail?.checklist.filter((c) => c.done).length || 0}/{detail?.checklist.length || 0})
                </h3>
                <div className="flex flex-col gap-1">
                  {detail?.checklist.map((item) => (
                    <label key={item.id} className={`flex items-center gap-2 py-1 ${editable ? 'cursor-pointer' : ''}`}>
                      <input
                        type="checkbox"
                        disabled={!editable}
                        checked={item.done}
                        onChange={(e) => void onToggleChecklist(task.code, item.id, e.target.checked)}
                        className="rounded border-light-outline-variant text-light-primary disabled:opacity-60"
                      />
                      <span
                        className={`font-body text-body-sm ${
                          item.done ? 'line-through text-light-on-surface-variant' : 'text-light-on-surface dark:text-dark-on-surface'
                        }`}
                      >
                        {item.title}
                      </span>
                    </label>
                  ))}
                  {editable && (
                    <form onSubmit={(e) => void submitChecklist(e)} className="flex gap-2 mt-1">
                      <input
                        type="text"
                        value={checklistText}
                        onChange={(e) => setChecklistText(e.target.value)}
                        placeholder="Add checklist step..."
                        className="flex-1 rounded border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1 font-body text-body-sm"
                      />
                      <button type="submit" className="px-2.5 py-1 rounded bg-light-surface-container text-light-primary font-label text-label-sm">
                        Add
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Description / Notes */}
              {task.description && (
                <div>
                  <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-gutter-xs">Notes</h3>
                  <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap">
                    {task.description}
                  </p>
                </div>
              )}

              {/* Updates, Follow-ups & Full Event History */}
              <div>
                <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-gutter-xs">
                  Updates, Follow-ups &amp; History ({detail?.comments.length || 0})
                </h3>
                <div className="flex flex-col gap-gutter-xs">
                  {detail?.comments.map((c) => (
                    <div key={c.id} className="p-gutter-sm rounded bg-light-surface-container-low dark:bg-dark-surface-container">
                      <p className="font-label text-label-sm text-light-on-surface-variant">
                        {c.user_name} · {formatIstTimestamp(c.created_at)}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface mt-0.5">
                        {c.text}
                      </p>
                    </div>
                  ))}
                  {detail?.history.slice(0, 20).map((ev) => (
                    <div key={`ev-${ev.id}`} className="font-mono text-mono-sm text-light-on-surface-variant px-2 py-1">
                      {formatIstTimestamp(ev.at)} · {ev.actor_name || 'System'} · {ev.type}
                    </div>
                  ))}
                  {detail?.history_before_2_0.slice(0, 20).map((h, idx) => (
                    <div key={`leg-${idx}`} className="font-mono text-mono-sm text-light-on-surface-variant px-2 py-1">
                      {formatIstTimestamp(h.created_at)} · {h.actor_name || 'System'} · {h.action}
                      {h.description ? ` — ${h.description}` : ''}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Comment / Follow-up Composer */}
            <form
              onSubmit={(e) => void submitComment(e)}
              className="p-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex gap-gutter-sm shrink-0"
            >
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Post an update or follow-up..."
                className="flex-1 rounded border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 font-body text-body-md"
              />
              <button
                type="submit"
                className="px-gutter-md py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
              >
                Send
              </button>
            </form>
          </>
        )}
      </aside>
    </>
  );
}

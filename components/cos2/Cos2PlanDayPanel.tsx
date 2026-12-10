'use client';

import React, { useMemo, useState } from 'react';
import { CalendarRange, Check, Clock, Columns3, Lock, Pause, Play, X } from 'lucide-react';
import type { Cos2Me, Cos2ScheduleBucket, Cos2SessionBrief, Cos2Task } from '@/types/cos2';
import {
  DAY_PLAN_HOURS,
  PriorityBadge,
  StateBadge,
  canEditTask,
  displayCode,
  formatIstTimestamp,
  formatMinutes,
  formatShortDay,
  getMonToSatDates,
  getScheduleBucket,
  nextHourSlot,
  slotMatchesHour,
} from './Cos2Badges';

export type PlanSubView = 'buckets' | 'today-hours' | 'weekly-hours';

interface Cos2PlanDayPanelProps {
  me: Cos2Me | undefined;
  tasks: Cos2Task[];
  todayIso: string;
  forgottenTimers: Cos2SessionBrief[];
  onOpenTask: (code: string) => void;
  onStartTask: (code: string) => void;
  onPauseTask: (code: string) => void;
  onCompleteTask: (code: string) => void;
  onMoveBucket: (task: Cos2Task, target: Cos2ScheduleBucket, reason?: string) => Promise<void>;
  onScheduleSlot: (
    task: Cos2Task,
    date: string | null,
    start: string | null,
    end: string | null,
    reason?: string
  ) => Promise<void>;
}

const BUCKETS: Cos2ScheduleBucket[] = ['Today', 'Tomorrow', 'Next Week', 'Someday'];

export function Cos2PlanDayPanel({
  me,
  tasks,
  todayIso,
  forgottenTimers,
  onOpenTask,
  onStartTask,
  onPauseTask,
  onCompleteTask,
  onMoveBucket,
  onScheduleSlot,
}: Cos2PlanDayPanelProps) {
  const [subView, setSubView] = useState<PlanSubView>('buckets');
  const [draggedCode, setDraggedCode] = useState<string | null>(null);
  const [movePrompt, setMovePrompt] = useState<{ task: Cos2Task; target: Cos2ScheduleBucket } | null>(null);
  const [moveReason, setMoveReason] = useState('');

  const monToSatDates = useMemo(() => getMonToSatDates(todayIso), [todayIso]);

  const somedayTasks = useMemo(
    () => tasks.filter((t) => getScheduleBucket(t.plan_date, todayIso) === 'Someday'),
    [tasks, todayIso]
  );

  const todayTasks = useMemo(
    () => tasks.filter((t) => getScheduleBucket(t.plan_date, todayIso) === 'Today'),
    [tasks, todayIso]
  );

  const unslottedTodayTasks = useMemo(
    () => todayTasks.filter((t) => !t.slot?.start),
    [todayTasks]
  );

  const handleDropBucket = async (target: Cos2ScheduleBucket) => {
    if (!draggedCode) return;
    const task = tasks.find((t) => t.code === draggedCode);
    setDraggedCode(null);
    if (!task || !canEditTask(me, task)) return;
    const current = getScheduleBucket(task.plan_date, todayIso);
    if (current === target) return;

    if (current === 'Today' && target !== 'Today' && task.state !== 'completed') {
      setMovePrompt({ task, target });
      setMoveReason('');
      return;
    }
    await onMoveBucket(task, target);
  };

  const handleDropHourCell = async (dateIso: string, hour: string | null) => {
    if (!draggedCode) return;
    const task = tasks.find((t) => t.code === draggedCode);
    setDraggedCode(null);
    if (!task || !canEditTask(me, task)) return;
    if (hour) {
      await onScheduleSlot(task, dateIso, hour, nextHourSlot(hour));
    } else {
      await onScheduleSlot(task, dateIso, null, null);
    }
  };

  const confirmMoveWithReason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movePrompt) return;
    const reason = moveReason.trim();
    if (reason.length < 3) return;
    await onMoveBucket(movePrompt.task, movePrompt.target, reason);
    setMovePrompt(null);
    setMoveReason('');
  };

  const renderActionButtons = (t: Cos2Task, editable: boolean) => {
    const isRunning = t.running_user_ids.length > 0;
    if (!editable) {
      return (
        <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-container-high text-light-on-surface-variant font-label text-label-sm">
          <Lock className="w-3 h-3" />
          Read only
        </span>
      );
    }

    return (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {t.state !== 'completed' && (
          <>
            <button
              type="button"
              onClick={() => (isRunning ? onPauseTask(t.code) : onStartTask(t.code))}
              title={isRunning ? 'Pause timer' : 'Start working'}
              className={`w-7 h-7 rounded-full flex items-center justify-center border ${
                isRunning
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary'
              }`}
            >
              {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onCompleteTask(t.code)}
              title="Mark completed"
              className="w-7 h-7 rounded-full flex items-center justify-center border border-light-outline-variant text-light-on-surface-variant hover:border-success hover:text-success"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => onOpenTask(t.code)}
          className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline ml-1"
        >
          Details
        </button>
      </div>
    );
  };

  return (
    <section aria-label="Plan My Day schedule" className="flex flex-col gap-gutter-md">
      {/* Forgotten timer banner (Rule 8: never auto-close open sessions) */}
      {forgottenTimers.length > 0 && (
        <div className="rounded-md border border-paused bg-paused-container p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm text-on-paused-container">
            <Clock className="w-4 h-4 shrink-0" />
            <span className="font-body text-body-md">
              Timer still running from earlier on <b>{forgottenTimers[0].task_path_code || forgottenTimers[0].task_code}</b> (
              {forgottenTimers[0].task_title}).
            </span>
          </div>
          <div className="flex items-center gap-gutter-xs">
            <button
              type="button"
              onClick={() => onPauseTask(forgottenTimers[0].task_code)}
              className="px-gutter-md py-gutter-xs rounded bg-light-surface-container-lowest text-on-paused-container font-label text-label-sm border border-paused"
            >
              Pause now
            </button>
            <button
              type="button"
              onClick={() => onOpenTask(forgottenTimers[0].task_code)}
              className="px-gutter-md py-gutter-xs rounded bg-paused text-on-paused font-label text-label-sm"
            >
              Fix time
            </button>
          </div>
        </div>
      )}

      {/* Move-from-Today Reason Dialog */}
      {movePrompt && (
        <form
          onSubmit={(e) => void confirmMoveWithReason(e)}
          className="rounded-md border border-came-up bg-came-up-container p-gutter-md flex flex-wrap items-center gap-gutter-sm"
        >
          <span className="font-label text-label-lg text-on-came-up-container">
            Moving <b>{displayCode(movePrompt.task)}</b> to {movePrompt.target} — short reason:
          </span>
          <input
            type="text"
            required
            minLength={3}
            autoFocus
            value={moveReason}
            onChange={(e) => setMoveReason(e.target.value)}
            placeholder="e.g. Waiting on bank confirmation"
            className="flex-1 min-w-[220px] rounded border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md py-1.5 px-3"
          />
          <button
            type="submit"
            className="px-gutter-md py-gutter-xs rounded bg-came-up text-white font-label text-label-lg"
          >
            Move
          </button>
          <button
            type="button"
            onClick={() => setMovePrompt(null)}
            className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Header + Sub-View Switcher (Buckets | Today Hour-wise | Weekly Hours) */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Plan My Day
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {subView === 'buckets'
              ? 'Click Today to open hour-wise timings, or drag cards between buckets.'
              : subView === 'today-hours'
                ? 'Hour-by-hour Today schedule (09:00–19:00 IST). Drag or pick a slot to time-block.'
                : 'Weekly time-blocked schedule (Mon–Sun) with hour timings on the left.'}
          </p>
        </div>

        <div className="flex items-center gap-gutter-xs bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-xs rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={() => setSubView('buckets')}
            className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded font-label text-label-sm ${
              subView === 'buckets'
                ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>Buckets</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('today-hours')}
            className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded font-label text-label-sm ${
              subView === 'today-hours'
                ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Today (Hours)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('weekly-hours')}
            className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded font-label text-label-sm ${
              subView === 'weekly-hours'
                ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" />
            <span>Weekly (Hours)</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: BUCKETS */}
      {subView === 'buckets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-start">
          {BUCKETS.map((bucket) => {
            const items = tasks.filter((t) => getScheduleBucket(t.plan_date, todayIso) === bucket);
            return (
              <div
                key={bucket}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void handleDropBucket(bucket)}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-gutter-md flex flex-col gap-gutter-sm min-h-[180px]"
              >
                <div className="flex items-center justify-between pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                  {bucket === 'Today' ? (
                    <button
                      type="button"
                      onClick={() => setSubView('today-hours')}
                      title="Open Today hour-wise schedule"
                      className="inline-flex items-center gap-1.5 font-title text-title-md text-light-primary dark:text-dark-primary hover:underline"
                    >
                      <span>{bucket}</span>
                      <span className="px-1.5 py-0.5 rounded bg-light-surface-container text-light-primary font-label text-label-sm">
                        Hours →
                      </span>
                    </button>
                  ) : (
                    <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {bucket}
                    </h3>
                  )}
                  <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono text-mono-sm tabular-nums">
                    {items.length}
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-sm">
                  {items.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-md text-center">
                      No items in {bucket}
                    </p>
                  ) : (
                    items.map((t) => {
                      const editable = canEditTask(me, t);
                      return (
                        <article
                          key={t.code}
                          draggable={editable}
                          onDragStart={() => editable && setDraggedCode(t.code)}
                          onClick={() => onOpenTask(t.code)}
                          className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md hover:border-light-primary transition-colors cursor-pointer flex flex-col gap-gutter-sm"
                        >
                          <header className="flex items-center justify-between gap-gutter-xs">
                            <span className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {displayCode(t)}
                            </span>
                            <div className="flex items-center gap-gutter-xs flex-wrap justify-end">
                              {t.came_up && (
                                <span className="px-gutter-sm py-0.5 rounded-full bg-came-up-container text-on-came-up-container font-label text-label-sm">
                                  Came up
                                </span>
                              )}
                              {t.blocked && (
                                <span className="px-gutter-sm py-0.5 rounded-full bg-p1-container text-on-p1-container font-label text-label-sm">
                                  Blocked
                                </span>
                              )}
                              <PriorityBadge priority={t.priority} />
                            </div>
                          </header>

                          <p
                            className={`font-body text-body-md text-light-on-surface dark:text-dark-on-surface ${
                              t.state === 'completed' ? 'line-through opacity-65' : ''
                            }`}
                          >
                            {t.title}
                          </p>

                          <div className="flex items-center justify-between gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            <span className="font-body text-body-sm truncate">
                              {t.owner?.name || 'Unassigned'}
                              {t.dept ? ` · ${t.dept.name}` : ''}
                            </span>
                            <StateBadge state={t.state} />
                          </div>

                          {t.slot && (
                            <div className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                              Slot: {t.slot.start}
                              {t.slot.end ? `–${t.slot.end}` : ''}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-gutter-xs pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                              {t.taken_minutes > 0 ? formatMinutes(t.taken_minutes) : formatIstTimestamp(t.updated_at)}
                            </span>
                            {renderActionButtons(t, editable)}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 2: TODAY HOUR-WISE (09:00–19:00 on left) */}
      {subView === 'today-hours' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-start">
          {/* Hour-wise Schedule Column */}
          <div className="xl:col-span-8 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden">
            <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Today Timeline · {todayIso} (IST)
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {todayTasks.filter((t) => Boolean(t.slot?.start)).length} slotted / {todayTasks.length} today
              </span>
            </div>

            <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {DAY_PLAN_HOURS.map((hour) => {
                const slotted = todayTasks.filter((t) => slotMatchesHour(t.slot?.start, hour));
                return (
                  <div
                    key={hour}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => void handleDropHourCell(todayIso, hour)}
                    className="flex items-stretch min-h-[58px] hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-low/40 transition-colors"
                  >
                    <div className="w-24 sm:w-28 shrink-0 px-gutter-md py-gutter-sm border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low flex flex-col justify-center">
                      <span className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                        {hour}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        –{nextHourSlot(hour)}
                      </span>
                    </div>

                    <div className="flex-1 p-gutter-sm flex flex-wrap items-center gap-gutter-xs">
                      {slotted.length === 0 ? (
                        <span className="font-body text-body-sm text-light-on-surface-variant/60 px-gutter-xs">
                          Open slot — drag a task here
                        </span>
                      ) : (
                        slotted.map((t) => {
                          const editable = canEditTask(me, t);
                          return (
                            <div
                              key={t.code}
                              draggable={editable}
                              onDragStart={() => editable && setDraggedCode(t.code)}
                              onClick={() => onOpenTask(t.code)}
                              className="flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-md border border-light-primary/40 bg-light-surface-container dark:bg-dark-surface-container-high cursor-pointer hover:border-light-primary max-w-full"
                            >
                              <PriorityBadge priority={t.priority} />
                              <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                                {displayCode(t)}
                              </span>
                              <span
                                className={`font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate max-w-[240px] ${
                                  t.state === 'completed' ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {t.title}
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant">
                                · {t.owner?.name || 'Unassigned'}
                              </span>
                              <StateBadge state={t.state} />
                              {editable ? (
                                <button
                                  type="button"
                                  title="Take off the clock"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void onScheduleSlot(t, todayIso, null, null);
                                  }}
                                  className="p-0.5 rounded text-light-on-surface-variant hover:text-p1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <Lock className="w-3 h-3 text-light-on-surface-variant shrink-0" />
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Unslotted Today Tasks Tray */}
          <aside className="xl:col-span-4 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between pb-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
              <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                To Schedule Today
              </h3>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-mono-sm tabular-nums">
                {unslottedTodayTasks.length}
              </span>
            </div>

            {unslottedTodayTasks.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant py-gutter-md text-center">
                All Today tasks are slotted on your clock.
              </p>
            ) : (
              unslottedTodayTasks.map((t) => {
                const editable = canEditTask(me, t);
                return (
                  <article
                    key={t.code}
                    draggable={editable}
                    onDragStart={() => editable && setDraggedCode(t.code)}
                    onClick={() => onOpenTask(t.code)}
                    className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-sm flex flex-col gap-gutter-xs cursor-pointer hover:border-light-primary"
                  >
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">{displayCode(t)}</span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                    <p className="font-body text-body-sm font-medium text-light-on-surface dark:text-dark-on-surface">
                      {t.title}
                    </p>
                    <div className="flex items-center justify-between gap-gutter-xs" onClick={(e) => e.stopPropagation()}>
                      <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {t.owner?.name || 'Unassigned'}
                      </span>
                      {editable ? (
                        <select
                          aria-label={`Assign hour slot for ${displayCode(t)}`}
                          value=""
                          onChange={(e) => {
                            const h = e.target.value;
                            if (h) void onScheduleSlot(t, todayIso, h, nextHourSlot(h));
                          }}
                          className="rounded border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high font-label text-label-sm py-0.5 px-2"
                        >
                          <option value="">+ Pick hour</option>
                          {DAY_PLAN_HOURS.map((h) => (
                            <option key={h} value={h}>
                              {h}–{nextHourSlot(h)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
                          <Lock className="w-3 h-3" /> Read only
                        </span>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </aside>
        </div>
      )}

      {/* VIEW 3: WEEKLY HOUR-WISE GRID (Hours on Left, Mon-Sat + Someday across Top) */}
      {subView === 'weekly-hours' && (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-x-auto">
          <div className="min-w-[980px] flex items-stretch">
            {/* Left + Mon..Sat Hour Matrix */}
            <div className="flex-1 min-w-0 border-r border-light-outline-variant dark:border-dark-outline-variant">
              {/* Top Day Headers (Mon-Sat, no Sun) */}
              <div className="grid grid-cols-[88px_repeat(6,minmax(0,1fr))] bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="px-gutter-sm py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant border-r border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center">
                  Time (IST)
                </div>
                {monToSatDates.map((dIso) => {
                  const { weekday, dayLabel } = formatShortDay(dIso);
                  const isToday = dIso === todayIso;
                  return (
                    <div
                      key={dIso}
                      className={`px-gutter-sm py-gutter-sm border-r last:border-r-0 border-light-outline-variant dark:border-dark-outline-variant text-center ${
                        isToday ? 'bg-light-surface-container text-light-primary dark:text-dark-primary' : ''
                      }`}
                    >
                      <p className="font-label text-label-sm uppercase">{weekday}</p>
                      <p className="font-mono text-mono-sm tabular-nums">{dayLabel}</p>
                    </div>
                  );
                })}
              </div>

              {/* Any-time / Unslotted Day Row */}
              <div className="grid grid-cols-[88px_repeat(6,minmax(0,1fr))] border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container-low/40">
                <div className="px-gutter-xs py-gutter-sm border-r border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant flex items-center justify-center text-center">
                  Day plan
                </div>
                {monToSatDates.map((dIso) => {
                  const dayUnslotted = tasks.filter((t) => t.plan_date === dIso && !t.slot?.start);
                  return (
                    <div
                      key={`any-${dIso}`}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => void handleDropHourCell(dIso, null)}
                      className="p-1.5 border-r last:border-r-0 border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1 min-h-[52px]"
                    >
                      {dayUnslotted.map((t) => {
                        const editable = canEditTask(me, t);
                        return (
                          <button
                            key={t.code}
                            type="button"
                            draggable={editable}
                            onDragStart={() => editable && setDraggedCode(t.code)}
                            onClick={() => onOpenTask(t.code)}
                            className="text-left px-1.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container hover:border-light-primary text-xs flex items-center justify-between gap-1"
                          >
                            <span className="font-body text-body-sm truncate">{t.title}</span>
                            {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {/* Hour Rows (09:00 - 19:00) */}
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {DAY_PLAN_HOURS.map((hour) => (
                  <div key={`wk-${hour}`} className="grid grid-cols-[88px_repeat(6,minmax(0,1fr))] min-h-[52px]">
                    <div className="px-gutter-sm py-gutter-xs border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low font-mono text-mono-sm text-light-on-surface-variant tabular-nums flex items-center justify-center">
                      {hour}
                    </div>
                    {monToSatDates.map((dIso) => {
                      const cellTasks = tasks.filter(
                        (t) => t.plan_date === dIso && slotMatchesHour(t.slot?.start, hour)
                      );
                      return (
                        <div
                          key={`${dIso}-${hour}`}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => void handleDropHourCell(dIso, hour)}
                          className="p-1 border-r last:border-r-0 border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1 hover:bg-light-surface-container-low/50"
                        >
                          {cellTasks.map((t) => {
                            const editable = canEditTask(me, t);
                            return (
                              <button
                                key={t.code}
                                type="button"
                                draggable={editable}
                                onDragStart={() => editable && setDraggedCode(t.code)}
                                onClick={() => onOpenTask(t.code)}
                                className="text-left px-1.5 py-1 rounded border border-light-primary/40 bg-light-surface-container dark:bg-dark-surface-container-high hover:border-light-primary flex flex-col gap-0.5"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-mono-sm text-light-primary">{displayCode(t)}</span>
                                  <PriorityBadge priority={t.priority} />
                                </div>
                                <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">
                                  {t.title}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Right Drop Column: SOMEDAY (replaces Sun for direct drag-to-Someday) */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => void handleDropBucket('Someday')}
              className="w-56 shrink-0 bg-light-surface-container-low/60 dark:bg-dark-surface-container-low flex flex-col"
            >
              <div className="px-gutter-sm py-gutter-sm bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant text-center">
                <p className="font-label text-label-sm uppercase text-light-primary">Someday</p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {somedayTasks.length} · Drop here
                </p>
              </div>

              <div className="flex-1 p-gutter-xs flex flex-col gap-1.5">
                {somedayTasks.length === 0 ? (
                  <div className="flex-1 min-h-[120px] rounded border border-dashed border-light-outline-variant flex items-center justify-center p-gutter-sm text-center">
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Drag any task here to move it to Someday
                    </span>
                  </div>
                ) : (
                  somedayTasks.map((t) => {
                    const editable = canEditTask(me, t);
                    return (
                      <button
                        key={t.code}
                        type="button"
                        draggable={editable}
                        onDragStart={() => editable && setDraggedCode(t.code)}
                        onClick={() => onOpenTask(t.code)}
                        className="text-left p-2 rounded border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container hover:border-light-primary flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            {displayCode(t)}
                          </span>
                          <div className="flex items-center gap-1">
                            {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant" />}
                            <PriorityBadge priority={t.priority} />
                          </div>
                        </div>
                        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface line-clamp-2">
                          {t.title}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

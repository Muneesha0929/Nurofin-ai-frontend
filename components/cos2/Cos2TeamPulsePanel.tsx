'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Lock, Zap } from 'lucide-react';
import type {
  Cos2CalendarResponse,
  Cos2Me,
  Cos2TeamPersonToday,
  Cos2TeamTodayResponse,
} from '@/types/cos2';
import {
  CALENDAR_HOURS,
  PriorityBadge,
  canEditTask,
  displayCode,
  formatMinutes,
  formatShortDay,
  getWeekDates,
  slotMatchesHour,
} from './Cos2Badges';

interface Cos2TeamPulsePanelProps {
  mode: 'team' | 'calendar';
  me: Cos2Me | undefined;
  teamToday: Cos2TeamTodayResponse | undefined;
  calendar: Cos2CalendarResponse | undefined;
  calView: 'day' | 'week' | 'month';
  onChangeCalView: (v: 'day' | 'week' | 'month') => void;
  calendarScope: 'role' | 'all';
  onChangeCalendarScope: (s: 'role' | 'all') => void;
  selectedEmployeeId: number | 'ALL';
  selectedDeptId: number | 'ALL';
  onSelectPerson: (userId: number) => void;
  onOpenTask: (code: string) => void;
}

function stripRangePercent(startedAt: string, endedAt: string | null, todayIso: string): { left: number; width: number } {
  const dayStart = new Date(`${todayIso}T08:00:00+05:30`).getTime();
  const dayEnd = new Date(`${todayIso}T21:00:00+05:30`).getTime();
  const total = dayEnd - dayStart;
  const startMs = Math.max(dayStart, new Date(startedAt).getTime());
  const endMs = Math.min(dayEnd, endedAt ? new Date(endedAt).getTime() : Date.now());
  if (endMs <= startMs || total <= 0) return { left: 0, width: 0 };
  return {
    left: ((startMs - dayStart) / total) * 100,
    width: Math.max(1.2, ((endMs - startMs) / total) * 100),
  };
}

function sessionTimeIst(iso: string): string {
  const normalized = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '09:00';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

export function Cos2TeamPulsePanel({
  mode,
  me,
  teamToday,
  calendar,
  calView,
  onChangeCalView,
  calendarScope,
  onChangeCalendarScope,
  selectedEmployeeId,
  selectedDeptId,
  onSelectPerson,
  onOpenTask,
}: Cos2TeamPulsePanelProps) {
  const [onlyBlocked, setOnlyBlocked] = useState(false);

  const calPeople = useMemo(
    () =>
      (calendar?.people || []).filter((p) => {
        if (selectedEmployeeId !== 'ALL' && p.id !== selectedEmployeeId) return false;
        if (selectedDeptId !== 'ALL' && !p.dept_ids.includes(selectedDeptId)) return false;
        return true;
      }),
    [calendar?.people, selectedEmployeeId, selectedDeptId]
  );

  const weekDates = useMemo(
    () => getWeekDates(calendar?.from || me?.today || new Date().toISOString().slice(0, 10)),
    [calendar?.from, me?.today]
  );

  if (mode === 'calendar') {
    const visiblePlanned = (calendar?.planned || []).filter((t) => {
      if (selectedEmployeeId !== 'ALL' && t.owner?.id !== selectedEmployeeId) return false;
      if (selectedDeptId !== 'ALL' && t.dept?.id !== selectedDeptId) return false;
      return true;
    });
    const visibleDayIso = calendar?.from || me?.today || new Date().toISOString().slice(0, 10);

    return (
      <section aria-label="Calendar overview" className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Calendar &amp; Team Schedule
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {calendar ? `${calendar.from} to ${calendar.to} · ` : ''}
              {me?.open_team
                ? 'Showing teammates per team visibility (unowned tasks are read-only).'
                : 'Showing your role-permitted schedule.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {(me?.open_team || me?.is_director || me?.is_hod) && (
              <div className="flex items-center gap-1 bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-xs rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => onChangeCalendarScope('role')}
                  className={`px-gutter-sm py-gutter-xs rounded font-label text-label-sm ${
                    calendarScope === 'role'
                      ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  My Scope
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCalendarScope('all')}
                  className={`px-gutter-sm py-gutter-xs rounded font-label text-label-sm ${
                    calendarScope === 'all'
                      ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  Everyone (Team)
                </button>
              </div>
            )}

            <div className="flex items-center gap-gutter-xs bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-xs rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
              {(['day', 'week', 'month'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onChangeCalView(v)}
                  className={`px-gutter-md py-gutter-xs rounded font-label text-label-lg capitalize ${
                    calView === v
                      ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* CALENDAR DAY VIEW: Hour timings on top, people rows below */}
        {calView === 'day' && (
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-x-auto">
            <div className="min-w-[860px]">
              <div className="grid grid-cols-[180px_1fr] bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant border-r border-light-outline-variant">
                  Person · Worked
                </div>
                <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] px-gutter-sm py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {CALENDAR_HOURS.map((h) => (
                    <span key={h} className="text-center">
                      {h.slice(0, 2)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {calPeople.map((person) => {
                  const sessions = (calendar?.sessions || []).filter((s) => s.user_id === person.id);
                  const planned = visiblePlanned.filter((t) => t.owner?.id === person.id);
                  const worked = Object.values(calendar?.worked_minutes?.[person.id] || {}).reduce(
                    (acc, val) => acc + val,
                    0
                  );
                  return (
                    <div key={person.id} className="grid grid-cols-[180px_1fr] items-stretch">
                      <div className="px-gutter-md py-gutter-sm border-r border-light-outline-variant dark:border-dark-outline-variant flex flex-col justify-center">
                        <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {person.name}
                          {me && person.id === me.id ? ' (You)' : ''}
                        </span>
                        <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                          {formatMinutes(worked)} · {planned.length} planned
                        </span>
                      </div>

                      <div className="p-gutter-sm flex flex-col gap-gutter-xs">
                        {/* Hour Strip */}
                        <div className="relative h-6 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
                          {sessions.map((s) => {
                            const pos = stripRangePercent(s.started_at, s.ended_at, visibleDayIso);
                            if (pos.width <= 0) return null;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => onOpenTask(s.task_code)}
                                title={`${s.task_title} (${sessionTimeIst(s.started_at)})`}
                                style={{ left: `${pos.left}%`, width: `${pos.width}%` }}
                                className={`absolute top-1 bottom-1 rounded ${
                                  s.came_up ? 'bg-came-up' : s.ended_at ? 'bg-success' : 'bg-light-primary'
                                }`}
                              />
                            );
                          })}
                        </div>

                        {/* Planned Slots for that Person */}
                        {planned.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {planned.map((t) => {
                              const editable = canEditTask(me, t);
                              return (
                                <button
                                  key={t.code}
                                  type="button"
                                  onClick={() => onOpenTask(t.code)}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high hover:border-light-primary text-xs"
                                >
                                  <span className="font-mono text-mono-sm text-light-primary">
                                    {t.slot ? `${t.slot.start}–${t.slot.end || ''}` : 'Day'}
                                  </span>
                                  <span className="font-body text-body-sm truncate max-w-[180px]">{t.title}</span>
                                  {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* CALENDAR WEEK VIEW: Hour timings on left, Mon-Sun across top */}
        {calView === 'week' && (
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-x-auto">
            <div className="min-w-[920px]">
              <div className="grid grid-cols-[88px_repeat(7,minmax(0,1fr))] bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="px-gutter-sm py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant border-r border-light-outline-variant flex items-center justify-center">
                  Hour (IST)
                </div>
                {weekDates.map((dIso) => {
                  const { weekday, dayLabel } = formatShortDay(dIso);
                  const isToday = dIso === me?.today;
                  return (
                    <div
                      key={dIso}
                      className={`px-gutter-sm py-gutter-sm border-r last:border-r-0 border-light-outline-variant text-center ${
                        isToday ? 'bg-light-surface-container text-light-primary dark:text-dark-primary' : ''
                      }`}
                    >
                      <p className="font-label text-label-sm uppercase">{weekday}</p>
                      <p className="font-mono text-mono-sm tabular-nums">{dayLabel}</p>
                    </div>
                  );
                })}
              </div>

              {/* Unslotted / All-day Planned Row */}
              <div className="grid grid-cols-[88px_repeat(7,minmax(0,1fr))] border-b border-light-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container-low/40">
                <div className="px-gutter-xs py-gutter-sm border-r border-light-outline-variant font-label text-label-sm text-light-on-surface-variant flex items-center justify-center">
                  Scheduled
                </div>
                {weekDates.map((dIso) => {
                  const items = visiblePlanned.filter((t) => t.plan_date === dIso && !t.slot?.start);
                  return (
                    <div
                      key={`unslotted-${dIso}`}
                      className="p-1.5 border-r last:border-r-0 border-light-outline-variant flex flex-col gap-1 min-h-[48px]"
                    >
                      {items.map((t) => {
                        const editable = canEditTask(me, t);
                        return (
                          <button
                            key={t.code}
                            type="button"
                            onClick={() => onOpenTask(t.code)}
                            className="text-left px-1.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container hover:border-light-primary flex items-center justify-between gap-1"
                          >
                            <span className="font-body text-body-sm truncate">
                              {t.owner?.name ? `${t.owner.name.split(' ')[0]}: ` : ''}
                              {t.title}
                            </span>
                            {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {/* Hour Rows (08:00–20:00) */}
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {CALENDAR_HOURS.map((hour) => (
                  <div key={`cal-wk-${hour}`} className="grid grid-cols-[88px_repeat(7,minmax(0,1fr))] min-h-[48px]">
                    <div className="px-gutter-sm py-gutter-xs border-r border-light-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low font-mono text-mono-sm text-light-on-surface-variant tabular-nums flex items-center justify-center">
                      {hour}
                    </div>
                    {weekDates.map((dIso) => {
                      const items = visiblePlanned.filter(
                        (t) => t.plan_date === dIso && slotMatchesHour(t.slot?.start, hour)
                      );
                      return (
                        <div
                          key={`${dIso}-${hour}`}
                          className="p-1 border-r last:border-r-0 border-light-outline-variant flex flex-col gap-1"
                        >
                          {items.map((t) => {
                            const editable = canEditTask(me, t);
                            const isMine = me && t.owner?.id === me.id;
                            return (
                              <button
                                key={t.code}
                                type="button"
                                onClick={() => onOpenTask(t.code)}
                                className={`text-left px-1.5 py-1 rounded border flex flex-col gap-0.5 ${
                                  isMine
                                    ? 'border-light-primary/50 bg-light-surface-container dark:bg-dark-surface-container-high'
                                    : 'border-light-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-mono-sm text-light-primary truncate">
                                    {t.owner?.name?.split(' ')[0] || displayCode(t)}
                                  </span>
                                  {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant shrink-0" />}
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
          </div>
        )}

        {/* Per-Person Cards (always visible in Month view & summary in Week view) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          {calPeople.map((person) => {
            const sessions = (calendar?.sessions || []).filter((s) => s.user_id === person.id);
            const planned = visiblePlanned.filter((t) => t.owner?.id === person.id);
            const totalWorked = Object.values(calendar?.worked_minutes?.[person.id] || {}).reduce(
              (acc, val) => acc + val,
              0
            );

            return (
              <article
                key={person.id}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col gap-gutter-sm"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {person.name}
                      {me && person.id === me.id ? ' (You)' : ''}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {planned.length} planned · {sessions.length} work sessions
                    </p>
                  </div>
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                    {formatMinutes(totalWorked)} worked
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  {planned.map((t) => {
                    const editable = canEditTask(me, t);
                    return (
                      <button
                        key={t.code}
                        type="button"
                        onClick={() => onOpenTask(t.code)}
                        className="flex items-center justify-between gap-gutter-sm px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary text-left"
                      >
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">{displayCode(t)}</span>
                        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface flex-1 truncate">
                          {t.title}
                        </span>
                        <span className="font-mono text-mono-sm text-light-primary">
                          {t.slot ? `${t.slot.start}${t.slot.end ? `–${t.slot.end}` : ''}` : t.plan_date || '—'}
                        </span>
                        {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant shrink-0" />}
                      </button>
                    );
                  })}
                  {planned.length === 0 && sessions.length === 0 && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">No planned items in this range.</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // Team Pulse Mode
  const rawPeople: Cos2TeamPersonToday[] = teamToday?.people || [];
  const filteredPeople = rawPeople.filter((p) => {
    if (selectedEmployeeId !== 'ALL' && p.id !== selectedEmployeeId) return false;
    if (selectedDeptId !== 'ALL' && !p.dept_ids.includes(selectedDeptId)) return false;
    if (onlyBlocked && p.blocked.length === 0) return false;
    return true;
  });

  const headline = teamToday?.headline;
  const todayIso = teamToday?.date || '';

  return (
    <section aria-label="Team Pulse live view" className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Team Pulse —{' '}
            {headline
              ? `${headline.on_something_now} of ${headline.people} active right now · ${formatMinutes(headline.worked_minutes)} total`
              : 'Loading team...'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {headline
              ? `${headline.done_today} done · ${headline.came_up_today} came up · ${headline.blocked} blocked · ${headline.late} late`
              : 'Live 08:00–21:00 IST activity strips'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOnlyBlocked((v) => !v)}
          className={`px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${
            onlyBlocked
              ? 'border-p1 bg-p1-container text-on-p1-container'
              : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant'
          }`}
        >
          Blocked only ({headline?.blocked ?? 0})
        </button>
      </div>

      {/* Late Tasks Strip */}
      {(teamToday?.late?.length || 0) > 0 && (
        <div className="rounded-md border border-p1 bg-p1-container p-gutter-md flex flex-wrap items-center gap-gutter-xs">
          <span className="font-label text-label-lg text-on-p1-container flex items-center gap-1 mr-gutter-xs">
            <AlertTriangle className="w-4 h-4" />
            Late ({teamToday?.late.length}):
          </span>
          {teamToday?.late.slice(0, 6).map((t) => (
            <button
              key={t.code}
              type="button"
              onClick={() => onOpenTask(t.code)}
              className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-lowest text-on-p1-container font-body text-body-sm border border-p1/30 hover:border-p1"
            >
              {displayCode(t)} · {t.owner?.name || 'Unassigned'} ({t.late_days}d)
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        {filteredPeople.map((p) => {
          const activeSession = p.running[0];
          return (
            <article
              key={p.id}
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col gap-gutter-sm"
            >
              <header className="flex items-center justify-between gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => onSelectPerson(p.id)}
                  className="text-left hover:underline"
                >
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {p.name}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant capitalize">
                    {p.role.replace('_', ' ')}
                  </p>
                </button>
                <div className="text-right">
                  <p className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {formatMinutes(p.worked_minutes)}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">worked today</p>
                </div>
              </header>

              {/* Current Status */}
              {activeSession ? (
                <button
                  type="button"
                  onClick={() => onOpenTask(activeSession.task_code)}
                  className={`flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-xs rounded text-left ${
                    activeSession.came_up
                      ? 'bg-came-up-container text-on-came-up-container'
                      : 'bg-light-surface-container text-light-primary'
                  }`}
                >
                  <span className="font-body text-body-sm font-medium truncate flex items-center gap-1.5">
                    {activeSession.came_up ? <Zap className="w-3.5 h-3.5 shrink-0" /> : <Clock className="w-3.5 h-3.5 shrink-0" />}
                    {activeSession.task_path_code || activeSession.task_code}: {activeSession.task_title}
                  </span>
                  <span className="font-label text-label-sm shrink-0">Active</span>
                </button>
              ) : (
                <div className="px-gutter-md py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low font-body text-body-sm text-light-on-surface-variant">
                  Not running a timer right now
                </div>
              )}

              {/* 8am–9pm Time Strip */}
              {todayIso && (
                <div>
                  <div className="relative h-6 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
                    {p.strip.map((s) => {
                      const pos = stripRangePercent(s.started_at, s.ended_at, todayIso);
                      if (pos.width <= 0) return null;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onOpenTask(s.task_code)}
                          title={s.task_title}
                          style={{ left: `${pos.left}%`, width: `${pos.width}%` }}
                          className={`absolute top-1 bottom-1 rounded ${
                            s.came_up ? 'bg-came-up' : s.ended_at ? 'bg-success' : 'bg-light-primary'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between font-mono text-mono-sm text-light-on-surface-variant mt-1">
                    <span>08:00</span>
                    <span>12:00</span>
                    <span>16:00</span>
                    <span>21:00</span>
                  </div>
                </div>
              )}

              {/* Blocked / Planned items */}
              {p.blocked.map((b) => (
                <button
                  key={b.code}
                  type="button"
                  onClick={() => onOpenTask(b.code)}
                  className="flex items-center justify-between gap-gutter-xs px-gutter-sm py-gutter-xs rounded bg-p1-container text-on-p1-container text-left"
                >
                  <span className="font-body text-body-sm truncate">
                    Blocked: {b.title} {b.blocked_reason ? `— ${b.blocked_reason}` : ''}
                  </span>
                  <PriorityBadge priority={b.priority} />
                </button>
              ))}

              <div className="flex flex-col gap-1 pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                {p.planned.slice(0, 4).map((t) => (
                  <button
                    key={t.code}
                    type="button"
                    onClick={() => onOpenTask(t.code)}
                    className="flex items-center justify-between gap-gutter-xs py-1 px-1.5 rounded hover:bg-light-surface-container-low text-left"
                  >
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">{displayCode(t)}</span>
                    <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface flex-1 truncate">
                      {t.title}
                    </span>
                    <PriorityBadge priority={t.priority} />
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

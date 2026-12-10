'use client';

import React from 'react';
import {
  COS2_STATE_LABELS,
  type Cos2Me,
  type Cos2Priority,
  type Cos2ScheduleBucket,
  type Cos2Task,
  type Cos2TaskState,
} from '@/types/cos2';

export const DAY_PLAN_HOURS = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
] as const;

export const CALENDAR_HOURS = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
] as const;

export function nextHourSlot(startHhmm: string): string {
  const hour = Number.parseInt(startHhmm.slice(0, 2), 10);
  if (Number.isNaN(hour)) return '10:00';
  return `${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`;
}

export function slotMatchesHour(startTime: string | null | undefined, hourHhmm: string): boolean {
  if (!startTime) return false;
  return startTime.slice(0, 2) === hourHhmm.slice(0, 2);
}

export function getWeekDates(baseIso: string): string[] {
  const d = new Date(`${baseIso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return [baseIso];
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(d);
    cur.setUTCDate(d.getUTCDate() + i);
    return cur.toISOString().slice(0, 10);
  });
}

export function getMonToSatDates(baseIso: string): string[] {
  return getWeekDates(baseIso).slice(0, 6);
}

export function formatShortDay(isoDate: string): { weekday: string; dayLabel: string } {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return { weekday: '', dayLabel: isoDate };
  return {
    weekday: d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }),
    dayLabel: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }),
  };
}

export type Cos2FiscalQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface Cos2FiscalInfo {
  fyStartYear: number;
  fyLabel: string;
  quarter: Cos2FiscalQuarter;
  quarterOrder: number;
}

export const QUARTER_LABELS: Record<Cos2FiscalQuarter, string> = {
  Q1: 'Apr–Jun',
  Q2: 'Jul–Sep',
  Q3: 'Oct–Dec',
  Q4: 'Jan–Mar',
};

function extractIstYmd(raw: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const normalized = /[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : `${raw}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function getFiscalInfoFromDate(rawDate: string | null | undefined, fallbackIso: string): Cos2FiscalInfo {
  const ymd = (rawDate ? extractIstYmd(rawDate) : null) || fallbackIso;
  const parts = ymd.split('-');
  const year = Number.parseInt(parts[0] || '2026', 10);
  const month = Number.parseInt(parts[1] || '4', 10);

  let fyStartYear = year;
  let quarter: Cos2FiscalQuarter = 'Q1';
  let quarterOrder = 1;

  if (month >= 4 && month <= 6) {
    fyStartYear = year;
    quarter = 'Q1';
    quarterOrder = 1;
  } else if (month >= 7 && month <= 9) {
    fyStartYear = year;
    quarter = 'Q2';
    quarterOrder = 2;
  } else if (month >= 10 && month <= 12) {
    fyStartYear = year;
    quarter = 'Q3';
    quarterOrder = 3;
  } else {
    fyStartYear = year - 1;
    quarter = 'Q4';
    quarterOrder = 4;
  }

  const fyLabel = `FY ${fyStartYear}–${String((fyStartYear + 1) % 100).padStart(2, '0')}`;
  return { fyStartYear, fyLabel, quarter, quarterOrder };
}

export function getTaskFiscalInfo(task: Cos2Task, todayIso: string): Cos2FiscalInfo {
  const anchor = task.due_date || task.plan_date || task.start_date || task.completed_at || task.created_at;
  return getFiscalInfoFromDate(anchor, todayIso);
}

export function canEditTask(me: Cos2Me | undefined, task: Cos2Task): boolean {
  if (task.can?.edit !== undefined) return task.can.edit;
  if (task.can_edit !== undefined) return task.can_edit;
  if (!me) return false;
  if (me.is_director) return true;
  if (task.owner?.id === me.id) return true;
  if (task.dept?.id != null && me.leads.includes(task.dept.id)) return true;
  if (!task.owner && task.created_by?.id === me.id) return true;
  return false;
}

export function canSetTaskPriority(me: Cos2Me | undefined, task: Cos2Task): boolean {
  if (task.can?.set_priority !== undefined) return task.can.set_priority;
  if (!me) return false;
  if (me.is_director) return true;
  if (task.priority_info?.by_sir) return false;
  return task.dept?.id != null && me.leads.includes(task.dept.id);
}

export function displayCode(task: Pick<Cos2Task, 'code' | 'path_code'>): string {
  return task.path_code || task.code;
}

export function formatMinutes(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

export function formatIstTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const normalized = /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  );
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getScheduleBucket(planDate: string | null, todayIso: string): Cos2ScheduleBucket {
  if (!planDate) return 'Someday';
  const tomorrow = addDaysIso(todayIso, 1);
  if (planDate <= todayIso) return 'Today';
  if (planDate === tomorrow) return 'Tomorrow';
  return 'Next Week';
}

export function bucketToPlanDate(bucket: Cos2ScheduleBucket, todayIso: string): string | null {
  if (bucket === 'Today') return todayIso;
  if (bucket === 'Tomorrow') return addDaysIso(todayIso, 1);
  if (bucket === 'Next Week') return addDaysIso(todayIso, 7);
  return null;
}

export function priorityBadgeClass(priority: Cos2Priority | null): string {
  if (priority === 'P1') return 'bg-p1-container text-on-p1-container';
  if (priority === 'P2') return 'bg-p2-container text-p2';
  if (priority === 'P3') return 'bg-p3-container text-p3';
  return 'bg-light-surface-variant text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant';
}

export function stateBadgeClass(state: Cos2TaskState): string {
  if (state === 'in_progress') return 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container-high dark:text-dark-primary';
  if (state === 'completed') return 'bg-success-container text-on-success-container';
  if (state === 'paused') return 'bg-paused-container text-on-paused-container';
  return 'bg-light-surface-variant text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant';
}

export function PriorityBadge({ priority }: { priority: Cos2Priority | null }) {
  if (!priority) return null;
  return (
    <span className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${priorityBadgeClass(priority)}`}>
      {priority}
    </span>
  );
}

export function StateBadge({ state }: { state: Cos2TaskState }) {
  return (
    <span className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${stateBadgeClass(state)}`}>
      {COS2_STATE_LABELS[state]}
    </span>
  );
}

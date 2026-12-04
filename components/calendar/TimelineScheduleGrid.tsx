'use client';

import React, { useState } from 'react';
import { Clock, Plus, CheckCircle2, AlertTriangle, Video } from 'lucide-react';
import { cn } from '@/utils/cn';
import { PriorityBadge } from '@/components/timeline/PriorityChip';
import { formatPushedRange } from '@/components/targets/ui';

export interface TimelineTaskItem {
  id: number;
  title: string;
  cleanTitle?: string;
  parentTitle?: string | null;
  status: string;
  verification_status?: string | null;
  ceo_warned?: boolean;
  priorityLabel?: string | null;
  code?: string | null;
  projectName?: string | null;
  assigneeId?: number | null;
  assigneeName?: string | null;
  scheduledDate?: string | null;
  deadline?: string | null;
  startTime?: string | null; // HH:MM
  endTime?: string | null;   // HH:MM
  pushedToNextDay?: boolean;
  pushedFromDate?: string | null;
  pushedToDate?: string | null;
  extendedTime?: number | null;
  raw?: any;
}

export interface TimelineMeetingItem {
  id: number | string;
  title: string;
  date: string;
  startTime: string;
  endTime?: string | null;
  assigneeIds?: Array<string | number>;
  raw?: any;
}

export interface TimelineColumn {
  key: string;
  label: string;
  subLabel?: string;
  isToday?: boolean;
  accentDotClass?: string;
  /** Used when mode='day' with team columns */
  assigneeId?: number;
  /** Used when mode='week' */
  dateStr?: string;
}

interface TimelineScheduleGridProps {
  mode: 'day' | 'week';
  activeDate?: string;
  columns: TimelineColumn[];
  tasks: TimelineTaskItem[];
  meetings?: TimelineMeetingItem[];
  unscheduledTasks?: TimelineTaskItem[];
  canDrag?: boolean;
  canQuickAdd?: boolean;
  startHour?: number;
  endHour?: number;
  onDropTask?: (taskId: number, targetDate: string, startTime: string, endTime: string, targetAssigneeId?: number) => void;
  onQuickAddSlot?: (targetDate: string, startTime: string, endTime: string, targetAssigneeId?: number) => void;
  onTaskClick?: (task: TimelineTaskItem) => void;
  onMeetingClick?: (meeting: TimelineMeetingItem) => void;
  renderTaskExtraActions?: (task: TimelineTaskItem) => React.ReactNode;
  unscheduledHeaderActions?: React.ReactNode;
  selectedUnscheduledIds?: number[];
  onToggleUnscheduledSelect?: (taskId: number) => void;
}

const formatAmPm = (h: number): string => {
  const mod = ((h % 24) + 24) % 24;
  const ampm = mod >= 12 ? 'PM' : 'AM';
  const twelve = mod % 12 === 0 ? 12 : mod % 12;
  return `${twelve}:00 ${ampm}`;
};

const padHHMM = (h: number): string => (h >= 24 ? '00:00' : `${String(h).padStart(2, '0')}:00`);

const parseStartHour = (hhmm?: string | null): number | null => {
  if (!hhmm || !hhmm.includes(':')) return null;
  const h = parseInt(hhmm.slice(0, 2), 10);
  return Number.isNaN(h) ? null : h;
};

const isDoneStatus = (status?: string) =>
  ['completed', 'done', 'resolved', 'closed'].includes(String(status || '').toLowerCase());

const HEADER_PALETTES = [
  { pill: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25', dot: 'bg-blue-500' },
  { pill: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25', dot: 'bg-purple-500' },
  { pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25', dot: 'bg-amber-500' },
  { pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25', dot: 'bg-emerald-500' },
  { pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25', dot: 'bg-rose-500' },
];

export function TimelineScheduleGrid({
  mode,
  activeDate,
  columns,
  tasks,
  meetings = [],
  unscheduledTasks = [],
  canDrag = true,
  canQuickAdd = true,
  startHour = 9,
  endHour = 23,
  onDropTask,
  onQuickAddSlot,
  onTaskClick,
  onMeetingClick,
  renderTaskExtraActions,
  unscheduledHeaderActions,
  selectedUnscheduledIds,
  onToggleUnscheduledSelect,
}: TimelineScheduleGridProps) {
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);

  const handleDragStart = (e: React.DragEvent, taskId: number) => {
    if (!canDrag) return;
    e.dataTransfer.setData('text/plain', String(taskId));
    e.dataTransfer.setData('application/nurofin-task-id', String(taskId));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleCellDrop = (e: React.DragEvent, col: TimelineColumn, hourNum: number) => {
    e.preventDefault();
    setDragOverCell(null);
    if (!canDrag || !onDropTask) return;
    const rawId = e.dataTransfer.getData('application/nurofin-task-id') || e.dataTransfer.getData('text/plain');
    const taskId = Number(rawId);
    if (!taskId || Number.isNaN(taskId)) return;
    const targetDate = mode === 'week' ? (col.dateStr || activeDate || '') : (activeDate || col.dateStr || '');
    if (!targetDate) return;
    onDropTask(taskId, targetDate, padHHMM(hourNum), padHHMM(hourNum + 1), col.assigneeId);
  };

  const renderCard = (t: TimelineTaskItem) => {
    const done = isDoneStatus(t.status);
    const verified = done && t.verification_status === 'verified';

    let cardStyle = 'bg-blue-500/[0.04] border-blue-500/20 border-l-[3px] border-l-blue-500 hover:border-blue-500/50';
    if (verified) {
      cardStyle = 'bg-emerald-500/[0.09] border-emerald-500/35 border-l-[3px] border-l-emerald-500';
    } else if (done) {
      cardStyle = 'bg-emerald-500/[0.05] border-emerald-500/25 border-l-[3px] border-l-emerald-500 hover:border-emerald-500/50';
    } else if (t.ceo_warned || t.extendedTime) {
      cardStyle = 'bg-rose-500/[0.06] border-rose-500/30 border-l-[3px] border-l-rose-500 hover:border-rose-500/60';
    } else if (t.pushedToNextDay) {
      cardStyle = 'bg-amber-500/[0.06] border-amber-500/25 border-l-[3px] border-l-amber-500 hover:border-amber-500/50';
    }

    return (
      <div
        key={`tl-task-${t.id}`}
        draggable={canDrag}
        onDragStart={e => handleDragStart(e, t.id)}
        onClick={() => onTaskClick?.(t)}
        className={cn(
          'group relative rounded-xl border p-2.5 text-left transition-all cursor-pointer select-none shadow-2xs hover:shadow-md backdrop-blur',
          canDrag && 'cursor-grab active:cursor-grabbing',
          cardStyle
        )}
      >
        <div className="min-w-0 space-y-1.5">
          {(t.priorityLabel || t.code || done || t.ceo_warned) && (
            <div className="flex items-center gap-1 flex-wrap">
              {t.priorityLabel && <PriorityBadge p={t.priorityLabel} />}
              {t.code && (
                <span className="font-mono text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  {t.code}
                </span>
              )}
              {done && (
                <span
                  className={cn(
                    'text-[9px] font-bold px-1.5 py-0.2 rounded inline-flex items-center gap-0.5',
                    verified
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  )}
                >
                  <CheckCircle2 size={9} /> {verified ? 'Verified' : 'Completed'}
                </span>
              )}
              {t.ceo_warned && !done && (
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-accent-red text-white inline-flex items-center gap-0.5">
                  <AlertTriangle size={9} /> CEO Warned
                </span>
              )}
            </div>
          )}

          <div
            className={cn(
              'text-[12px] font-bold leading-snug break-words',
              verified ? 'line-through text-emerald-700 dark:text-emerald-400' : 'text-text-primary'
            )}
          >
            {t.cleanTitle || t.title}
          </div>
          {t.parentTitle && (
            <div className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold truncate" title={`Subtask of ${t.parentTitle}`}>
              ↳ {t.parentTitle}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] text-text-secondary">
            {t.startTime && (
              <span className="inline-flex items-center gap-0.5 font-mono text-accent-blue font-semibold">
                <Clock size={9} /> {t.startTime}{t.endTime ? `–${t.endTime}` : ''}
              </span>
            )}
            {t.projectName && (
              <span className="px-1.5 py-0.2 rounded bg-background-secondary/90 border border-border-subtle/70 text-text-secondary font-semibold truncate max-w-[115px]">
                {t.projectName}
              </span>
            )}
            {mode === 'week' && t.assigneeName && (
              <span className="px-1.5 py-0.2 rounded bg-accent-blue/10 text-accent-blue font-semibold truncate max-w-[90px]">
                {t.assigneeName.split(' ')[0]}
              </span>
            )}
            {t.extendedTime && (
              <span className="px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold">
                +{t.extendedTime}h Ext
              </span>
            )}
            {t.pushedToNextDay && (
              <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                {formatPushedRange(t.pushedFromDate, t.pushedToDate || t.scheduledDate || t.deadline)}
              </span>
            )}
          </div>
        </div>

        {renderTaskExtraActions && (
          <div className="mt-1.5 flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
            {renderTaskExtraActions(t)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-surface-card border border-border-subtle rounded-2xl p-3 sm:p-5 shadow-md space-y-4">
      {/* Unscheduled / Flexible Tasks Strip */}
      {unscheduledTasks.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.05] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <Clock size={12} /> Flexible / No Fixed Time Slot ({unscheduledTasks.length})
              <span className="font-normal normal-case text-text-secondary text-[11px]">· Drag onto any time slot below</span>
            </div>
            {unscheduledHeaderActions}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
            {unscheduledTasks.map(t => (
              <div key={`unsched-${t.id}`} className="flex items-start gap-2">
                {onToggleUnscheduledSelect && (
                  <input
                    type="checkbox"
                    checked={Boolean(selectedUnscheduledIds?.includes(t.id))}
                    onChange={() => onToggleUnscheduledSelect(t.id)}
                    className="mt-3 shrink-0 cursor-pointer accent-accent-red"
                    aria-label={`Select ${t.cleanTitle || t.title}`}
                  />
                )}
                <div className="flex-1 min-w-0">{renderCard(t)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Operations-Calendar Style Neat Time Grid (9:00 AM -> 12:00 AM) */}
      <div className="w-full overflow-x-auto max-h-[75vh] overflow-y-auto pr-1">
        <div className="min-w-[740px] flex flex-col">
          {/* Compact Status Legend + Floating Pill Headers */}
          <div className="sticky top-0 z-20 bg-surface-card/95 backdrop-blur border-b border-border-subtle pb-3 mb-2 space-y-2.5">
            <div className="flex flex-wrap items-center justify-end gap-3 text-[10px] font-semibold text-text-secondary">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Open</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Pushed</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Warned / Extended</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Completed / Verified</span>
            </div>

            <div
              className="grid items-stretch gap-2"
              style={{ gridTemplateColumns: `80px repeat(${Math.max(columns.length, 1)}, minmax(150px, 1fr))` }}
            >
              <div className="flex items-center justify-end pr-2 text-[10px] font-bold uppercase tracking-wider text-text-secondary">
                9 AM – 12 AM
              </div>
              {columns.map((col, idx) => {
                const pal = HEADER_PALETTES[idx % HEADER_PALETTES.length];
                return (
                  <div
                    key={col.key}
                    className={cn(
                      'px-3 py-2 rounded-xl border text-center flex flex-col items-center justify-center gap-0.5 shadow-2xs',
                      col.isToday
                        ? 'bg-accent-blue text-white border-accent-blue shadow-sm'
                        : pal.pill
                    )}
                  >
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider truncate">
                      {!col.isToday && (
                        <span className={cn('w-2 h-2 rounded-full shrink-0', col.accentDotClass || pal.dot)} />
                      )}
                      <span className="truncate">{col.label}</span>
                    </div>
                    {col.subLabel && (
                      <div className={cn('text-[10px] font-semibold truncate', col.isToday ? 'text-white/90' : 'opacity-80')}>
                        {col.subLabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Airy Hourly Timeline Rows (no grid-table borders) */}
          {hours.map(hourNum => (
            <div
              key={hourNum}
              className="grid items-start gap-2 border-b border-border-subtle/40 last:border-b-0 py-3"
              style={{ gridTemplateColumns: `80px repeat(${Math.max(columns.length, 1)}, minmax(150px, 1fr))` }}
            >
              <div className="pr-3 pt-2 text-right font-mono text-xs font-bold text-text-secondary shrink-0">
                <div>{formatAmPm(hourNum)}</div>
                {hourNum === 23 && <div className="text-[9px] text-text-muted font-normal">→ 12:00 AM</div>}
              </div>

              {columns.map(col => {
                const cellKey = `${col.key}-${hourNum}`;
                const targetDate = mode === 'week' ? (col.dateStr || activeDate || '') : (activeDate || col.dateStr || '');
                const cellTasks = tasks.filter(t => {
                  const sH = parseStartHour(t.startTime);
                  if (sH === null) return false;
                  const eH = parseStartHour(t.endTime);
                  const effEnd = t.endTime?.startsWith('00:') ? 24 : (eH !== null && eH > sH ? eH : sH + 1);
                  const matchesHour = hourNum >= sH && hourNum < effEnd;
                  if (!matchesHour) return false;
                  if (mode === 'week') {
                    const td = (t.scheduledDate || t.deadline || '').slice(0, 10);
                    return td === col.dateStr;
                  }
                  if (col.assigneeId != null) {
                    return Number(t.assigneeId) === Number(col.assigneeId);
                  }
                  return true;
                });

                const cellMeetings = meetings.filter(m => {
                  if (targetDate && m.date.slice(0, 10) !== targetDate.slice(0, 10)) return false;
                  const mH = parseStartHour(m.startTime);
                  if (mH !== hourNum) return false;
                  if (mode === 'day' && col.assigneeId != null && m.assigneeIds && m.assigneeIds.length > 0) {
                    return m.assigneeIds.some(id => String(id) === String(col.assigneeId));
                  }
                  return true;
                });

                const isOver = dragOverCell === cellKey;
                const hasItems = cellTasks.length > 0 || cellMeetings.length > 0;

                return (
                  <div
                    key={cellKey}
                    onDragOver={e => {
                      if (!canDrag) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (!isOver) setDragOverCell(cellKey);
                    }}
                    onDragLeave={() => {
                      if (dragOverCell === cellKey) setDragOverCell(null);
                    }}
                    onDrop={e => handleCellDrop(e, col, hourNum)}
                    className={cn(
                      'group/cell relative min-h-[54px] space-y-2 rounded-xl transition-all',
                      isOver && 'bg-accent-blue/10 ring-2 ring-accent-blue/40 ring-dashed p-1.5'
                    )}
                  >
                    {cellMeetings.map(m => (
                      <div
                        key={`tl-mtg-${m.id}`}
                        onClick={() => onMeetingClick?.(m)}
                        className="rounded-xl border border-purple-500/25 border-l-[3px] border-l-purple-500 bg-purple-500/[0.08] px-2.5 py-2 text-xs cursor-pointer hover:border-purple-500/60 shadow-2xs transition-all"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-purple-700 dark:text-purple-300 truncate">
                          <Video size={11} className="shrink-0" />
                          <span className="truncate">{m.title}</span>
                        </div>
                        <div className="font-mono text-[10px] text-purple-600/80 dark:text-purple-400/80 mt-0.5">
                          {m.startTime}{m.endTime ? `–${m.endTime}` : ''}
                        </div>
                      </div>
                    ))}

                    {cellTasks.map(renderCard)}

                    {!hasItems && (
                      <div className="h-[52px] border border-dashed border-border-subtle/50 rounded-xl bg-background-primary/25 flex items-center justify-center text-text-muted/60 text-[10px] font-medium group-hover/cell:border-accent-blue/40 group-hover/cell:bg-surface-hover/40 transition-all">
                        <span className="group-hover/cell:opacity-0 transition-opacity">Available</span>
                      </div>
                    )}

                    {canQuickAdd && onQuickAddSlot && (
                      <button
                        type="button"
                        onClick={() => onQuickAddSlot(targetDate, padHHMM(hourNum), padHHMM(hourNum + 1), col.assigneeId)}
                        className={cn(
                          'opacity-0 group-hover/cell:opacity-100 w-6 h-6 rounded-full bg-accent-blue text-white flex items-center justify-center transition-all cursor-pointer shadow-sm',
                          hasItems ? 'absolute top-1.5 right-1.5' : 'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2'
                        )}
                        title={`Add task at ${padHHMM(hourNum)}–${padHHMM(hourNum + 1)}`}
                      >
                        <Plus size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, Lock, Pin, Users } from 'lucide-react';
import {
  COS2_STATE_LABELS,
  type Cos2Me,
  type Cos2ScheduleBucket,
  type Cos2Task,
  type Cos2TaskState,
} from '@/types/cos2';
import {
  PriorityBadge,
  QUARTER_LABELS,
  StateBadge,
  canEditTask,
  displayCode,
  formatIstTimestamp,
  formatMinutes,
  getFiscalInfoFromDate,
  getScheduleBucket,
  getTaskFiscalInfo,
  type Cos2FiscalQuarter,
} from './Cos2Badges';

export type Cos2SheetScope = 'everyone' | 'department' | 'mine';

interface Cos2TaskSheetProps {
  me: Cos2Me | undefined;
  tasks: Cos2Task[];
  todayIso: string;
  pinnedTaskIds: number[];
  sheetScope: Cos2SheetScope;
  onChangeSheetScope: (scope: Cos2SheetScope) => void;
  activeDeptName?: string;
  canSelectDepartment: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onOpenTask: (code: string) => void;
  onOpenObjective: (objectiveId: number) => void;
  onTogglePinTask: (taskId: number) => void;
  onChangeState: (code: string, state: Cos2TaskState) => void;
  onChangeBucket: (task: Cos2Task, bucket: Cos2ScheduleBucket) => void;
}

const BUCKETS: Cos2ScheduleBucket[] = ['Today', 'Tomorrow', 'Next Week', 'Someday'];
const STATES: Cos2TaskState[] = ['not_started', 'in_progress', 'paused', 'completed'];
const QUARTERS: Cos2FiscalQuarter[] = ['Q1', 'Q2', 'Q3', 'Q4'];

export function Cos2TaskSheet({
  me,
  tasks,
  todayIso,
  pinnedTaskIds,
  sheetScope,
  onChangeSheetScope,
  activeDeptName,
  canSelectDepartment,
  hasMore,
  onLoadMore,
  onOpenTask,
  onOpenObjective,
  onTogglePinTask,
  onChangeState,
  onChangeBucket,
}: Cos2TaskSheetProps) {
  const currentFiscal = useMemo(() => getFiscalInfoFromDate(todayIso, todayIso), [todayIso]);
  const [selectedFy, setSelectedFy] = useState<string>('ALL');
  const [selectedQuarter, setSelectedQuarter] = useState<Cos2FiscalQuarter | 'ALL'>('ALL');

  // Enrich each task with Financial Year & Quarter
  const enriched = useMemo(
    () =>
      tasks.map((t) => ({
        task: t,
        fiscal: getTaskFiscalInfo(t, todayIso),
      })),
    [tasks, todayIso]
  );

  // Available Financial Years sorted newest first
  const fyOptions = useMemo(() => {
    const map = new Map<string, number>();
    map.set(currentFiscal.fyLabel, currentFiscal.fyStartYear);
    for (const item of enriched) {
      map.set(item.fiscal.fyLabel, item.fiscal.fyStartYear);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label]) => label);
  }, [enriched, currentFiscal]);

  // Filter by selected FY first so Q1-Q4 counts stay accurate for that FY
  const fyFiltered = useMemo(
    () => (selectedFy === 'ALL' ? enriched : enriched.filter((x) => x.fiscal.fyLabel === selectedFy)),
    [enriched, selectedFy]
  );

  const quarterCounts = useMemo(() => {
    const counts: Record<Cos2FiscalQuarter, number> = { Q1: 0, Q2: 0, Q3: 0, Q4: 0 };
    for (const item of fyFiltered) {
      counts[item.fiscal.quarter] += 1;
    }
    return counts;
  }, [fyFiltered]);

  const quarterFiltered = useMemo(
    () =>
      selectedQuarter === 'ALL'
        ? fyFiltered
        : fyFiltered.filter((x) => x.fiscal.quarter === selectedQuarter),
    [fyFiltered, selectedQuarter]
  );

  // Group chronologically: newest Financial Year first, then Q1 -> Q2 -> Q3 -> Q4 timeline order, pinned first inside each group
  const timelineGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        fyStartYear: number;
        fyLabel: string;
        quarter: Cos2FiscalQuarter;
        quarterOrder: number;
        items: Cos2Task[];
      }
    >();

    for (const { task, fiscal } of quarterFiltered) {
      const key = `${fiscal.fyLabel}__${fiscal.quarter}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(task);
      } else {
        groups.set(key, {
          key,
          fyStartYear: fiscal.fyStartYear,
          fyLabel: fiscal.fyLabel,
          quarter: fiscal.quarter,
          quarterOrder: fiscal.quarterOrder,
          items: [task],
        });
      }
    }

    const sortedGroups = Array.from(groups.values()).sort((a, b) => {
      if (a.fyStartYear !== b.fyStartYear) return b.fyStartYear - a.fyStartYear;
      return a.quarterOrder - b.quarterOrder;
    });

    for (const g of sortedGroups) {
      g.items.sort((a, b) => {
        const aPinned = pinnedTaskIds.includes(a.id) ? 1 : 0;
        const bPinned = pinnedTaskIds.includes(b.id) ? 1 : 0;
        return bPinned - aPinned;
      });
    }

    return sortedGroups;
  }, [quarterFiltered, pinnedTaskIds]);

  return (
    <section aria-label="Live Task Sheet" className="flex flex-col gap-gutter-md">
      {/* Title + Scope Switcher (Everyone / Department / Mine) */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Live Task Sheet
          </h2>
          <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">
            {quarterFiltered.length} tasks
          </span>
        </div>

        {/* Scope Pills: Everyone | Department | Mine */}
        <div className="flex flex-wrap items-center gap-1 bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-xs rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={() => onChangeSheetScope('everyone')}
            className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded font-label text-label-sm ${
              sheetScope === 'everyone'
                ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Everyone</span>
          </button>

          {canSelectDepartment && (
            <button
              type="button"
              onClick={() => onChangeSheetScope('department')}
              className={`px-gutter-md py-gutter-xs rounded font-label text-label-sm ${
                sheetScope === 'department'
                  ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              {activeDeptName ? `Dept: ${activeDeptName}` : 'Department'}
            </button>
          )}

          <button
            type="button"
            onClick={() => onChangeSheetScope('mine')}
            className={`px-gutter-md py-gutter-xs rounded font-label text-label-sm ${
              sheetScope === 'mine'
                ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                : 'text-light-on-surface-variant'
            }`}
          >
            Mine
          </button>
        </div>
      </div>

      {/* Financial Year & Q1–Q4 Quarter Timeline Bar */}
      <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm uppercase text-light-on-surface-variant">
            <Calendar className="w-3.5 h-3.5 text-light-primary" />
            Financial Year:
          </span>
          <select
            aria-label="Financial Year"
            value={selectedFy}
            onChange={(e) => setSelectedFy(e.target.value)}
            className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm py-1 px-2.5"
          >
            <option value="ALL">All FYs ({enriched.length})</option>
            {fyOptions.map((fy) => (
              <option key={fy} value={fy}>
                {fy}
                {fy === currentFiscal.fyLabel ? ' (Current)' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Q1–Q4 Timeline Selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedQuarter('ALL')}
            className={`px-gutter-md py-1 rounded-full border font-label text-label-sm ${
              selectedQuarter === 'ALL'
                ? 'border-light-primary bg-light-primary text-light-on-primary'
                : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-primary'
            }`}
          >
            All Q1–Q4 ({fyFiltered.length})
          </button>

          {QUARTERS.map((q) => {
            const active = selectedQuarter === q;
            const isCurrentQ = q === currentFiscal.quarter && (selectedFy === 'ALL' || selectedFy === currentFiscal.fyLabel);
            return (
              <button
                key={q}
                type="button"
                onClick={() => setSelectedQuarter(active ? 'ALL' : q)}
                className={`inline-flex items-center gap-1 px-gutter-md py-1 rounded-full border font-label text-label-sm ${
                  active
                    ? 'border-light-primary bg-light-primary text-light-on-primary'
                    : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-primary'
                }`}
              >
                <span className="font-mono font-semibold">{q}</span>
                <span className="hidden sm:inline opacity-80">{QUARTER_LABELS[q]}</span>
                <span className="font-mono tabular-nums opacity-85">({quarterCounts[q]})</span>
                {isCurrentQ && (
                  <span
                    className={`px-1 rounded text-[10px] ${
                      active ? 'bg-light-on-primary/20 text-light-on-primary' : 'bg-light-surface-container text-light-primary'
                    }`}
                  >
                    Now
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Timeline Grouped Task Table */}
      <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
              <th scope="col" className="px-gutter-sm py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Pin
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                FY / Qtr
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Code
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                Title &amp; Department
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Owner
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Priority
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Status
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Schedule State
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Start · Expected · Completed (IST)
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant">
                Hours
              </th>
              <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-lg text-light-on-surface-variant text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {timelineGroups.length === 0 ? (
              <tr>
                <td
                  colSpan={11}
                  className="px-gutter-md py-gutter-xl text-center font-body text-body-md text-light-on-surface-variant"
                >
                  No tasks match the current Financial Year / Quarter filters.
                </td>
              </tr>
            ) : (
              timelineGroups.map((group) => {
                const isNow =
                  group.fyLabel === currentFiscal.fyLabel && group.quarter === currentFiscal.quarter;
                return (
                  <React.Fragment key={group.key}>
                    {/* Timeline Group Header Row */}
                    <tr className="bg-light-surface-container-low/80 dark:bg-dark-surface-container-high/70 border-y border-light-outline-variant dark:border-dark-outline-variant">
                      <td colSpan={11} className="px-gutter-md py-gutter-xs">
                        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-xs">
                            <span className="font-mono text-mono-sm font-semibold text-light-primary dark:text-dark-primary">
                              {group.fyLabel} · {group.quarter}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              ({QUARTER_LABELS[group.quarter]})
                            </span>
                            {isNow && (
                              <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-primary font-label text-label-sm">
                                Current Quarter
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {group.items.length} tasks
                          </span>
                        </div>
                      </td>
                    </tr>

                    {group.items.map((t) => {
                      const pinned = pinnedTaskIds.includes(t.id);
                      const bucket = getScheduleBucket(t.plan_date, todayIso);
                      const editable = canEditTask(me, t);
                      const fiscal = getTaskFiscalInfo(t, todayIso);

                      return (
                        <tr
                          key={t.code}
                          onClick={() => onOpenTask(t.code)}
                          className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors cursor-pointer"
                        >
                          <td className="px-gutter-sm py-gutter-md whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => onTogglePinTask(t.id)}
                              aria-label={`Pin ${displayCode(t)}`}
                              className={`p-1 rounded ${pinned ? 'text-light-primary' : 'text-light-on-surface-variant opacity-45 hover:opacity-100'}`}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                          </td>

                          <td className="px-gutter-md py-gutter-md whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                              {fiscal.quarter} · {fiscal.fyLabel.replace('FY ', '')}
                            </span>
                          </td>

                          <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                            {displayCode(t)}
                          </td>

                          <td className="px-gutter-md py-gutter-md min-w-[240px]">
                            <div className="flex items-center gap-gutter-xs flex-wrap">
                              <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                                {t.title}
                              </p>
                              {!editable && (
                                <span className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-light-surface-variant text-light-on-surface-variant font-label text-label-sm">
                                  <Lock className="w-3 h-3" />
                                  Read only
                                </span>
                              )}
                              {t.blocked && (
                                <span className="px-gutter-sm py-0.5 rounded-full bg-p1-container text-on-p1-container font-label text-label-sm">
                                  Blocked
                                </span>
                              )}
                                {t.came_up && (
                                  <span className="px-gutter-sm py-0.5 rounded-full bg-came-up-container text-on-came-up-container font-label text-label-sm">
                                    Came up
                                  </span>
                                )}
                                {t.moved && t.moved.count > 0 && (
                                  <span className="px-gutter-sm py-0.5 rounded-full bg-paused-container text-on-paused-container font-label text-label-sm">
                                    Moved {t.moved.count}x
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                <span>{t.dept?.name || 'General'}</span>
                                {t.objective && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenObjective(t.objective!.id);
                                    }}
                                    className="text-light-primary dark:text-dark-primary hover:underline font-mono text-mono-sm"
                                  >
                                    · {t.objective.code} {t.objective.title}
                                  </button>
                                )}
                              </div>
                            </td>

                            <td className="px-gutter-md py-gutter-md font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                              {t.owner?.name || '—'}
                            </td>

                            <td className="px-gutter-md py-gutter-md whitespace-nowrap">
                              <PriorityBadge priority={t.priority} />
                            </td>

                            <td className="px-gutter-md py-gutter-md whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-gutter-xs">
                                <StateBadge state={t.state} />
                                {editable && (
                                  <select
                                    aria-label={`Status for ${displayCode(t)}`}
                                    value={t.state}
                                    onChange={(e) => onChangeState(t.code, e.target.value as Cos2TaskState)}
                                    className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm py-1 px-1.5"
                                  >
                                    {STATES.map((s) => (
                                      <option key={s} value={s}>
                                        {COS2_STATE_LABELS[s]}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </td>

                            <td className="px-gutter-md py-gutter-md whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="flex flex-col gap-1">
                                <span
                                  className={`inline-flex items-center w-fit px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                                    t.plan_date
                                      ? 'bg-success-container text-on-success-container'
                                      : 'bg-light-surface-variant text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant'
                                  }`}
                                >
                                  {t.plan_date ? `Scheduled · ${t.plan_date}` : 'Not scheduled'}
                                </span>
                                {t.slot && (
                                  <span className="font-mono text-mono-sm text-light-primary">
                                    {t.slot.start}
                                    {t.slot.end ? `–${t.slot.end}` : ''}
                                  </span>
                                )}
                                {editable && (
                                  <select
                                    aria-label={`Schedule for ${displayCode(t)}`}
                                    value={bucket}
                                    onChange={(e) => onChangeBucket(t, e.target.value as Cos2ScheduleBucket)}
                                    className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm py-0.5 px-1.5"
                                  >
                                    {BUCKETS.map((b) => (
                                      <option key={b} value={b}>
                                        {b}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </td>

                            <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                              <div>
                                Start: {t.start_date || (t.running_since ? formatIstTimestamp(t.running_since) : t.created_at ? formatIstTimestamp(t.created_at) : '—')}
                              </div>
                              <div className={t.late_days > 0 ? 'text-p1 font-medium' : ''}>
                                Due: {t.due_date || '—'}
                                {t.late_days > 0 ? ` (${t.late_days}d late)` : ''}
                              </div>
                              {t.completed_at && (
                                <div className="text-on-success-container">
                                  Done: {formatIstTimestamp(t.completed_at)}
                                </div>
                              )}
                            </td>

                            <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums whitespace-nowrap">
                              <div className="font-medium">{formatMinutes(t.taken_minutes)}</div>
                              {t.estimate_minutes != null && (
                                <div className="text-light-on-surface-variant">
                                  Est: {formatMinutes(t.estimate_minutes)}
                                </div>
                              )}
                            </td>

                          <td className="px-gutter-md py-gutter-md text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenTask(t.code);
                              }}
                              className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-primary dark:text-dark-primary font-label text-label-lg hover:bg-light-surface-container-low"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg text-light-primary hover:bg-light-surface-container-low"
          >
            Load more tasks
          </button>
        </div>
      )}
    </section>
  );
}

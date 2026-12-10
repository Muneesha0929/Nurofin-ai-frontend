'use client';

import React, { useState } from 'react';
import { Check, ChevronDown, ChevronRight, FolderKanban, Lock, Pause, Play, X } from 'lucide-react';
import type { Cos2Department, Cos2Me, Cos2Task, Cos2TreeResponse } from '@/types/cos2';
import {
  PriorityBadge,
  StateBadge,
  canEditTask,
  displayCode,
  formatMinutes,
} from './Cos2Badges';

interface Cos2DeptObjectivesPanelProps {
  me: Cos2Me | undefined;
  department: Cos2Department;
  tree: Cos2TreeResponse | undefined;
  deptTasks: Cos2Task[];
  onClearDept: () => void;
  onOpenTask: (code: string) => void;
  onOpenObjective: (objectiveId: number) => void;
  onStartTask: (code: string) => void;
  onPauseTask: (code: string) => void;
  onCompleteTask: (code: string) => void;
}

export function Cos2DeptObjectivesPanel({
  me,
  department,
  tree,
  deptTasks,
  onClearDept,
  onOpenTask,
  onOpenObjective,
  onStartTask,
  onPauseTask,
  onCompleteTask,
}: Cos2DeptObjectivesPanelProps) {
  const [collapsedIds, setCollapsedIds] = useState<number[]>([]);

  const treeDept = tree?.departments.find((d) => d.id === department.id);
  const objectives = (tree?.objectives || []).filter((o) => o.dept_id === department.id);
  const objectiveIds = new Set(objectives.map((o) => o.id));
  const unassignedTasks = deptTasks.filter((t) => !t.objective || !objectiveIds.has(t.objective.id));
  const readOnlyDeptBrowse = !me?.is_director && !me?.leads.includes(department.id);

  const toggleCollapse = (objId: number) => {
    setCollapsedIds((prev) => (prev.includes(objId) ? prev.filter((id) => id !== objId) : [...prev, objId]));
  };

  const renderTaskRow = (t: Cos2Task) => {
    const editable = !readOnlyDeptBrowse && canEditTask(me, t);
    const isRunning = t.running_user_ids.length > 0;
    const isMine = Boolean(me && t.owner?.id === me.id);

    return (
      <div
        key={t.code}
        onClick={() => onOpenTask(t.code)}
        className={`flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded border cursor-pointer transition-colors ${
          isMine
            ? 'border-light-primary/40 bg-light-surface-container-low/70 dark:bg-dark-surface-container-high hover:border-light-primary'
            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container hover:border-light-primary/50'
        }`}
      >
        <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
          <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary shrink-0">
            {displayCode(t)}
          </span>
          <PriorityBadge priority={t.priority} />
          <span
            className={`font-body text-body-md text-light-on-surface dark:text-dark-on-surface truncate ${
              t.state === 'completed' ? 'line-through opacity-65' : ''
            }`}
          >
            {t.title}
          </span>
          {t.blocked && (
            <span className="px-gutter-sm py-0.5 rounded-full bg-p1-container text-on-p1-container font-label text-label-sm shrink-0">
              Blocked
            </span>
          )}
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0" onClick={(e) => e.stopPropagation()}>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {t.owner?.name || 'Unassigned'}
            {isMine ? ' (You)' : ''}
          </span>
          <StateBadge state={t.state} />
          {t.taken_minutes > 0 && (
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {formatMinutes(t.taken_minutes)}
            </span>
          )}

          {editable ? (
            <div className="flex items-center gap-1">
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
                className="font-label text-label-sm text-light-primary hover:underline ml-1"
              >
                Edit
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenTask(t.code)}
              className="inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-container-high text-light-on-surface-variant font-label text-label-sm hover:text-light-primary"
            >
              <Lock className="w-3 h-3" />
              <span>Read only</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label={`${department.name} Objectives and Tasks`}
      className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-md"
    >
      <header className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-9 h-9 rounded-md bg-light-surface-container text-light-primary flex items-center justify-center">
            <FolderKanban className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                {department.name} — Objectives &amp; Tasks
              </h2>
              {department.code && (
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-primary font-mono text-mono-sm">
                  {department.code}
                </span>
              )}
              {tree?.quarter && (
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-low text-light-on-surface-variant font-mono text-mono-sm">
                  FY{tree.quarter.fiscal_year} Q{tree.quarter.quarter}
                </span>
              )}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {treeDept?.hod ? `Dept Head: ${treeDept.hod.name} · ` : ''}
              {readOnlyDeptBrowse
                ? 'Department view — all objectives and tasks are read-only.'
                : 'Objectives & tasks for this department.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearDept}
          className="inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm hover:text-light-primary"
        >
          <X className="w-3.5 h-3.5" />
          <span>Close Dept View</span>
        </button>
      </header>

      {objectives.length === 0 && deptTasks.length === 0 ? (
        <p className="font-body text-body-md text-light-on-surface-variant py-gutter-md text-center">
          No objectives or tasks found in {department.name} for this quarter.
        </p>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {objectives.map((obj) => {
            const objTasks = deptTasks.filter((t) => t.objective?.id === obj.id);
            const collapsed = collapsedIds.includes(obj.id);
            const isSubObjective = obj.parent_id !== null;

            return (
              <div
                key={obj.id}
                className={`rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-low p-gutter-md flex flex-col gap-gutter-sm ${
                  isSubObjective ? 'ml-6 border-l-4 border-l-light-primary/40' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => toggleCollapse(obj.id)}
                    className="flex items-center gap-gutter-xs text-left flex-1 min-w-0"
                  >
                    {collapsed ? (
                      <ChevronRight className="w-4 h-4 text-light-on-surface-variant shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-light-on-surface-variant shrink-0" />
                    )}
                    <span className="font-mono text-mono-md text-light-primary shrink-0">{obj.code}</span>
                    <PriorityBadge priority={obj.priority} />
                    <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      {obj.title}
                    </span>
                  </button>
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    {obj.owner && (
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Lead: {obj.owner.name}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenObjective(obj.id)}
                      className="px-gutter-sm py-0.5 rounded border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-primary font-label text-label-sm hover:border-light-primary"
                    >
                      Details ({objTasks.length > 0 ? `${objTasks.length} tasks` : `${obj.open} open`})
                    </button>
                  </div>
                </div>

                {!collapsed && (
                  <div className="flex flex-col gap-gutter-xs pl-5">
                    {objTasks.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant italic">
                        No tasks linked to this objective under current filters.
                      </p>
                    ) : (
                      objTasks.map(renderTaskRow)
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {unassignedTasks.length > 0 && (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container-low p-gutter-md flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Other {department.name} Tasks
                </h3>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {unassignedTasks.length}
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs">{unassignedTasks.map(renderTaskRow)}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

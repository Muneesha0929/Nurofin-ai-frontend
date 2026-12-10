'use client';

import React from 'react';
import { FolderKanban, Lock, X } from 'lucide-react';
import type { Cos2Me, Cos2Task, Cos2TreeResponse } from '@/types/cos2';
import {
  PriorityBadge,
  StateBadge,
  canEditTask,
  displayCode,
  formatIstTimestamp,
  formatMinutes,
} from './Cos2Badges';

interface Cos2ObjectiveDrawerProps {
  me: Cos2Me | undefined;
  objectiveId: number | null;
  tree: Cos2TreeResponse | undefined;
  allTasks: Cos2Task[];
  onClose: () => void;
  onSelectObjective: (objectiveId: number) => void;
  onOpenTask: (code: string) => void;
}

export function Cos2ObjectiveDrawer({
  me,
  objectiveId,
  tree,
  allTasks,
  onClose,
  onSelectObjective,
  onOpenTask,
}: Cos2ObjectiveDrawerProps) {
  if (objectiveId == null) return null;

  const obj = tree?.objectives.find((o) => o.id === objectiveId);
  if (!obj) return null;

  const dept = tree?.departments.find((d) => d.id === obj.dept_id);
  const parentObj = obj.parent_id ? tree?.objectives.find((o) => o.id === obj.parent_id) : undefined;
  const subObjectives = (tree?.objectives || []).filter((o) => o.parent_id === obj.id);
  const relatedObjIds = new Set([obj.id, ...subObjectives.map((s) => s.id)]);
  const linkedTasks = allTasks.filter((t) => t.objective && relatedObjIds.has(t.objective.id));
  const totalLogged = linkedTasks.reduce((acc, t) => acc + t.taken_minutes, 0);

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-light-on-surface/30" />
      <aside
        aria-label="Objective details"
        className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-l border-light-outline-variant dark:border-dark-outline-variant flex flex-col"
      >
        <header className="p-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant flex items-start justify-between gap-gutter-md shrink-0">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <div className="flex items-center gap-gutter-sm flex-wrap">
              <span className="inline-flex items-center gap-1 font-mono text-mono-md text-light-primary dark:text-dark-primary">
                <FolderKanban className="w-4 h-4" />
                {obj.code}
              </span>
              {dept && (
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm">
                  {dept.name}
                </span>
              )}
              {tree?.quarter && (
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-low text-light-on-surface-variant font-mono text-mono-sm">
                  FY{tree.quarter.fiscal_year} Q{tree.quarter.quarter}
                </span>
              )}
            </div>
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              {obj.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close objective view"
            className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <PriorityBadge priority={obj.priority} />
            <span className="px-gutter-md py-0.5 rounded-full bg-light-surface-variant text-light-on-surface-variant font-label text-label-sm capitalize">
              {obj.status.replace('_', ' ')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-gutter-md p-gutter-md rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant">Objective Lead</p>
              <p className="font-body text-body-md font-medium text-light-on-surface dark:text-dark-on-surface">
                {obj.owner?.name || dept?.hod?.name || 'Unassigned'}
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant">Deadline</p>
              <p className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {obj.deadline || '—'}
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant">Progress</p>
              <p className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {obj.done} done · {obj.open} open
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant">Total Hours</p>
              <p className="font-mono text-mono-md text-light-primary tabular-nums">
                {formatMinutes(totalLogged)}
              </p>
            </div>
          </div>

          {parentObj && (
            <div>
              <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-1">
                Parent Objective
              </h3>
              <button
                type="button"
                onClick={() => onSelectObjective(parentObj.id)}
                className="w-full text-left p-gutter-sm rounded border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low/60 flex items-center justify-between gap-2"
              >
                <span className="font-mono text-mono-sm text-light-primary">{parentObj.code}</span>
                <span className="font-body text-body-sm text-light-on-surface flex-1 truncate">{parentObj.title}</span>
              </button>
            </div>
          )}

          {subObjectives.length > 0 && (
            <div>
              <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-1">
                Sub-Objectives ({subObjectives.length})
              </h3>
              <div className="flex flex-col gap-1.5">
                {subObjectives.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onSelectObjective(sub.id)}
                    className="w-full text-left p-gutter-sm rounded border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low/60 flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-mono-sm text-light-primary">{sub.code}</span>
                    <span className="font-body text-body-sm text-light-on-surface flex-1 truncate">{sub.title}</span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      {sub.done}/{sub.done + sub.open}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="font-label text-label-sm uppercase text-light-on-surface-variant mb-gutter-xs">
              Tasks Under This Objective ({linkedTasks.length})
            </h3>
            <div className="flex flex-col gap-gutter-xs">
              {linkedTasks.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No tasks loaded for this objective yet.
                </p>
              ) : (
                linkedTasks.map((t) => {
                  const editable = canEditTask(me, t);
                  return (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTask(t.code);
                      }}
                      className="w-full text-left p-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 hover:border-light-primary flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-mono-sm text-light-primary">{displayCode(t)}</span>
                        <div className="flex items-center gap-1">
                          {!editable && <Lock className="w-3 h-3 text-light-on-surface-variant" />}
                          <PriorityBadge priority={t.priority} />
                          <StateBadge state={t.state} />
                        </div>
                      </div>
                      <p className="font-body text-body-sm font-medium text-light-on-surface dark:text-dark-on-surface">
                        {t.title}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-mono-sm text-light-on-surface-variant">
                        <span>{t.owner?.name || 'Unassigned'}</span>
                        <span>
                          {t.due_date ? `Due ${t.due_date}` : t.plan_date ? `Plan ${t.plan_date}` : 'Not scheduled'} ·{' '}
                          {formatMinutes(t.taken_minutes)}
                        </span>
                      </div>
                      {t.completed_at && (
                        <span className="font-mono text-mono-sm text-on-success-container">
                          Completed: {formatIstTimestamp(t.completed_at)}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

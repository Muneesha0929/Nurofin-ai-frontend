'use client';

import React from 'react';
import Link from 'next/link';
import {
  Bug,
  CalendarDays,
  Flag,
  LayoutDashboard,
  Mic,
  Pin,
  TableProperties,
  TrendingUp,
  Users,
  ArrowLeft,
} from 'lucide-react';
import type { Cos2Department, Cos2Me, Cos2Person, Cos2Priority } from '@/types/cos2';

export type Cos2Tab = 'overview' | 'team' | 'calendar';

interface Cos2NavRailProps {
  activeTab: Cos2Tab;
  isSheetActive: boolean;
  selectedDeptId: number | 'ALL';
  onSelectTab: (tab: Cos2Tab) => void;
  onOpenTaskSheet: () => void;
  me: Cos2Me | undefined;
  departments: Cos2Department[];
  people: Cos2Person[];
  pinnedDeptIds: number[];
  pinnedPriorities: Cos2Priority[];
  pinnedUserIds: number[];
  onTogglePinDept: (deptId: number) => void;
  onTogglePinPriority: (p: Cos2Priority) => void;
  onTogglePinUser: (userId: number) => void;
  onFilterDept: (deptId: number) => void;
  onFilterPriority: (p: Cos2Priority) => void;
  onFilterPerson: (userId: number) => void;
  streamStatus: 'connecting' | 'live' | 'reconnecting';
}

const PRIORITIES: Cos2Priority[] = ['P1', 'P2', 'P3'];

export function Cos2NavRail({
  activeTab,
  isSheetActive,
  selectedDeptId,
  onSelectTab,
  onOpenTaskSheet,
  me,
  departments,
  people,
  pinnedDeptIds,
  pinnedPriorities,
  pinnedUserIds,
  onTogglePinDept,
  onTogglePinPriority,
  onTogglePinUser,
  onFilterDept,
  onFilterPriority,
  onFilterPerson,
  streamStatus,
}: Cos2NavRailProps) {
  const initials = (me?.name || 'U')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const isDirector = Boolean(me?.is_director);
  const isHod = Boolean(me?.is_hod);

  const roleSubtitle = isDirector
    ? 'Chief of Staff · CEO View'
    : isHod
      ? 'Team Lead · Department View'
      : 'My Day · Member View';

  return (
    <aside className="w-full lg:w-64 shrink-0 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-lg">
      {/* Brand + Live Status */}
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-9 h-9 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-title-md">
            N
          </div>
          <div>
            <p className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface leading-tight">
              Chief of Staff
            </p>
            <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              v2.0 · Nurofin
            </p>
          </div>
        </div>
        <span
          className={
            streamStatus === 'live'
              ? 'px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
              : 'px-gutter-sm py-0.5 rounded-full bg-came-up-container text-on-came-up-container font-label text-label-sm'
          }
        >
          {streamStatus === 'live' ? 'Live' : 'Sync'}
        </span>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Primary navigation" className="flex flex-row lg:flex-col gap-gutter-xs overflow-x-auto">
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg whitespace-nowrap transition-colors ${
            activeTab === 'overview' && !isSheetActive
              ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container-high dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
          }`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" />
          <span>Overview</span>
        </button>

        <button
          type="button"
          onClick={onOpenTaskSheet}
          className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg whitespace-nowrap transition-colors ${
            activeTab === 'overview' && isSheetActive
              ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container-high dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
          }`}
        >
          <TableProperties className="w-4 h-4 shrink-0" />
          <span>Task Sheet</span>
        </button>

        {(isDirector || isHod) && (
          <button
            type="button"
            onClick={() => onSelectTab('team')}
            className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg whitespace-nowrap transition-colors ${
              activeTab === 'team'
                ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container-high dark:text-dark-primary'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Team Pulse</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectTab('calendar')}
          className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg whitespace-nowrap transition-colors ${
            activeTab === 'calendar'
              ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container-high dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>Calendar</span>
        </button>

        <Link
          href="/meetings"
          className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low font-label text-label-lg whitespace-nowrap transition-colors"
        >
          <Mic className="w-4 h-4 shrink-0" />
          <span>Meetings &amp; MoM</span>
        </Link>

        <Link
          href="/issues"
          className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low font-label text-label-lg whitespace-nowrap transition-colors"
        >
          <Bug className="w-4 h-4 shrink-0" />
          <span>Issues</span>
        </Link>

        {me?.can.runway && (
          <Link
            href="/runway"
            className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low font-label text-label-lg whitespace-nowrap transition-colors"
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>Runway</span>
          </Link>
        )}
      </nav>

      {/* Pinning Panel: Teams, Priorities, People */}
      <div className="hidden lg:flex flex-col gap-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {isDirector ? 'Pinned Teams' : isHod ? 'My Departments' : 'My Department'}
          </span>
          <Pin className="w-3.5 h-3.5 text-light-primary" />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          {departments.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant px-gutter-sm">
              No department assigned
            </p>
          ) : (
            departments.map((dept) => {
              const pinned = pinnedDeptIds.includes(dept.id);
              const selected = selectedDeptId === dept.id;
              return (
                <div
                  key={dept.id}
                  className={`flex items-center justify-between gap-gutter-xs px-gutter-sm py-1 rounded ${
                    selected
                      ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container-high'
                      : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onFilterDept(dept.id)}
                    className={`font-label text-label-lg text-left flex-1 truncate ${
                      selected ? 'text-light-primary dark:text-dark-primary' : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {dept.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePinDept(dept.id)}
                    aria-label={`Pin ${dept.name}`}
                    className={`p-0.5 rounded ${pinned ? 'text-light-primary' : 'text-light-on-surface-variant opacity-50 hover:opacity-100'}`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between pt-gutter-sm">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Pinned Priorities
          </span>
          <Flag className="w-3.5 h-3.5 text-light-primary" />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          {PRIORITIES.map((p) => {
            const pinned = pinnedPriorities.includes(p);
            return (
              <div
                key={p}
                className="flex items-center justify-between gap-gutter-xs px-gutter-sm py-1 rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <button
                  type="button"
                  onClick={() => onFilterPriority(p)}
                  className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface text-left flex-1"
                >
                  {p} Priority
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePinPriority(p)}
                  aria-label={`Pin ${p}`}
                  className={`p-0.5 rounded ${pinned ? 'text-light-primary' : 'text-light-on-surface-variant opacity-50 hover:opacity-100'}`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-gutter-sm">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {isDirector ? 'Team Members' : 'Dept Teammates'}
          </span>
          <Users className="w-3.5 h-3.5 text-light-primary" />
        </div>
        <div className="flex flex-col gap-gutter-xs max-h-48 overflow-y-auto">
          {people.map((person) => {
            const pinned = pinnedUserIds.includes(person.id);
            return (
              <div
                key={person.id}
                className="flex items-center justify-between gap-gutter-xs px-gutter-sm py-1 rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <button
                  type="button"
                  onClick={() => onFilterPerson(person.id)}
                  className="font-body text-body-sm font-medium text-light-on-surface dark:text-dark-on-surface text-left flex-1 truncate"
                >
                  {person.name}
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePinUser(person.id)}
                  aria-label={`Pin ${person.name}`}
                  className={`p-0.5 rounded ${pinned ? 'text-light-primary' : 'text-light-on-surface-variant opacity-50 hover:opacity-100'}`}
                >
                  <Pin className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* User Card + Back to Classic */}
      <div className="hidden lg:flex mt-auto pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex-col gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-8 h-8 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center font-label text-label-lg shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface truncate">
              {me?.name || 'Signing in...'}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {roleSubtitle}
            </p>
          </div>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant hover:text-light-primary"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Classic v1 Workspace</span>
        </Link>
      </div>
    </aside>
  );
}

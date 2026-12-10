'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Flag,
  Moon,
  Pin,
  PlayCircle,
  Search,
  Sun,
  Zap,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { Cos2ApiError, cos2Service } from '@/services/cos2';
import { issuesService } from '@/services/issues';
import { meetingsService } from '@/services/meetings';
import { projectsService } from '@/services/projects';
import { useCos2Stream } from '@/hooks/useCos2Stream';
import type {
  Cos2Priority,
  Cos2ScheduleBucket,
  Cos2Task,
  Cos2TaskState,
} from '@/types/cos2';
import {
  bucketToPlanDate,
  canEditTask,
  displayCode,
  formatMinutes,
  getScheduleBucket,
} from './Cos2Badges';
import { Cos2NavRail, type Cos2Tab } from './Cos2NavRail';
import { Cos2PlanDayPanel } from './Cos2PlanDayPanel';
import { Cos2TaskSheet, type Cos2SheetScope } from './Cos2TaskSheet';
import { Cos2TeamPulsePanel } from './Cos2TeamPulsePanel';
import { Cos2TaskDrawer } from './Cos2TaskDrawer';
import { Cos2CameUpModal } from './Cos2CameUpModal';
import { Cos2CommandBar, type Cos2ProjectRef, type GlobalCreatePayload } from './Cos2CommandBar';
import { Cos2DeptObjectivesPanel } from './Cos2DeptObjectivesPanel';
import { Cos2ObjectiveDrawer } from './Cos2ObjectiveDrawer';

type ViewMode = 'unified' | 'plan' | 'sheet';

function readStoredList<T>(key: string, fallback: T[]): T[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function formatLiveElapsed(startedAt: string, nowMs: number): string {
  const startMs = new Date(startedAt).getTime();
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function OverviewCommandCenter() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { theme, setTheme } = useStore();

  const [activeTab, setActiveTab] = useState<Cos2Tab>('overview');
  const [viewMode, setViewMode] = useState<ViewMode>('unified');
  const [calView, setCalView] = useState<'day' | 'week' | 'month'>('week');
  const [priorityFilter, setPriorityFilter] = useState<Cos2Priority | 'ALL'>('ALL');
  const [employeeFilter, setEmployeeFilter] = useState<number | 'ALL'>('ALL');
  const [deptFilter, setDeptFilter] = useState<number | 'ALL'>('ALL');
  const [sheetScope, setSheetScope] = useState<Cos2SheetScope>('everyone');
  const [employeeOverviewScope, setEmployeeOverviewScope] = useState<'mine' | 'dept'>('mine');
  const [calendarScope, setCalendarScope] = useState<'role' | 'all'>('all');
  const [scheduleFilter, setScheduleFilter] = useState<Cos2ScheduleBucket | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<number | null>(null);
  const [cameUpOpen, setCameUpOpen] = useState(false);
  const [sheetPages, setSheetPages] = useState(6);
  const [toastMsg, setToastMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [pinnedDeptIds, setPinnedDeptIds] = useState<number[]>(() => readStoredList('cos2.pinDepts', []));
  const [pinnedPriorities, setPinnedPriorities] = useState<Cos2Priority[]>(() =>
    readStoredList('cos2.pinPrios', ['P1'])
  );
  const [pinnedUserIds, setPinnedUserIds] = useState<number[]>(() => readStoredList('cos2.pinUsers', []));
  const [pinnedTaskIds, setPinnedTaskIds] = useState<number[]>(() => readStoredList('cos2.pinTasks', []));

  const notify = (text: string, isError = false) => {
    setToastMsg({ text, isError });
    window.setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const streamStatus = useCos2Stream(true);

  const meQuery = useQuery({
    queryKey: ['cos2', 'me'],
    queryFn: cos2Service.getMe,
  });

  const me = meQuery.data;
  const isDirector = Boolean(me?.is_director);
  const isHod = Boolean(me?.is_hod);
  const isEmployeeOnly = Boolean(me && !me.is_director && !me.is_hod);

  // Sheet scope governs GET /api/v2/sheet: Everyone (default) | Department | Mine
  const effectiveSheetOwner = useMemo<number | undefined>(() => {
    if (!me) return undefined;
    if (sheetScope === 'mine' && deptFilter === 'ALL') return me.id;
    return employeeFilter === 'ALL' ? undefined : employeeFilter;
  }, [me, sheetScope, deptFilter, employeeFilter]);

  const effectiveSheetDept = useMemo<number | undefined>(() => {
    if (!me) return undefined;
    if (deptFilter !== 'ALL') return deptFilter;
    if (sheetScope === 'department') {
      return isDirector ? undefined : (me.leads[0] ?? me.dept_ids[0]);
    }
    return undefined;
  }, [me, isDirector, deptFilter, sheetScope]);

  const myDayQuery = useQuery({
    queryKey: ['cos2', 'me', 'day'],
    queryFn: () => cos2Service.getMyDay(),
    enabled: Boolean(me),
  });

  const peopleQuery = useQuery({
    queryKey: ['cos2', 'people'],
    queryFn: () => cos2Service.getPeople(),
    enabled: Boolean(me),
  });

  const prioritiesMine = !isDirector && !isHod;
  const prioritiesQuery = useQuery({
    queryKey: ['cos2', 'priorities', prioritiesMine],
    queryFn: () => cos2Service.getPriorities(prioritiesMine),
    enabled: Boolean(me),
  });

  const sheetQuery = useQuery({
    queryKey: [
      'cos2',
      'sheet',
      me?.id,
      effectiveSheetOwner,
      effectiveSheetDept,
      searchQuery,
      sheetPages,
    ],
    queryFn: () =>
      cos2Service.getSheetAll(
        {
          owner: effectiveSheetOwner,
          dept: effectiveSheetDept,
          q: searchQuery.trim() || undefined,
        },
        sheetPages
      ),
    enabled: Boolean(me),
  });

  const teamTodayQuery = useQuery({
    queryKey: ['cos2', 'team', 'today', effectiveSheetDept],
    queryFn: () => cos2Service.getTeamToday(effectiveSheetDept),
    enabled: Boolean(me) && (isDirector || isHod),
  });

  const calendarPersonParam = useMemo<number | undefined>(() => {
    if (!me) return undefined;
    if (employeeFilter !== 'ALL') return employeeFilter;
    if (calendarScope === 'role' && isEmployeeOnly) return me.id;
    return undefined;
  }, [me, employeeFilter, calendarScope, isEmployeeOnly]);

  const calendarDeptParam = useMemo<number | undefined>(() => {
    if (!me) return undefined;
    if (deptFilter !== 'ALL') return deptFilter;
    if (calendarScope === 'role' && !isDirector) return me.leads[0] ?? me.dept_ids[0];
    return undefined;
  }, [me, deptFilter, calendarScope, isDirector]);

  const calendarQuery = useQuery({
    queryKey: ['cos2', 'calendar', calView, calendarPersonParam, calendarDeptParam, calendarScope],
    queryFn: () =>
      cos2Service.getCalendar(calView, undefined, calendarPersonParam, calendarDeptParam),
    enabled: Boolean(me) && activeTab === 'calendar',
  });

  const detailQuery = useQuery({
    queryKey: ['cos2', 'task', selectedCode],
    queryFn: () => cos2Service.getTaskDetail(selectedCode as string),
    enabled: Boolean(selectedCode),
  });

  const treeQuery = useQuery({
    queryKey: ['cos2', 'tree'],
    queryFn: cos2Service.getTree,
    enabled: Boolean(me),
  });

  const projectsQuery = useQuery({
    queryKey: ['cos2', 'projects'],
    queryFn: () => projectsService.getProjects().catch(() => []),
    enabled: Boolean(me),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['cos2'] });
  };

  const runAction = async (fn: () => Promise<unknown>, successText?: string) => {
    try {
      await fn();
      invalidateAll();
      if (successText) notify(successText);
    } catch (err) {
      if (err instanceof Cos2ApiError && err.status === 409) {
        notify('Someone updated this task just now. Loaded the latest version.', true);
        invalidateAll();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Action failed';
      notify(msg, true);
    }
  };

  const todayIso = me?.today || myDayQuery.data?.date || new Date().toISOString().slice(0, 10);
  const allDepartments = peopleQuery.data?.departments || [];
  const allPeople = peopleQuery.data?.people || [];

  // Role-scoped departments and people lists for Overview & NavRail
  const visibleDepartments = useMemo(() => {
    if (!me || isDirector) return allDepartments;
    return allDepartments.filter((d) => d.mine || me.dept_ids.includes(d.id) || me.leads.includes(d.id));
  }, [me, isDirector, allDepartments]);

  const visiblePeople = useMemo(() => {
    if (!me || isDirector) return allPeople;
    return allPeople.filter(
      (p) => p.id === me.id || p.dept_ids.some((id) => me.dept_ids.includes(id) || me.leads.includes(id))
    );
  }, [me, isDirector, allPeople]);

  // Ensure non-directors cannot stay on Team Pulse if downgraded
  useEffect(() => {
    if (isEmployeeOnly && activeTab === 'team') {
      setActiveTab('overview');
    }
  }, [isEmployeeOnly, activeTab]);

  // Combine Plan My Day & Sheet tasks consistently based on active filters & role scope
  const baseTasks = useMemo(() => {
    const isPersonalDefault =
      (!isHod || deptFilter === 'ALL') &&
      (!isEmployeeOnly || employeeOverviewScope === 'mine') &&
      employeeFilter === 'ALL' &&
      deptFilter === 'ALL' &&
      !searchQuery.trim() &&
      priorityFilter === 'ALL';
    if (isPersonalDefault && !isHod && myDayQuery.data) {
      const cols = myDayQuery.data.columns;
      return [...cols.today, ...cols.tomorrow, ...cols.upcoming, ...cols.someday];
    }
    return sheetQuery.data?.rows || [];
  }, [
    isHod,
    isEmployeeOnly,
    employeeOverviewScope,
    employeeFilter,
    deptFilter,
    searchQuery,
    priorityFilter,
    myDayQuery.data,
    sheetQuery.data,
  ]);

  const filteredPlanTasks = useMemo(() => {
    return baseTasks.filter((t) => {
      if (isEmployeeOnly && employeeOverviewScope === 'mine' && me && t.owner?.id !== me.id) {
        return false;
      }
      if (!isDirector && !isEmployeeOnly && me && effectiveSheetDept && t.dept?.id !== effectiveSheetDept && t.owner?.id !== me.id) {
        return false;
      }
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (employeeFilter !== 'ALL' && t.owner?.id !== employeeFilter) return false;
      if (deptFilter !== 'ALL' && t.dept?.id !== deptFilter) return false;
      if (scheduleFilter !== 'ALL' && getScheduleBucket(t.plan_date, todayIso) !== scheduleFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${t.code} ${t.path_code || ''} ${t.title} ${t.owner?.name || ''} ${t.dept?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    baseTasks,
    isEmployeeOnly,
    isDirector,
    employeeOverviewScope,
    effectiveSheetDept,
    me,
    priorityFilter,
    employeeFilter,
    deptFilter,
    scheduleFilter,
    searchQuery,
    todayIso,
  ]);

  const filteredSheetTasks = useMemo(() => {
    const rows = sheetQuery.data?.rows || [];
    return rows.filter((t) => {
      if (sheetScope === 'mine' && deptFilter === 'ALL' && me && t.owner?.id !== me.id) {
        return false;
      }
      if (sheetScope === 'department' && deptFilter === 'ALL' && !isDirector && me) {
        const tid = t.dept?.id;
        if (tid == null || (!me.dept_ids.includes(tid) && !me.leads.includes(tid))) {
          return false;
        }
      }
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (scheduleFilter !== 'ALL' && getScheduleBucket(t.plan_date, todayIso) !== scheduleFilter) return false;
      return true;
    });
  }, [sheetQuery.data, sheetScope, deptFilter, isDirector, me, priorityFilter, scheduleFilter, todayIso]);

  // Pin Handlers
  const togglePinDept = (deptId: number) => {
    const next = pinnedDeptIds.includes(deptId)
      ? pinnedDeptIds.filter((id) => id !== deptId)
      : [...pinnedDeptIds, deptId];
    setPinnedDeptIds(next);
    localStorage.setItem('cos2.pinDepts', JSON.stringify(next));
  };

  const togglePinPriority = (p: Cos2Priority) => {
    const next = pinnedPriorities.includes(p)
      ? pinnedPriorities.filter((x) => x !== p)
      : [...pinnedPriorities, p];
    setPinnedPriorities(next);
    localStorage.setItem('cos2.pinPrios', JSON.stringify(next));
  };

  const togglePinUser = (userId: number) => {
    const isPinned = pinnedUserIds.includes(userId);
    const next = isPinned ? pinnedUserIds.filter((id) => id !== userId) : [...pinnedUserIds, userId];
    setPinnedUserIds(next);
    localStorage.setItem('cos2.pinUsers', JSON.stringify(next));
    void cos2Service.setPin('user', userId, !isPinned).catch(() => {});
  };

  const togglePinTask = (taskId: number) => {
    const isPinned = pinnedTaskIds.includes(taskId);
    const next = isPinned ? pinnedTaskIds.filter((id) => id !== taskId) : [...pinnedTaskIds, taskId];
    setPinnedTaskIds(next);
    localStorage.setItem('cos2.pinTasks', JSON.stringify(next));
    void cos2Service.setPin('task', taskId, !isPinned).catch(() => {});
  };

  const handleMoveBucket = async (task: Cos2Task, target: Cos2ScheduleBucket, reason?: string) => {
    if (!canEditTask(me, task)) {
      notify('Read-only task: only the owner, department lead, or CEO can move this task.', true);
      return;
    }
    const nextDate = bucketToPlanDate(target, todayIso);
    const current = getScheduleBucket(task.plan_date, todayIso);
    if (current === 'Today' && target !== 'Today' && task.state !== 'completed') {
      const moveReason = reason?.trim() || window.prompt(`Reason for moving ${displayCode(task)} to ${target}:`);
      if (!moveReason || moveReason.trim().length < 3) return;
      await runAction(
        () => cos2Service.moveTask(task.code, nextDate, moveReason.trim()),
        `Moved ${displayCode(task)} to ${target}`
      );
      return;
    }
    await runAction(
      () => cos2Service.patchTask(task.code, { version: task.version, plan_date: nextDate }),
      `Moved ${displayCode(task)} to ${target}`
    );
  };

  const handleScheduleSlot = async (
    task: Cos2Task,
    date: string | null,
    start: string | null,
    end: string | null,
    reason?: string
  ) => {
    if (!canEditTask(me, task)) {
      notify('Read-only task: only the owner, department lead, or CEO can change its schedule.', true);
      return;
    }
    const needReason =
      task.plan_date &&
      task.plan_date <= todayIso &&
      date &&
      date > todayIso &&
      task.state !== 'completed';
    const finalReason = needReason
      ? reason?.trim() || window.prompt(`Reason for moving ${displayCode(task)} to ${date}:`)
      : reason;
    if (needReason && (!finalReason || finalReason.trim().length < 3)) return;

    await runAction(
      () =>
        cos2Service.planTasks({
          codes: [task.code],
          date,
          start,
          end,
          reason: finalReason?.trim() || undefined,
        }),
      start ? `Scheduled ${displayCode(task)} · ${start}–${end}` : `Updated schedule for ${displayCode(task)}`
    );
  };

  const handleGlobalCreate = async (payload: GlobalCreatePayload) => {
    if (payload.entityType === 'Task') {
      const desc = payload.projectName ? `Project: ${payload.projectName}` : undefined;
      await runAction(async () => {
        const created = await cos2Service.createTask({
          title: payload.title,
          description: desc,
          priority: payload.priority,
          plan_date: bucketToPlanDate(payload.schedule, todayIso),
          owner_id: payload.ownerId,
          dept_id: payload.deptId,
          parent_code: payload.parentCode,
        });
        setSelectedCode(created.code);
      }, payload.parentCode ? `Subtask created under ${payload.parentCode}` : 'Task created');
      return;
    }

    if (payload.entityType === 'Issue') {
      const sevMap: Record<Cos2Priority, 'critical' | 'high' | 'medium'> = {
        P1: 'critical',
        P2: 'high',
        P3: 'medium',
      };
      await runAction(
        () =>
          issuesService.createIssue({
            title: payload.title,
            description: 'Created from Chief of Staff 2.0 Command Bar',
            priority: sevMap[payload.priority],
            assigned_user_id: payload.ownerId,
            project_id: payload.projectId,
          }),
        'Issue logged in Issue Center'
      );
      return;
    }

    if (payload.entityType === 'Meeting') {
      const dateIso = bucketToPlanDate(payload.schedule, todayIso) || todayIso;
      await runAction(
        () =>
          meetingsService.createMeeting({
            title: payload.title,
            date: dateIso,
            time: payload.meetingTime || '11:00',
            type: 'meeting',
            participant_ids: payload.participantIds || [],
            project_id: payload.projectId ? String(payload.projectId) : undefined,
          }),
        `Meeting scheduled for ${dateIso}`
      );
      return;
    }

    if (payload.entityType === 'Project') {
      const projPrio = payload.priority === 'P1' ? 'high' : payload.priority === 'P2' ? 'medium' : 'low';
      await runAction(async () => {
        await projectsService.createProject({
          name: payload.title,
          status: 'active',
          priority: projPrio,
          progress: 0,
        });
        void queryClient.invalidateQueries({ queryKey: ['cos2', 'projects'] });
      }, `Project "${payload.title}" created`);
      return;
    }

    if (payload.entityType === 'Department') {
      router.push('/departments');
    }
  };

  const projectRefs = useMemo<Cos2ProjectRef[]>(
    () =>
      (projectsQuery.data || [])
        .map((p) => ({ id: Number(p.id), name: p.name }))
        .filter((p) => Number.isFinite(p.id)),
    [projectsQuery.data]
  );

  const selectedDepartment =
    deptFilter !== 'ALL' ? visibleDepartments.find((d) => d.id === deptFilter) : undefined;
  const selectedDeptTasks = useMemo(
    () =>
      selectedDepartment
        ? (sheetQuery.data?.rows || []).filter((t) => t.dept?.id === selectedDepartment.id)
        : [],
    [selectedDepartment, sheetQuery.data]
  );

  const runningTimer = myDayQuery.data?.running[0];
  const workedMins = myDayQuery.data?.totals.worked_minutes ?? 0;
  const dueTodayCount = myDayQuery.data?.totals.open_today ?? 0;
  const p1Count = prioritiesQuery.data?.counts.P1 ?? 0;
  const scopedAlertCount = filteredPlanTasks.filter((t) => t.blocked || t.came_up).length;
  const alertCount = isDirector || isHod
    ? (teamTodayQuery.data?.headline.blocked ?? 0) + (teamTodayQuery.data?.headline.came_up_today ?? 0)
    : scopedAlertCount;

  const headerSubtitle = isDirector
    ? 'Unified Plan My Day & live task sheet across all teams.'
    : isHod
      ? 'Department Plan My Day & task sheet for teams you lead.'
      : employeeOverviewScope === 'dept'
        ? 'Viewing your department tasks (read-only for teammates).'
        : 'Your personal Plan My Day, hour-wise schedule & priorities.';

  return (
    <div className="normal-case min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased flex flex-col lg:flex-row">
      {/* Left Navigation Rail */}
      <Cos2NavRail
        activeTab={activeTab}
        isSheetActive={viewMode === 'sheet'}
        selectedDeptId={deptFilter}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'overview' && viewMode === 'sheet') setViewMode('unified');
        }}
        onOpenTaskSheet={() => {
          setActiveTab('overview');
          setViewMode('sheet');
        }}
        me={me}
        departments={visibleDepartments}
        people={visiblePeople}
        pinnedDeptIds={pinnedDeptIds}
        pinnedPriorities={pinnedPriorities}
        pinnedUserIds={pinnedUserIds}
        onTogglePinDept={togglePinDept}
        onTogglePinPriority={togglePinPriority}
        onTogglePinUser={togglePinUser}
        onFilterDept={(id) => {
          const next = deptFilter === id ? 'ALL' : id;
          setDeptFilter(next);
          if (next !== 'ALL') {
            setEmployeeFilter('ALL');
            setSheetScope('department');
            if (isEmployeeOnly) setEmployeeOverviewScope('dept');
          } else {
            setSheetScope('everyone');
            if (isEmployeeOnly) setEmployeeOverviewScope('mine');
          }
          setActiveTab('overview');
        }}
        onFilterPriority={(p) => {
          setPriorityFilter((prev) => (prev === p ? 'ALL' : p));
          setActiveTab('overview');
        }}
        onFilterPerson={(id) => {
          setEmployeeFilter((prev) => (prev === id ? 'ALL' : id));
          if (isEmployeeOnly && me && id !== me.id) setEmployeeOverviewScope('dept');
          setActiveTab('overview');
        }}
        streamStatus={streamStatus}
      />

      {/* Main Command Center Workspace */}
      <main className="flex-1 min-w-0 p-gutter-lg lg:p-gutter-xl pb-16 flex flex-col gap-gutter-lg overflow-y-auto">
        {/* Top Header & Live Telemetry Strip */}
        <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-gutter-md">
          <div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                Overview Command Center
              </h1>
              <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary font-mono text-mono-sm tabular-nums">
                {todayIso} · IST
              </span>
              {me && (
                <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                  {isDirector ? 'CEO / Director' : isHod ? 'Department Head' : 'Employee Scope'}
                </span>
              )}
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {headerSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {/* Search Input */}
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-light-on-surface-variant absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, task, person..."
                className="pl-9 pr-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-body text-body-md w-56"
              />
            </div>

            {/* Active Running Timer Pill */}
            {runningTimer && (
              <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-md border border-light-primary bg-light-surface-container-low dark:bg-dark-surface-container">
                <PlayCircle className="w-4 h-4 text-light-primary shrink-0" />
                <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                  {runningTimer.task_path_code || runningTimer.task_code} ·{' '}
                  {formatLiveElapsed(runningTimer.started_at, nowMs)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCode(runningTimer.task_code)}
                  className="font-label text-label-sm text-light-primary dark:text-dark-primary underline"
                >
                  Details
                </button>
              </div>
            )}

            {/* Something Came Up Quick Action */}
            <button
              type="button"
              onClick={() => setCameUpOpen(true)}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-came-up bg-came-up-container text-on-came-up-container font-label text-label-lg hover:opacity-90 transition-opacity"
            >
              <Zap className="w-4 h-4" />
              <span>Something came up</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle light or dark theme"
              className="p-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Pinned Quick-Access Strip */}
        <section
          aria-label="Pinned teams, priorities and people"
          className="flex flex-wrap items-center gap-gutter-sm p-gutter-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container"
        >
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant mr-gutter-xs">Pinned:</span>

          {pinnedDeptIds.map((id) => {
            const dept = visibleDepartments.find((d) => d.id === id);
            if (!dept) return null;
            const active = deptFilter === id;
            return (
              <button
                key={`dept-${id}`}
                type="button"
                onClick={() => {
                  const next = active ? 'ALL' : id;
                  setDeptFilter(next);
                  setSheetScope(next === 'ALL' ? 'everyone' : 'department');
                  if (next !== 'ALL') setEmployeeFilter('ALL');
                  if (isEmployeeOnly) setEmployeeOverviewScope(next === 'ALL' ? 'mine' : 'dept');
                }}
                className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${
                  active
                    ? 'border-light-primary bg-light-surface-container text-light-primary'
                    : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface'
                }`}
              >
                <Pin className="w-3.5 h-3.5 text-light-primary" />
                <span>{dept.name}</span>
              </button>
            );
          })}

          {pinnedPriorities.map((p) => {
            const active = priorityFilter === p;
            return (
              <button
                key={`prio-${p}`}
                type="button"
                onClick={() => setPriorityFilter(active ? 'ALL' : p)}
                className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${
                  active
                    ? 'border-p1 bg-p1-container text-on-p1-container'
                    : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface'
                }`}
              >
                <Flag className="w-3.5 h-3.5 text-p1" />
                <span>{p}</span>
              </button>
            );
          })}

          {pinnedUserIds.map((uid) => {
            const person = visiblePeople.find((x) => x.id === uid);
            if (!person) return null;
            const active = employeeFilter === uid;
            return (
              <button
                key={`usr-${uid}`}
                type="button"
                onClick={() => {
                  setEmployeeFilter(active ? 'ALL' : uid);
                  if (isEmployeeOnly && me && uid !== me.id) {
                    setEmployeeOverviewScope(active ? 'mine' : 'dept');
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${
                  active
                    ? 'border-light-primary bg-light-surface-container text-light-primary'
                    : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface'
                }`}
              >
                <Pin className="w-3.5 h-3.5 text-light-primary" />
                <span>{person.name}</span>
              </button>
            );
          })}

          {pinnedDeptIds.length === 0 && pinnedPriorities.length === 0 && pinnedUserIds.length === 0 && (
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Pin teams, priorities, or teammates from the sidebar
            </span>
          )}
        </section>

        {/* KPI Summary Row */}
        <section aria-label="Today summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <article className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">Worked today</span>
            <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatMinutes(workedMins)}
            </p>
          </article>

          <article className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">Due today</span>
            <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {dueTodayCount} tasks
            </p>
          </article>

          <article className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col justify-between gap-gutter-xs">
            <span className="font-label text-label-lg text-light-on-surface-variant">P1 Urgent</span>
            <p className="font-headline text-headline-lg text-p1 tabular-nums">{p1Count} active</p>
          </article>

          <article
            onClick={() => {
              if (isDirector || isHod) setActiveTab('team');
            }}
            className={`rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col justify-between gap-gutter-xs ${
              isDirector || isHod ? 'cursor-pointer hover:border-came-up' : ''
            }`}
          >
            <span className="font-label text-label-lg text-light-on-surface-variant flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-came-up" />
              Blocked / Came up
            </span>
            <p className="font-headline text-headline-lg text-came-up tabular-nums">{alertCount} items</p>
          </article>
        </section>

        {/* Unified Filter Bar */}
        <section
          aria-label="Task filters and view mode"
          className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            {/* Priority Filters */}
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant mr-gutter-xs">
                Priority:
              </span>
              {(['ALL', 'P1', 'P2', 'P3'] as const).map((p) => {
                const active = priorityFilter === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriorityFilter(p)}
                    className={`px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${
                      active
                        ? 'border-light-primary bg-light-primary text-light-on-primary'
                        : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    {p === 'ALL' ? 'All' : p}
                  </button>
                );
              })}
            </div>

            {/* View Switcher */}
            <div className="flex items-center gap-gutter-xs bg-light-surface-container-low dark:bg-dark-surface-container-low p-gutter-xs rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
              {(
                [
                  ['unified', 'Unified View'],
                  ['plan', 'Plan My Day'],
                  ['sheet', 'Task Sheet'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setActiveTab('overview');
                    setViewMode(mode);
                  }}
                  className={`px-gutter-md py-gutter-xs rounded font-label text-label-lg ${
                    activeTab === 'overview' && viewMode === mode
                      ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            {/* Role-Scoped Employee & Team Filters */}
            <div className="flex flex-wrap items-center gap-gutter-sm">
              {isEmployeeOnly && (
                <div className="flex items-center gap-1 bg-light-surface-container-low dark:bg-dark-surface-container-high p-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeOverviewScope('mine');
                      setEmployeeFilter('ALL');
                      setDeptFilter('ALL');
                    }}
                    className={`px-gutter-sm py-1 rounded font-label text-label-sm ${
                      employeeOverviewScope === 'mine'
                        ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-primary dark:text-dark-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    My Own
                  </button>
                  {visibleDepartments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setEmployeeOverviewScope('dept');
                        setEmployeeFilter('ALL');
                      }}
                      className={`px-gutter-sm py-1 rounded font-label text-label-sm ${
                        employeeOverviewScope === 'dept'
                          ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-primary dark:text-dark-primary'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      My Dept (View only)
                    </button>
                  )}
                </div>
              )}

              {(isDirector || isHod || employeeOverviewScope === 'dept' || activeTab === 'calendar') && (
                <>
                  <label htmlFor="cos2-employee-filter" className="font-label text-label-sm uppercase text-light-on-surface-variant">
                    {activeTab === 'calendar' && !isDirector ? 'Person:' : 'Employee:'}
                  </label>
                  <select
                    id="cos2-employee-filter"
                    value={employeeFilter}
                    onChange={(e) => setEmployeeFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                    className="rounded border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high font-label text-label-lg py-gutter-xs px-gutter-md"
                  >
                    <option value="ALL">
                      {activeTab === 'calendar' && calendarScope === 'all'
                        ? `All Visible (${allPeople.length})`
                        : isDirector
                          ? `All Employees (${visiblePeople.length})`
                          : `Dept Members (${visiblePeople.length})`}
                    </option>
                    {(activeTab === 'calendar' && calendarScope === 'all' ? allPeople : visiblePeople).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {me && p.id === me.id ? ' (You)' : ''}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="cos2-team-filter" className="font-label text-label-sm uppercase text-light-on-surface-variant ml-gutter-sm">
                    Team:
                  </label>
                  <select
                    id="cos2-team-filter"
                    value={deptFilter}
                    onChange={(e) => {
                      const val = e.target.value === 'ALL' ? 'ALL' : Number(e.target.value);
                      setDeptFilter(val);
                      if (val !== 'ALL') {
                        setEmployeeFilter('ALL');
                        setSheetScope('department');
                      } else {
                        setSheetScope('everyone');
                      }
                    }}
                    className="rounded border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-high font-label text-label-lg py-gutter-xs px-gutter-md"
                  >
                    <option value="ALL">
                      {activeTab === 'calendar' && calendarScope === 'all'
                        ? 'All Teams'
                        : isDirector
                          ? 'All Teams'
                          : 'My Departments'}
                    </option>
                    {(activeTab === 'calendar' && calendarScope === 'all' ? allDepartments : visibleDepartments).map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            {/* Schedule Filters */}
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <span className="font-label text-label-sm uppercase text-light-on-surface-variant mr-gutter-xs">
                Schedule:
              </span>
              {(['ALL', 'Today', 'Tomorrow', 'Next Week', 'Someday'] as const).map((b) => {
                const active = scheduleFilter === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setScheduleFilter(b)}
                    className={`px-gutter-md py-gutter-xs rounded-full border font-label text-label-lg ${
                      active
                        ? 'border-light-primary bg-light-primary text-light-on-primary'
                        : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    {b === 'ALL' ? 'All' : b}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Main View Content */}
        {activeTab === 'overview' ? (
          <>
            {selectedDepartment && viewMode !== 'sheet' && (
              <Cos2DeptObjectivesPanel
                me={me}
                department={selectedDepartment}
                tree={treeQuery.data}
                deptTasks={selectedDeptTasks}
                onClearDept={() => {
                  setDeptFilter('ALL');
                  setSheetScope('everyone');
                  if (isEmployeeOnly) setEmployeeOverviewScope('mine');
                }}
                onOpenTask={(code) => {
                  setSelectedObjectiveId(null);
                  setSelectedCode(code);
                }}
                onOpenObjective={(objId) => {
                  setSelectedCode(null);
                  setSelectedObjectiveId(objId);
                }}
                onStartTask={(code) => void runAction(() => cos2Service.startTask(code), `Started ${code}`)}
                onPauseTask={(code) => void runAction(() => cos2Service.pauseTask(code), `Paused ${code}`)}
                onCompleteTask={(code) => void runAction(() => cos2Service.completeTask(code), `Completed ${code}`)}
              />
            )}

            {(viewMode === 'unified' || viewMode === 'plan') && (
              <Cos2PlanDayPanel
                me={me}
                tasks={filteredPlanTasks}
                todayIso={todayIso}
                forgottenTimers={myDayQuery.data?.forgotten_timers || []}
                onOpenTask={(code) => {
                  setSelectedObjectiveId(null);
                  setSelectedCode(code);
                }}
                onStartTask={(code) => void runAction(() => cos2Service.startTask(code), `Started ${code}`)}
                onPauseTask={(code) => void runAction(() => cos2Service.pauseTask(code), `Paused ${code}`)}
                onCompleteTask={(code) => void runAction(() => cos2Service.completeTask(code), `Completed ${code}`)}
                onMoveBucket={handleMoveBucket}
                onScheduleSlot={handleScheduleSlot}
              />
            )}

            {(viewMode === 'unified' || viewMode === 'sheet') && (
              <Cos2TaskSheet
                me={me}
                tasks={filteredSheetTasks}
                todayIso={todayIso}
                pinnedTaskIds={pinnedTaskIds}
                sheetScope={sheetScope}
                onChangeSheetScope={(scope) => {
                  setSheetScope(scope);
                  if (scope === 'everyone' || scope === 'mine') {
                    setDeptFilter('ALL');
                  }
                }}
                activeDeptName={selectedDepartment?.name}
                canSelectDepartment={Boolean(isDirector || visibleDepartments.length > 0)}
                hasMore={Boolean(sheetQuery.data?.next_cursor)}
                onLoadMore={() => setSheetPages((n) => n + 4)}
                onOpenTask={(code) => {
                  setSelectedObjectiveId(null);
                  setSelectedCode(code);
                }}
                onOpenObjective={(objId) => {
                  setSelectedCode(null);
                  setSelectedObjectiveId(objId);
                }}
                onTogglePinTask={togglePinTask}
                onChangeState={(code: string, st: Cos2TaskState) =>
                  void runAction(() => cos2Service.setState(code, st), 'Status updated')
                }
                onChangeBucket={(task, bucket) => void handleMoveBucket(task, bucket)}
              />
            )}
          </>
        ) : (
          <Cos2TeamPulsePanel
            mode={activeTab}
            me={me}
            teamToday={teamTodayQuery.data}
            calendar={calendarQuery.data}
            calView={calView}
            onChangeCalView={setCalView}
            calendarScope={calendarScope}
            onChangeCalendarScope={setCalendarScope}
            selectedEmployeeId={employeeFilter}
            selectedDeptId={deptFilter}
            onSelectPerson={(uid) => {
              setEmployeeFilter(uid);
              if (isEmployeeOnly && me && uid !== me.id) setEmployeeOverviewScope('dept');
              setActiveTab('overview');
            }}
            onOpenTask={(code) => {
              setSelectedObjectiveId(null);
              setSelectedCode(code);
            }}
          />
        )}
      </main>

      {/* Bottom Creation Command Bar (Auto-hidden unless hovered at bottom) */}
      <Cos2CommandBar
        people={visiblePeople}
        departments={visibleDepartments}
        projects={projectRefs}
        tasks={filteredSheetTasks.length > 0 ? filteredSheetTasks : filteredPlanTasks}
        defaultOwnerId={me?.id}
        onCreate={handleGlobalCreate}
      />

      {/* Consistent Right-Hand Task Detail Drawer */}
      <Cos2TaskDrawer
        me={me}
        detail={detailQuery.data}
        loading={Boolean(selectedCode) && detailQuery.isLoading}
        todayIso={todayIso}
        people={visiblePeople}
        canSetPriority={Boolean(me?.can.set_priority)}
        onClose={() => setSelectedCode(null)}
        onOpenTask={(code) => {
          setSelectedObjectiveId(null);
          setSelectedCode(code);
        }}
        onOpenObjective={(objId) => {
          setSelectedCode(null);
          setSelectedObjectiveId(objId);
        }}
        onStart={(code) => void runAction(() => cos2Service.startTask(code), 'Timer started')}
        onPause={(code) => void runAction(() => cos2Service.pauseTask(code), 'Timer paused')}
        onComplete={(code) => void runAction(() => cos2Service.completeTask(code), 'Completed')}
        onCompleteCustom={async (task, completedAtIso) => {
          await runAction(async () => {
            if (task.state === 'completed') {
              await cos2Service.reopenTask(task.code, 'Updating completion timestamp');
            }
            await cos2Service.completeTask(task.code, completedAtIso);
          }, 'Saved custom completion time');
        }}
        onAddSession={async (code, payload) => {
          await runAction(() => cos2Service.addSession(code, payload), 'Work hours logged');
        }}
        onPatchDates={async (task, payload) => {
          await runAction(
            () => cos2Service.patchTask(task.code, { version: task.version, ...payload }),
            'Task dates updated'
          );
        }}
        onReopen={(code) => void runAction(() => cos2Service.reopenTask(code), 'Task reopened')}
        onSetState={(code, state) => void runAction(() => cos2Service.setState(code, state), 'Status updated')}
        onSetPriority={(task, priority) =>
          void runAction(
            () => cos2Service.setPriority(task.code, priority, task.version),
            priority ? `Set ${priority}` : 'Priority cleared'
          )
        }
        onAckPriority={(code) => void runAction(() => cos2Service.ackPriority(code), 'Priority acknowledged')}
        onMoveBucket={(task, bucket) => void handleMoveBucket(task, bucket)}
        onScheduleSlot={(code, day, start, end) =>
          void runAction(
            () => cos2Service.planTasks({ codes: [code], date: day, start, end }),
            start ? `Scheduled ${start}–${end}` : 'Cleared time slot'
          )
        }
        onHandover={(code, toUserId, reason) =>
          void runAction(() => cos2Service.handoverTask(code, toUserId, reason), 'Task handed over')
        }
        onBlock={(code, reason) =>
          void runAction(() => cos2Service.blockTask(code, reason), 'Flagged as blocked')
        }
        onUnblock={(code) => void runAction(() => cos2Service.unblockTask(code), 'Unblocked')}
        onAddComment={async (code, text) => {
          await runAction(() => cos2Service.addComment(code, text), 'Comment posted');
        }}
        onAddChecklist={async (code, title) => {
          await runAction(() => cos2Service.addChecklist(code, title));
        }}
        onToggleChecklist={async (code, itemId, done) => {
          await runAction(() => cos2Service.toggleChecklist(code, itemId, done));
        }}
      />

      {/* Right-Hand Objective Detail Drawer */}
      <Cos2ObjectiveDrawer
        me={me}
        objectiveId={selectedObjectiveId}
        tree={treeQuery.data}
        allTasks={sheetQuery.data?.rows || []}
        onClose={() => setSelectedObjectiveId(null)}
        onSelectObjective={(objId) => setSelectedObjectiveId(objId)}
        onOpenTask={(code) => {
          setSelectedObjectiveId(null);
          setSelectedCode(code);
        }}
      />

      {/* Something Came Up Modal */}
      <Cos2CameUpModal
        open={cameUpOpen}
        todayTasks={myDayQuery.data?.columns.today || []}
        todayIso={todayIso}
        onClose={() => setCameUpOpen(false)}
        onSubmit={async (payload) => {
          await runAction(() => cos2Service.logCameUp(payload), 'Interruption logged');
        }}
      />

      {/* Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-gutter-lg py-gutter-sm rounded-md shadow-lg font-label text-label-lg ${
            toastMsg.isError ? 'bg-p1 text-on-p1' : 'bg-light-on-surface text-light-surface'
          }`}
        >
          {toastMsg.text}
        </div>
      )}
    </div>
  );
}

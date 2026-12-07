'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Users,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatISTDate } from '@/utils/date';
import { WCTask, workcenterService } from '@/services/workcenter';
import { TaskLinkInfo } from '@/services/departmentTargets';
import { Meeting, Project } from '@/types';
import { isoDay, today } from './Widgets';
import { TeammateUser } from './QuickAddTaskInput';
import { stripTaskCodePrefix } from '@/components/targets/ui';
import { useStore } from '@/lib/store';
import { canSetPriority } from '@/components/timeline/PriorityChip';
import {
  TimelineScheduleGrid,
  TimelineTaskItem,
  TimelineMeetingItem,
  TimelineColumn,
} from '@/components/calendar/TimelineScheduleGrid';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

interface CeoTeamPulseProps {
  teammates: TeammateUser[];
  tasks: WCTask[];
  meetings: Meeting[];
  projects?: Project[];
  priorityTaskRanks?: Record<number, { label: string; rank: number; objectiveId?: number; objectiveTitle?: string }>;
  taskLinksMap?: Record<string, TaskLinkInfo>;
  initialPriorityFilter?: 'all' | 'any_ceo' | 'P1' | 'P2' | 'P3';
  initialSearchQuery?: string;
  onOpenTaskPanel: (t: WCTask) => void;
  onAssignToTeammate: (user: TeammateUser) => void;
  onRefresh?: () => void;
  hodDepartmentNames?: string[];
  hodMemberIds?: string[];
  hodDeptIds?: number[];
}

const isDoneStatus = (status?: string) =>
  ['completed', 'done', 'resolved', 'closed'].includes(String(status || '').toLowerCase());

const completionDayOf = (t: WCTask): string => {
  const doneDay = (t.actual_completion_date || '').slice(0, 10);
  if (doneDay) return doneDay;
  const hist = (t.completion_date_history || []).find(
    h => h.new_value && (h.new_value === 'completed' || h.new_value === 'done' || /^\d{4}-\d{2}-\d{2}/.test(h.new_value))
  );
  const histDay = (hist?.changed_at || hist?.new_value || '').slice(0, 10);
  if (histDay) return histDay;
  return (t.scheduled_date || t.deadline || '').slice(0, 10);
};

const isTaskForDate = (t: WCTask, targetDate: string): boolean => {
  if (isDoneStatus(t.status)) return completionDayOf(t) === targetDate;
  const sched = (t.scheduled_date || '').slice(0, 10);
  const due = (t.deadline || '').slice(0, 10);
  const pushedFrom = (t.pushed_from_date || '').slice(0, 10);
  return sched === targetDate || due === targetDate || pushedFrom === targetDate;
};

const shiftIsoDate = (baseIso: string, deltaDays: number) => {
  const d = new Date(baseIso + 'T00:00:00');
  d.setDate(d.getDate() + deltaDays);
  return isoDay(d);
};

const getWeekMonday = (baseIso: string) => {
  const d = new Date(baseIso + 'T00:00:00');
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return isoDay(d);
};

const MEMBER_DOT_CLASSES = [
  'bg-blue-500',
  'bg-purple-500',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-rose-500',
];

export function CeoTeamPulse({
  teammates,
  tasks,
  meetings,
  projects = [],
  priorityTaskRanks = {},
  taskLinksMap = {},
  initialPriorityFilter = 'all',
  initialSearchQuery,
  onOpenTaskPanel,
  onRefresh,
  hodDepartmentNames,
  hodMemberIds,
  hodDeptIds,
}: CeoTeamPulseProps) {
  const { searchQuery, userProfile } = useStore();
  const isCeo = canSetPriority(userProfile);
  const isHodScoped = Boolean((hodDepartmentNames && hodDepartmentNames.length > 0) || (hodMemberIds && hodMemberIds.length > 0));
  const canVerify = isCeo || isHodScoped;

  const now = today();
  const [selectedDate, setSelectedDate] = useState<string>(now);
  const [pulseMode, setPulseMode] = useState<'day' | 'week'>('day');
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'any_ceo' | 'P1' | 'P2' | 'P3'>(initialPriorityFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'completed'>('all');

  // Optimistic states
  const [localVerifications, setLocalVerifications] = useState<Record<number, 'verified' | 'rejected'>>({});
  const [localWarned, setLocalWarned] = useState<Record<number, boolean>>({});
  const [selectedUnscheduledIds, setSelectedUnscheduledIds] = useState<number[]>([]);

  // Required Redo reason modal
  const [redoTarget, setRedoTarget] = useState<WCTask | null>(null);
  const [redoReason, setRedoReason] = useState('');
  const [redoError, setRedoError] = useState('');
  const [redoBusy, setRedoBusy] = useState(false);

  React.useEffect(() => {
    setPriorityFilter(initialPriorityFilter);
  }, [initialPriorityFilter]);

  React.useEffect(() => {
    if (initialSearchQuery !== undefined) setSearch(initialSearchQuery);
  }, [initialSearchQuery]);

  const effectiveSearch = (search || searchQuery || '').trim().toLowerCase();

  const resolvePriorityLabel = (t: WCTask): string | null => {
    const direct = (t as any).ceo_priority;
    if (direct && ['P1', 'P2', 'P3'].includes(String(direct).toUpperCase())) return String(direct).toUpperCase();
    return priorityTaskRanks[Number(t.id)]?.label || null;
  };

  const deptScopedTeammates = useMemo(() => {
    return teammates.filter(u => {
      if (isHodScoped) {
        const inMembers = Boolean(hodMemberIds?.includes(String(u.id)));
        const inDeptName = Boolean(u.department && hodDepartmentNames?.includes(u.department));
        if (!inMembers && !inDeptName) return false;
      }
      if (selectedDept !== 'all' && u.department !== selectedDept) return false;
      if (!effectiveSearch) return true;
      const inName = u.name.toLowerCase().includes(effectiveSearch);
      const inRole = Boolean(u.role && u.role.toLowerCase().includes(effectiveSearch));
      const inDept = Boolean(u.department && u.department.toLowerCase().includes(effectiveSearch));
      return inName || inRole || inDept;
    });
  }, [teammates, isHodScoped, hodMemberIds, hodDepartmentNames, selectedDept, effectiveSearch]);

  const departments = useMemo(
    () => Array.from(new Set(deptScopedTeammates.map(u => u.department).filter((d): d is string => Boolean(d)))),
    [deptScopedTeammates]
  );

  // Scoped base tasks respecting HOD department boundary + filters
  const deptAndFilterTasks = useMemo(() => {
    return tasks.filter(t => {
      if (isHodScoped && hodDeptIds && hodDeptIds.length > 0) {
        const linkDeptId = taskLinksMap[String(t.id)]?.department?.id;
        const assigneeInDept = hodMemberIds?.includes(String(t.assigned_to_id || ''));
        if (linkDeptId != null) {
          if (!hodDeptIds.includes(Number(linkDeptId))) return false;
        } else if (!assigneeInDept) {
          return false;
        }
      }
      if (selectedProjectId === 'general' && (t.project_id || t.project_name)) return false;
      if (selectedProjectId !== 'all' && selectedProjectId !== 'general' && String(t.project_id || '') !== selectedProjectId) return false;
      const lbl = resolvePriorityLabel(t);
      if (priorityFilter === 'any_ceo' && !['P1', 'P2', 'P3'].includes(lbl || '')) return false;
      if (['P1', 'P2', 'P3'].includes(priorityFilter) && lbl !== priorityFilter) return false;
      if (statusFilter === 'open' && isDoneStatus(t.status)) return false;
      if (statusFilter === 'completed' && !isDoneStatus(t.status)) return false;
      if (localVerifications[t.id] === 'rejected') return false;
      if (effectiveSearch) {
        const link = taskLinksMap[String(t.id)];
        const hay = `${lbl || ''} ${link?.full_code || ''} ${t.title} ${t.parent_title || ''} ${t.project_name || ''} ${t.assigned_to_name || ''}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, isHodScoped, hodDeptIds, hodMemberIds, taskLinksMap, selectedProjectId, priorityFilter, statusFilter, effectiveSearch, localVerifications, priorityTaskRanks]);

  // Top Employee Summary Cards for selectedDate (shows % completed vs % pending)
  const employeeStats = useMemo(() => {
    return deptScopedTeammates.map(u => {
      const uid = String(u.id);
      const dayTasks = deptAndFilterTasks.filter(t => String(t.assigned_to_id) === uid && isTaskForDate(t, selectedDate));
      const total = dayTasks.length;
      const done = dayTasks.filter(t => isDoneStatus(t.status)).length;
      const pending = total - done;
      const completedPct = total > 0 ? Math.round((done / total) * 100) : 0;
      const pendingPct = total > 0 ? 100 - completedPct : 0;
      return { user: u, total, done, pending, completedPct, pendingPct };
    });
  }, [deptScopedTeammates, deptAndFilterTasks, selectedDate]);

  const focusedTeammates = useMemo(() => {
    if (selectedEmpId === 'all') return deptScopedTeammates;
    return deptScopedTeammates.filter(u => String(u.id) === selectedEmpId);
  }, [deptScopedTeammates, selectedEmpId]);

  const weekDates = useMemo(() => {
    const mon = getWeekMonday(selectedDate);
    return Array.from({ length: 7 }, (_, i) => shiftIsoDate(mon, i));
  }, [selectedDate]);

  // Columns depend on Daily (Team members) vs Weekly (Mon-Sun)
  const gridColumns: TimelineColumn[] = useMemo(() => {
    if (pulseMode === 'day') {
      return focusedTeammates.map((u, idx) => {
        const st = employeeStats.find(s => String(s.user.id) === String(u.id));
        return {
          key: `emp-${u.id}`,
          label: u.name.split(' ')[0] || u.name,
          subLabel: st ? `${st.done}/${st.total} (${st.completedPct}%)` : u.department || '',
          accentDotClass: MEMBER_DOT_CLASSES[idx % MEMBER_DOT_CLASSES.length],
          assigneeId: Number(u.id),
          dateStr: selectedDate,
        };
      });
    }
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return weekDates.map((dStr, i) => {
      const dObj = new Date(dStr + 'T00:00:00');
      return {
        key: `day-${dStr}`,
        label: `${dayLabels[i]} ${dObj.getDate()}`,
        subLabel: formatISTDate(dStr),
        isToday: dStr === now,
        dateStr: dStr,
      };
    });
  }, [pulseMode, focusedTeammates, employeeStats, selectedDate, weekDates, now]);

  const visibleMemberSet = useMemo(() => new Set(focusedTeammates.map(u => String(u.id))), [focusedTeammates]);
  const taskById = useMemo(() => {
    const m = new Map<number, WCTask>();
    for (const t of tasks) m.set(Number(t.id), t);
    return m;
  }, [tasks]);

  // Map tasks for either selectedDate (Daily) or weekDates (Weekly)
  const { scheduledGridTasks, unscheduledGridTasks } = useMemo(() => {
    const dateSet = new Set(pulseMode === 'day' ? [selectedDate] : weekDates);
    const sched: TimelineTaskItem[] = [];
    const unsched: TimelineTaskItem[] = [];

    for (const t of deptAndFilterTasks) {
      if (!visibleMemberSet.has(String(t.assigned_to_id || ''))) continue;
      const tDate = (t.scheduled_date || t.deadline || '').slice(0, 10);
      // Auto-pushed leftovers stay off the time grid until the person plans them again.
      if (!isDoneStatus(t.status) && t.pushed_to_next_day) continue;
      const isRelevant = isDoneStatus(t.status)
        ? dateSet.has(completionDayOf(t))
        : (dateSet.has(tDate) || (pulseMode === 'day' && !t.scheduled_start_time && !tDate));
      if (!isRelevant) continue;

      const link = taskLinksMap[String(t.id)];
      const projName = t.project_name || (t.project_id ? projects.find(p => Number(p.id) === Number(t.project_id))?.name : null);
      const effVer = localVerifications[t.id] ?? (t as any).verification_status ?? null;
      const effWarn = localWarned[t.id] ?? Boolean((t as any).ceo_warned);
      const item: TimelineTaskItem = {
        id: Number(t.id),
        title: t.title,
        cleanTitle: stripTaskCodePrefix(t.title, link?.full_code),
        parentTitle: t.parent_title || null,
        status: t.status,
        verification_status: effVer,
        ceo_warned: effWarn,
        priorityLabel: resolvePriorityLabel(t),
        code: link?.full_code || null,
        projectName: projName || null,
        assigneeId: t.assigned_to_id ? Number(t.assigned_to_id) : null,
        assigneeName: t.assigned_to_name || teammates.find(u => Number(u.id) === Number(t.assigned_to_id))?.name || null,
        scheduledDate: (t.scheduled_date || t.deadline || '').slice(0, 10) || selectedDate,
        deadline: t.deadline,
        startTime: t.scheduled_start_time ? t.scheduled_start_time.slice(0, 5) : null,
        endTime: t.scheduled_end_time ? t.scheduled_end_time.slice(0, 5) : null,
        pushedToNextDay: Boolean(t.pushed_to_next_day),
        pushedFromDate: t.pushed_from_date,
        pushedToDate: t.pushed_to_date,
        extendedTime: t.extended_time ?? null,
        raw: t,
      };
      if (item.startTime) sched.push(item);
      else unsched.push(item);
    }
    return { scheduledGridTasks: sched, unscheduledGridTasks: unsched };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deptAndFilterTasks, visibleMemberSet, pulseMode, selectedDate, weekDates, taskLinksMap, projects, localVerifications, localWarned, teammates]);

  const gridMeetings: TimelineMeetingItem[] = useMemo(() => {
    const dateSet = new Set(pulseMode === 'day' ? [selectedDate] : weekDates);
    return meetings
      .filter(m => m.status !== 'cancelled' && dateSet.has((m.date || '').slice(0, 10)) && m.time)
      .map(m => {
        const pIds: Array<string | number> = [];
        if (m.owner_id != null) pIds.push(m.owner_id);
        for (const p of m.participants || []) {
          if (p.user_id != null && p.status !== 'declined') pIds.push(p.user_id);
        }
        return {
          id: m.id,
          title: m.title,
          date: m.date,
          startTime: String(m.time).slice(0, 5),
          endTime: m.end_time ? String(m.end_time).slice(0, 5) : null,
          assigneeIds: pIds,
          raw: m,
        };
      });
  }, [meetings, pulseMode, selectedDate, weekDates]);

  const handleDropTask = async (
    taskId: number,
    targetDate: string,
    startTime: string,
    endTime: string,
    targetAssigneeId?: number
  ) => {
    const task = taskById.get(taskId);
    if (!task) return;
    try {
      await workcenterService.updateTask(taskId, {
        scheduled_date: targetDate,
        scheduled_start_time: startTime,
        scheduled_end_time: endTime,
        ...(targetAssigneeId && Number(task.assigned_to_id) !== Number(targetAssigneeId)
          ? { assigned_to_id: targetAssigneeId }
          : {}),
      });
      onRefresh?.();
      window.dispatchEvent(new Event('task:created'));
      window.dispatchEvent(new Event('cos:changed'));
    } catch {
      /* ignore */
    }
  };

  const handleQuickAddSlot = (targetDate: string, startTime: string, endTime: string, targetAssigneeId?: number) => {
    window.dispatchEvent(
      new CustomEvent('cos:quick-add', {
        detail: {
          date: targetDate,
          start_time: startTime,
          end_time: endTime,
          assigneeId: targetAssigneeId || (selectedEmpId !== 'all' ? Number(selectedEmpId) : undefined),
        },
      })
    );
  };

  const submitRedo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redoTarget) return;
    const reason = redoReason.trim();
    if (!reason) {
      setRedoError('Please enter a short reason explaining what needs to be redone.');
      return;
    }
    setRedoBusy(true);
    setRedoError('');
    try {
      setLocalVerifications(prev => ({ ...prev, [redoTarget.id]: 'rejected' }));
      await workcenterService.updateTask(redoTarget.id, {
        status: 'in_progress',
        verification_status: 'rejected',
        verification_note: reason,
      });
      setRedoTarget(null);
      setRedoReason('');
      onRefresh?.();
      window.dispatchEvent(new Event('cos:changed'));
      window.dispatchEvent(new Event('task:created'));
    } catch (err: any) {
      setRedoError(err?.message || 'Failed to request redo.');
    } finally {
      setRedoBusy(false);
    }
  };

  const allUnschedSelected =
    unscheduledGridTasks.length > 0 && unscheduledGridTasks.every(t => selectedUnscheduledIds.includes(t.id));

  const renderTaskExtraActions = (item: TimelineTaskItem) => {
    const done = isDoneStatus(item.status);
    const verified = item.verification_status === 'verified';
    const rawTask = taskById.get(item.id);
    if (!done && !isCeo) return null;

    return (
      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1">
        {done && !verified && canVerify && (
          <>
            <button
              type="button"
              onClick={async () => {
                setLocalVerifications(prev => ({ ...prev, [item.id]: 'verified' }));
                await workcenterService.updateTask(item.id, { verification_status: 'verified' }).catch(() => {});
                onRefresh?.();
                window.dispatchEvent(new Event('cos:changed'));
                window.dispatchEvent(new Event('task:created'));
              }}
              className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
              title="Verify task completion"
            >
              <CheckCircle2 size={9} /> Verify
            </button>
            <button
              type="button"
              onClick={() => {
                if (rawTask) {
                  setRedoTarget(rawTask);
                  setRedoReason('');
                  setRedoError('');
                }
              }}
              className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 text-[9.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
              title="Send back for redo with a reason"
            >
              <RotateCcw size={9} /> Redo
            </button>
          </>
        )}
        {!done && isCeo && (
          <button
            type="button"
            onClick={async () => {
              const nextWarn = !item.ceo_warned;
              setLocalWarned(prev => ({ ...prev, [item.id]: nextWarn }));
              await workcenterService.updateTask(item.id, { ceo_warned: nextWarn }).catch(() => {});
              onRefresh?.();
            }}
            className={cn(
              'px-1.5 py-0.5 rounded text-[9.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer',
              item.ceo_warned
                ? 'bg-accent-red text-white'
                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300'
            )}
            title={item.ceo_warned ? 'Remove CEO warning' : 'Warn employee on this task'}
          >
            <AlertTriangle size={9} /> {item.ceo_warned ? 'Warned' : 'Warn'}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4 normal-case">
      {/* Top Employee Percentage Cards (Pranish, Ashni, etc.) */}
      <div className="bg-background-secondary border border-border-subtle rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
            <Users size={13} className="text-accent-blue" />
            Team Snapshot · {selectedDate === now ? 'Today' : formatISTDate(selectedDate)}
          </div>
          {selectedEmpId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedEmpId('all')}
              className="text-[11px] font-semibold text-accent-blue hover:underline cursor-pointer"
            >
              Show All Employees ({deptScopedTeammates.length})
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {employeeStats.map(({ user, total, done, pending, completedPct, pendingPct }) => {
            const isSelected = selectedEmpId === String(user.id);
            return (
              <button
                key={user.id}
                type="button"
                onClick={() => setSelectedEmpId(prev => (prev === String(user.id) ? 'all' : String(user.id)))}
                className={cn(
                  'text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5',
                  isSelected
                    ? 'bg-accent-blue/10 border-accent-blue ring-1 ring-accent-blue/40'
                    : 'bg-background-primary border-border-subtle hover:border-accent-blue/50'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-text-primary truncate">{user.name}</span>
                  <span className="text-[10.5px] font-mono font-bold text-text-secondary shrink-0">
                    {done}/{total}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-border-subtle overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${completedPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-semibold">
                  <span className="text-emerald-600 dark:text-emerald-400">{completedPct}% Completed</span>
                  <span className="text-amber-600 dark:text-amber-400">{pendingPct}% Left ({pending})</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Date, Mode (Daily / Weekly), and Filters Toolbar */}
      <div className="bg-background-secondary border border-border-subtle rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center bg-background-primary border border-border-subtle rounded-lg p-0.5 text-[11px] mr-1">
            <button
              type="button"
              onClick={() => setPulseMode('day')}
              className={cn('px-2.5 py-1 rounded-md font-semibold cursor-pointer', pulseMode === 'day' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => setPulseMode('week')}
              className={cn('px-2.5 py-1 rounded-md font-semibold cursor-pointer', pulseMode === 'week' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
            >
              Weekly
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSelectedDate(d => shiftIsoDate(d, pulseMode === 'week' ? -7 : -1))}
            className="p-1.5 rounded-lg bg-background-primary border border-border-subtle hover:border-accent-blue text-text-secondary cursor-pointer"
            title="Previous"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(now)}
            className={cn(
              'px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer',
              selectedDate === now ? 'bg-accent-blue text-white border-accent-blue' : 'bg-background-primary border-border-subtle text-text-primary'
            )}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(d => shiftIsoDate(d, pulseMode === 'week' ? 7 : 1))}
            className="p-1.5 rounded-lg bg-background-primary border border-border-subtle hover:border-accent-blue text-text-secondary cursor-pointer"
            title="Next"
          >
            <ChevronRight size={14} />
          </button>
          <input
            type="date"
            aria-label="Pick date"
            value={selectedDate}
            onChange={e => e.target.value && setSelectedDate(e.target.value)}
            className="px-2 py-1 bg-background-primary border border-border-subtle rounded-lg text-xs font-semibold text-text-primary outline-none cursor-pointer"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search task, code, employee..."
              className="w-full pl-8 pr-2.5 py-1.5 bg-background-primary border border-border-subtle focus:border-accent-blue rounded-lg text-xs text-text-primary outline-none"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value as any)}
            className="px-2 py-1.5 bg-background-primary border border-border-subtle rounded-lg text-xs font-semibold text-text-primary outline-none"
          >
            <option value="all">All Priorities</option>
            <option value="any_ceo">CEO P1–P3</option>
            <option value="P1">P1 Only</option>
            <option value="P2">P2 Only</option>
            <option value="P3">P3 Only</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="px-2 py-1.5 bg-background-primary border border-border-subtle rounded-lg text-xs font-semibold text-text-primary outline-none"
          >
            <option value="all">All Status</option>
            <option value="open">Open / Left</option>
            <option value="completed">Completed</option>
          </select>

          {!isHodScoped && departments.length > 0 && (
            <select
              value={selectedDept}
              onChange={e => setSelectedDept(e.target.value)}
              className="px-2 py-1.5 bg-background-primary border border-border-subtle rounded-lg text-xs text-text-primary outline-none"
            >
              <option value="all">All Departments</option>
              {departments.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          )}

          <select
            value={selectedProjectId}
            onChange={e => setSelectedProjectId(e.target.value)}
            className="px-2 py-1.5 bg-background-primary border border-border-subtle rounded-lg text-xs text-text-primary outline-none"
          >
            <option value="all">All Projects</option>
            <option value="general">General</option>
            {projects.map(p => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
          </select>
        </div>
      </div>

      {/* Unified 9 AM -> 12 AM Drag & Drop Timeline Calendar */}
      {gridColumns.length === 0 ? (
        <div className="p-8 text-center text-xs text-text-secondary border border-border-subtle rounded-2xl bg-background-secondary">
          <CalendarDays className="w-6 h-6 mx-auto mb-2 opacity-60" />
          No team members match the current filter.
        </div>
      ) : (
        <TimelineScheduleGrid
          mode={pulseMode}
          activeDate={selectedDate}
          columns={gridColumns}
          tasks={scheduledGridTasks}
          meetings={gridMeetings}
          unscheduledTasks={unscheduledGridTasks}
          startHour={9}
          endHour={23}
          canDrag={true}
          canQuickAdd={true}
          onDropTask={handleDropTask}
          onQuickAddSlot={handleQuickAddSlot}
          onTaskClick={item => {
            const raw = taskById.get(item.id);
            if (raw) onOpenTaskPanel(raw);
          }}
          renderTaskExtraActions={renderTaskExtraActions}
          selectedUnscheduledIds={isCeo ? selectedUnscheduledIds : undefined}
          onToggleUnscheduledSelect={
            isCeo
              ? id => setSelectedUnscheduledIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
              : undefined
          }
          unscheduledHeaderActions={
            isCeo ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedUnscheduledIds(allUnschedSelected ? [] : unscheduledGridTasks.map(t => t.id))
                  }
                  className="px-2 py-1 rounded-lg border border-border-subtle bg-background-primary text-[11px] font-semibold text-text-primary hover:border-accent-blue cursor-pointer"
                >
                  {allUnschedSelected ? 'Clear Selection' : `Select All (${unscheduledGridTasks.length})`}
                </button>
                {selectedUnscheduledIds.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ids = [...selectedUnscheduledIds];
                      setLocalWarned(prev => {
                        const next = { ...prev };
                        ids.forEach(id => { next[id] = true; });
                        return next;
                      });
                      await workcenterService.bulkWarn(ids, true).catch(() => {});
                      setSelectedUnscheduledIds([]);
                      onRefresh?.();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-accent-red text-white text-[11px] font-bold inline-flex items-center gap-1 hover:opacity-90 cursor-pointer"
                  >
                    <AlertTriangle size={11} /> Warn Selected ({selectedUnscheduledIds.length})
                  </button>
                )}
              </div>
            ) : null
          }
        />
      )}

      {/* Mandatory Short Reason Modal on Redo */}
      <Dialog open={!!redoTarget} onOpenChange={open => { if (!open && !redoBusy) setRedoTarget(null); }}>
        <DialogContent className="max-w-md bg-background-primary border-border-subtle z-[9999]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-text-primary flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-rose-500" />
              Request Redo — Reason Required
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submitRedo} className="space-y-3">
            <div className="text-xs text-text-secondary">
              Tell <b className="text-text-primary">{redoTarget?.assigned_to_name || 'the assignee'}</b> why <b className="text-text-primary">&ldquo;{redoTarget?.title}&rdquo;</b> needs to be redone:
            </div>
            <textarea
              autoFocus
              rows={3}
              value={redoReason}
              onChange={e => setRedoReason(e.target.value)}
              placeholder="Write a short clear reason (e.g. Missing client numbers, test case failed)..."
              className="w-full rounded-xl border border-border-subtle bg-background-secondary p-2.5 text-xs text-text-primary outline-none focus:border-accent-blue"
              required
            />
            {redoError && <div className="text-xs text-accent-red font-medium">{redoError}</div>}
            <DialogFooter className="gap-2">
              <button
                type="button"
                disabled={redoBusy}
                onClick={() => setRedoTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-border-subtle text-xs font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={redoBusy}
                className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {redoBusy ? 'Sending…' : 'Send Back for Redo'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

'use client';

import React, { useMemo, useState } from 'react';
import {
  Clock,
  Video,
  Plus,
  Search,
  Send,
  CheckCircle2,
  AlertCircle,
  CalendarDays,
  FolderKanban,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { formatISTDate } from '@/utils/date';
import { WCTask, workcenterService } from '@/services/workcenter';
import { TaskLinkInfo } from '@/services/departmentTargets';
import { Meeting, Project } from '@/types';
import { isoDay, today } from './Widgets';
import { TeammateUser } from './QuickAddTaskInput';
import { PriorityBadge } from '@/components/timeline/PriorityChip';
import { formatPushedRange, stripTaskCodePrefix } from '@/components/targets/ui';
import { useStore } from '@/lib/store';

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

const isCompletedOnDate = (t: WCTask, targetDate: string): boolean => {
  if (!isDoneStatus(t.status)) return false;
  return completionDayOf(t) === targetDate;
};

const isOpenOnDate = (t: WCTask, targetDate: string): boolean => {
  if (isDoneStatus(t.status)) return false;
  const sched = (t.scheduled_date || '').slice(0, 10);
  const due = (t.deadline || '').slice(0, 10);
  const pushedFrom = (t.pushed_from_date || '').slice(0, 10);
  return sched === targetDate || due === targetDate || pushedFrom === targetDate;
};

const toMinutes = (hhmm?: string | null): number | null => {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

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
  onAssignToTeammate,
  onRefresh,
  hodDepartmentNames,
  hodMemberIds,
  hodDeptIds,
}: CeoTeamPulseProps) {
  const { searchQuery } = useStore();
  const [localVerifications, setLocalVerifications] = useState<Record<number, 'verified' | 'rejected'>>({});
  const now = today();
  const yesterday = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return isoDay(d);
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(now);
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'any_ceo' | 'P1' | 'P2' | 'P3'>(initialPriorityFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'completed'>('all');
  const [noteTaskId, setNoteTaskId] = useState<number | null>(null);
  const [noteText, setNoteText] = useState('');
  const [sendingNote, setSendingNote] = useState(false);

  React.useEffect(() => {
    setPriorityFilter(initialPriorityFilter);
  }, [initialPriorityFilter]);

  React.useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearch(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const isViewingToday = selectedDate === now;
  const isViewingYesterday = selectedDate === yesterday;
  const isPriorityScoped = priorityFilter !== 'all';
  const dateLabel = isPriorityScoped
    ? (priorityFilter === 'any_ceo' ? 'All P1–P3 Priorities' : `${priorityFilter} Priority`)
    : isViewingToday
      ? 'Today'
      : isViewingYesterday
        ? 'Yesterday'
        : formatISTDate(selectedDate);

  const currentTime = new Date();
  const currentMins = currentTime.getHours() * 60 + currentTime.getMinutes();

  const effectiveSearch = (search || searchQuery || '').trim().toLowerCase();
  const isHodScoped = Boolean((hodDepartmentNames && hodDepartmentNames.length > 0) || (hodMemberIds && hodMemberIds.length > 0));
  const departments = Array.from(new Set(
    teammates
      .filter(u => !isHodScoped || (hodMemberIds?.includes(String(u.id))) || (u.department && hodDepartmentNames?.includes(u.department)))
      .map(u => u.department)
      .filter((d): d is string => Boolean(d))
  ));

  const resolvePriorityLabel = (t: WCTask): string | null => {
    const direct = (t as any).ceo_priority;
    if (direct && ['P1', 'P2', 'P3'].includes(String(direct).toUpperCase())) return String(direct).toUpperCase();
    const linked = priorityTaskRanks[Number(t.id)]?.label;
    return linked || null;
  };

  const prioSortWeight = (t: WCTask) => {
    const lbl = resolvePriorityLabel(t);
    return lbl === 'P1' ? 1 : lbl === 'P2' ? 2 : lbl === 'P3' ? 3 : 9;
  };

  const matchesProject = (t: WCTask) => {
    if (selectedProjectId === 'all') return true;
    if (selectedProjectId === 'general') return !t.project_id && !t.project_name;
    return String(t.project_id || '') === selectedProjectId;
  };

  const matchesPriorityFilter = (t: WCTask) => {
    const lbl = resolvePriorityLabel(t);
    if (priorityFilter === 'all') return true;
    if (priorityFilter === 'any_ceo') return lbl === 'P1' || lbl === 'P2' || lbl === 'P3';
    return lbl === priorityFilter;
  };

  const matchesUserSearch = (u: TeammateUser) => {
    if (!effectiveSearch) return true;
    return (
      u.name.toLowerCase().includes(effectiveSearch) ||
      Boolean(u.role && u.role.toLowerCase().includes(effectiveSearch)) ||
      Boolean(u.department && u.department.toLowerCase().includes(effectiveSearch))
    );
  };

  const matchesTaskSearch = (t: WCTask) => {
    if (!effectiveSearch) return true;
    const lbl = resolvePriorityLabel(t) || '';
    const link = taskLinksMap[String(t.id)];
    const objTitle = priorityTaskRanks[Number(t.id)]?.objectiveTitle || '';
    const hay = `${lbl} ${link?.full_code || ''} ${link?.objective_full_code || ''} ${link?.title || ''} ${objTitle} ${t.title || ''} ${t.project_name || ''} ${t.assigned_to_name || ''}`.toLowerCase();
    return hay.includes(effectiveSearch);
  };

  const candidateTasksForDateOrPriority = useMemo(() => {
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
      if (!matchesProject(t) || !matchesPriorityFilter(t)) return false;
      if (isPriorityScoped) return true;
      return isDoneStatus(t.status) ? isCompletedOnDate(t, selectedDate) : isOpenOnDate(t, selectedDate);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, selectedDate, selectedProjectId, priorityFilter, priorityTaskRanks, isHodScoped, hodDeptIds, hodMemberIds, taskLinksMap]);

  const filteredTeammates = teammates.filter(u => {
    if (isHodScoped) {
      const inMembers = Boolean(hodMemberIds?.includes(String(u.id)));
      const inDeptName = Boolean(u.department && hodDepartmentNames?.includes(u.department));
      if (!inMembers && !inDeptName) return false;
    }
    if (selectedEmpId !== 'all' && String(u.id) !== selectedEmpId) return false;
    if (selectedDept !== 'all' && u.department !== selectedDept) return false;
    const userTasks = candidateTasksForDateOrPriority.filter(t => String(t.assigned_to_id) === String(u.id));
    const hasMatchingTask = effectiveSearch
      ? userTasks.some(t => matchesTaskSearch(t))
      : userTasks.length > 0;
    if (isPriorityScoped && selectedEmpId === 'all' && !hasMatchingTask) return false;
    if (!effectiveSearch) return true;
    return matchesUserSearch(u) || hasMatchingTask;
  });

  const visibleMemberIds = useMemo(() => new Set(filteredTeammates.map(u => String(u.id))), [filteredTeammates]);

  const teammateById = useMemo(() => {
    const m = new Map<string, TeammateUser>();
    for (const u of teammates) m.set(String(u.id), u);
    return m;
  }, [teammates]);

  const visibleScopedTasks = useMemo(() => {
    return candidateTasksForDateOrPriority.filter(t => {
      const uid = String(t.assigned_to_id || '');
      if (!visibleMemberIds.has(uid)) return false;
      if (!effectiveSearch) return true;
      const owner = teammateById.get(uid);
      if (owner && matchesUserSearch(owner)) return true;
      return matchesTaskSearch(t);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidateTasksForDateOrPriority, visibleMemberIds, effectiveSearch, teammateById]);

  const teamInProgressDate = useMemo(
    () => visibleScopedTasks.filter(t => !isDoneStatus(t.status)),
    [visibleScopedTasks]
  );

  const teamCompletedDate = useMemo(
    () => visibleScopedTasks.filter(t => isDoneStatus(t.status)),
    [visibleScopedTasks]
  );

  const teamMeetingsDate = useMemo(
    () => meetings.filter(m => m.date === selectedDate && m.status !== 'cancelled'),
    [meetings, selectedDate]
  );

  // Project progress breakdown for the chosen date (or active priority filter)
  const projectBreakdown = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; open: number; done: number }>();
    for (const t of tasks) {
      if (!visibleMemberIds.has(String(t.assigned_to_id)) || !matchesPriorityFilter(t)) continue;
      if (!isPriorityScoped && !(isDoneStatus(t.status) ? isCompletedOnDate(t, selectedDate) : isOpenOnDate(t, selectedDate))) continue;
      const done = isDoneStatus(t.status);
      const pid = t.project_id ? String(t.project_id) : 'general';
      const pname = t.project_name || projects.find(p => String(p.id) === pid)?.name || 'General';
      const entry = counts.get(pid) || { id: pid, name: pname, open: 0, done: 0 };
      if (done) entry.done += 1;
      else entry.open += 1;
      counts.set(pid, entry);
    }
    return Array.from(counts.values()).sort((a, b) => (b.open + b.done) - (a.open + a.done));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, projects, visibleMemberIds, selectedDate, priorityFilter]);

  const sendCeoInstruction = async (task: WCTask, customMessage?: string) => {
    const content = (customMessage ?? noteText).trim();
    if (!content) return;
    setSendingNote(true);
    try {
      await workcenterService.addComment(task.id, { content: `[CEO Update] ${content}` });
      setNoteText('');
      setNoteTaskId(null);
      onRefresh?.();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
    } catch (err) {
      console.error('Failed to send CEO instruction:', err);
    } finally {
      setSendingNote(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 normal-case">
      {/* Top Team Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 bg-background-secondary border border-border-subtle rounded-2xl flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">Members</span>
          <b className="text-2xl font-black text-text-primary">{filteredTeammates.length}</b>
        </div>
        <div className="p-3.5 bg-background-secondary border border-border-subtle rounded-2xl flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">Open / Left ({dateLabel})</span>
          <b className="text-2xl font-black text-accent-blue">{teamInProgressDate.length}</b>
        </div>
        <div className="p-3.5 bg-background-secondary border border-border-subtle rounded-2xl flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">Achieved ({dateLabel})</span>
          <b className="text-2xl font-black text-emerald-500">{teamCompletedDate.length}</b>
        </div>
        <div className="p-3.5 bg-background-secondary border border-border-subtle rounded-2xl flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider">Meetings ({dateLabel})</span>
          <b className="text-2xl font-black text-purple-500">{teamMeetingsDate.length}</b>
        </div>
      </div>

      {/* Date Switcher + Filter Controls */}
      <div className="bg-background-secondary border border-border-subtle rounded-2xl p-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Date Selector: Yesterday, Today, or Particular Date */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-text-secondary uppercase tracking-wider inline-flex items-center gap-1 mr-1">
              <CalendarDays size={13} className="text-accent-blue" /> Date:
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(yesterday)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                isViewingYesterday
                  ? 'bg-accent-blue text-white border-accent-blue'
                  : 'bg-background-primary text-text-secondary border-border-subtle hover:text-text-primary'
              )}
            >
              Yesterday
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(now)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                isViewingToday
                  ? 'bg-accent-blue text-white border-accent-blue'
                  : 'bg-background-primary text-text-secondary border-border-subtle hover:text-text-primary'
              )}
            >
              Today
            </button>
            <input
              type="date"
              aria-label="Select particular date"
              value={selectedDate}
              onChange={e => e.target.value && setSelectedDate(e.target.value)}
              className="px-2.5 py-1 bg-background-primary border border-border-subtle focus:border-accent-blue rounded-lg text-xs font-semibold text-text-primary outline-none cursor-pointer"
            />
          </div>

          {/* Open / Completed / All toggle */}
          <div className="inline-flex items-center bg-background-primary border border-border-subtle rounded-lg p-0.5 text-[11px]">
            {([
              ['all', `All (${teamInProgressDate.length + teamCompletedDate.length})`],
              ['open', `Open (${teamInProgressDate.length})`],
              ['completed', `Completed (${teamCompletedDate.length})`],
            ] as const).map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={cn(
                  'px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors',
                  statusFilter === key ? 'bg-accent-blue text-white' : 'text-text-secondary hover:text-text-primary'
                )}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Employee / Department / Project / Priority Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search employee, P1/P2/P3 or code..."
                className="w-full pl-8 pr-3 py-1.5 bg-background-primary border border-border-subtle focus:border-accent-blue rounded-xl text-xs text-text-primary outline-none"
              />
            </div>

            <select
              value={priorityFilter}
              onChange={e => setPriorityFilter(e.target.value as any)}
              aria-label="Filter by priority"
              className={cn(
                'px-2.5 py-1.5 bg-background-primary border rounded-xl text-xs outline-none font-semibold',
                priorityFilter !== 'all' ? 'border-accent-blue text-accent-blue' : 'border-border-subtle text-text-primary'
              )}
            >
              <option value="all">All Tasks ({selectedDate === now ? 'Today' : formatISTDate(selectedDate)})</option>
              <option value="any_ceo">CEO Priorities Only (P1–P3)</option>
              <option value="P1">P1 Only</option>
              <option value="P2">P2 Only</option>
              <option value="P3">P3 Only</option>
            </select>

            <select
              value={selectedEmpId}
              onChange={e => setSelectedEmpId(e.target.value)}
              aria-label="Filter by employee"
              className="px-2.5 py-1.5 bg-background-primary border border-border-subtle rounded-xl text-xs text-text-primary outline-none"
            >
              <option value="all">All Employees</option>
              {teammates.map(u => (
                <option key={u.id} value={String(u.id)}>{u.name}</option>
              ))}
            </select>

            {departments.length > 0 && (
              <select
                value={selectedDept}
                onChange={e => setSelectedDept(e.target.value)}
                aria-label="Filter by department"
                className="px-2.5 py-1.5 bg-background-primary border border-border-subtle rounded-xl text-xs text-text-primary outline-none"
              >
                <option value="all">All Departments</option>
                {departments.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            )}

            <select
              value={selectedProjectId}
              onChange={e => setSelectedProjectId(e.target.value)}
              aria-label="Filter by project"
              className="px-2.5 py-1.5 bg-background-primary border border-border-subtle rounded-xl text-xs text-text-primary outline-none"
            >
              <option value="all">All Projects</option>
              <option value="general">General (No Project)</option>
              {projects.map(p => (
                <option key={p.id} value={String(p.id)}>{p.name}</option>
              ))}
            </select>
          </div>

          <span className="text-xs text-text-secondary">
            Showing {filteredTeammates.length} member{filteredTeammates.length !== 1 ? 's' : ''} · {isPriorityScoped ? `${dateLabel} across schedule` : `${dateLabel} (${selectedDate})`}
          </span>
        </div>

        {/* Clickable Project Breakdown for the selected date */}
        {projectBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-subtle/60">
            <span className="text-[10.5px] font-bold text-text-secondary uppercase tracking-wider inline-flex items-center gap-1 mr-1">
              <FolderKanban size={12} className="text-accent-blue" /> Projects:
            </span>
            {projectBreakdown.map(pb => {
              const active = selectedProjectId === pb.id;
              return (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => setSelectedProjectId(active ? 'all' : pb.id)}
                  className={cn(
                    'text-[11px] px-2.5 py-0.5 rounded-full border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                    active
                      ? 'bg-accent-blue text-white border-accent-blue'
                      : 'bg-background-primary text-text-primary border-border-subtle hover:border-accent-blue/50'
                  )}
                >
                  <span>{pb.name}</span>
                  <span className={cn('font-mono text-[10px]', active ? 'text-white/90' : 'text-emerald-600 dark:text-emerald-400')}>
                    {pb.done} done
                  </span>
                  <span className={cn('font-mono text-[10px]', active ? 'text-white/90' : 'text-amber-600 dark:text-amber-400')}>
                    · {pb.open} left
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Employee Cards: Who is doing what, when, priority label, project, and what achieved */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredTeammates.map(u => {
          const activeOnDate = teamInProgressDate
            .filter(t => String(t.assigned_to_id) === String(u.id))
            .sort((a, b) =>
              prioSortWeight(a) - prioSortWeight(b) ||
              (a.scheduled_start_time || '99:99').localeCompare(b.scheduled_start_time || '99:99')
            );

          const completedOnDate = teamCompletedDate
            .filter(t => String(t.assigned_to_id) === String(u.id))
            .sort((a, b) =>
              prioSortWeight(a) - prioSortWeight(b) ||
              (a.scheduled_start_time || '99:99').localeCompare(b.scheduled_start_time || '99:99')
            );

          const shownOpen = statusFilter === 'completed' ? [] : activeOnDate;
          const shownCompleted = statusFilter === 'open' ? [] : completedOnDate;

          const carryOverTask = isViewingToday
            ? activeOnDate.find(t => {
                const endM = toMinutes(t.scheduled_end_time);
                return endM !== null && endM <= currentMins;
              })
            : undefined;
          const currentSlotTask = isViewingToday
            ? activeOnDate.find(t => {
                const startM = toMinutes(t.scheduled_start_time);
                const endM = toMinutes(t.scheduled_end_time) ?? (startM !== null ? startM + 60 : null);
                return startM !== null && endM !== null && currentMins >= startM && currentMins < endM;
              })
            : undefined;

          const userMeetings = teamMeetingsDate.filter(
            m =>
              String(m.owner_id) === String(u.id) ||
              m.participants?.some(p => String(p.user_id) === String(u.id)) ||
              m.attendees?.includes(u.name)
          );

          let liveStatusLabel = `${completedOnDate.length} achieved · ${activeOnDate.length} left`;
          let liveStatusCls = 'bg-background-primary text-text-secondary border-border-subtle';
          if (isViewingToday) {
            if (carryOverTask) {
              liveStatusLabel = `Still working (${carryOverTask.scheduled_start_time || ''}–${carryOverTask.scheduled_end_time || ''})`;
              liveStatusCls = 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
            } else if (currentSlotTask) {
              liveStatusLabel = `Working now (${currentSlotTask.scheduled_start_time}–${currentSlotTask.scheduled_end_time || ''})`;
              liveStatusCls = 'bg-accent-blue/15 text-accent-blue border-accent-blue/30';
            } else if (activeOnDate.length === 0 && completedOnDate.length > 0) {
              liveStatusLabel = `All ${completedOnDate.length} achieved`;
              liveStatusCls = 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
            } else if (activeOnDate.length === 0 && completedOnDate.length === 0) {
              liveStatusLabel = 'No active slot';
            }
          } else if (completedOnDate.length > 0 && activeOnDate.length === 0) {
            liveStatusCls = 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
          }

          return (
            <div
              key={u.id}
              className="bg-background-secondary border border-border-subtle rounded-2xl p-4 flex flex-col gap-3"
            >
              {/* Employee Heading + Status */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {u.avatar ? (
                    <img src={u.avatar} alt={u.name} className="w-10 h-10 rounded-full object-cover shrink-0 ring-2 ring-border-subtle" />
                  ) : (
                    <span className="w-10 h-10 rounded-full bg-accent-blue/15 text-accent-blue flex items-center justify-center text-xs font-bold shrink-0">
                      {u.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-text-primary truncate">{u.name}</h4>
                    <p className="text-[11px] text-text-secondary truncate">
                      {u.role || 'Teammate'} {u.department ? `· ${u.department}` : ''}
                    </p>
                  </div>
                </div>
                <span className={cn('text-[10.5px] font-bold px-2.5 py-1 rounded-lg border shrink-0', liveStatusCls)}>
                  {liveStatusLabel}
                </span>
              </div>

              {/* Open / Not Completed Tasks */}
              {statusFilter !== 'completed' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] font-bold text-text-secondary uppercase tracking-wider">
                    <span>Open / Pending ({activeOnDate.length} left)</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {completedOnDate.length} achieved
                    </span>
                  </div>

                  {shownOpen.length === 0 ? (
                    <p className="text-xs text-text-secondary italic py-1">
                      {completedOnDate.length > 0 ? `No remaining open tasks on ${dateLabel}.` : `No tasks scheduled or due on ${dateLabel}.`}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                      {shownOpen.map(t => {
                        const isCarry = carryOverTask && carryOverTask.id === t.id;
                        const isNow = currentSlotTask && currentSlotTask.id === t.id;
                        const pLabel = resolvePriorityLabel(t);
                        const link = taskLinksMap[String(t.id)];
                        const cleanTitle = stripTaskCodePrefix(t.title, link?.full_code);
                        const projName = t.project_name || (t.project_id ? projects.find(p => Number(p.id) === Number(t.project_id))?.name : null);
                        const pushedLabel = t.pushed_to_next_day ? formatPushedRange(t.pushed_from_date, t.pushed_to_date || t.scheduled_date) : '';

                        return (
                          <div
                            key={t.id}
                            className={cn(
                              'p-2.5 rounded-xl border space-y-1.5',
                              isCarry
                                ? 'bg-amber-500/5 border-amber-500/35'
                                : isNow
                                  ? 'bg-accent-blue/5 border-accent-blue/35'
                                  : 'bg-background-primary border-border-subtle'
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenTaskPanel(t)}
                                className="flex items-start gap-2 min-w-0 text-left cursor-pointer group flex-1"
                              >
                                {isCarry ? (
                                  <AlertCircle size={13} className="text-amber-500 shrink-0 mt-0.5" />
                                ) : (
                                  <Clock size={13} className="text-accent-blue shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {pLabel && <PriorityBadge p={pLabel} />}
                                    <span className="text-xs font-semibold group-hover:text-accent-blue break-words">
                                      {cleanTitle}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-text-secondary">
                                    {projName && (
                                      <span className="px-1.5 py-0.5 rounded bg-accent-blue/10 text-accent-blue font-semibold">
                                        {projName}
                                      </span>
                                    )}
                                    {link?.full_code && (
                                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                                        {link.full_code}
                                      </span>
                                    )}
                                    {pushedLabel && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                                        {pushedLabel}
                                      </span>
                                    )}
                                    {!pLabel && t.priority && (
                                      <span className="uppercase font-semibold">{t.priority}</span>
                                    )}
                                    {t.deadline && (
                                      <span>Due {formatISTDate(t.deadline)}</span>
                                    )}
                                  </div>
                                </div>
                              </button>

                              <span className="font-mono text-[10.5px] font-bold text-accent-blue shrink-0 text-right">
                                {isPriorityScoped && t.scheduled_date ? `${formatISTDate(t.scheduled_date)} · ` : ''}
                                {t.scheduled_start_time
                                  ? `${t.scheduled_start_time}–${t.scheduled_end_time || ''}`
                                  : (t.scheduled_date ? formatISTDate(t.scheduled_date) : 'Not scheduled')}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10.5px]">
                              <span className="text-text-secondary">
                                {isCarry ? 'Slot elapsed — still open' : isNow ? 'Currently active' : t.status === 'review' ? 'In review' : t.status === 'blocked' ? 'Blocked' : 'Scheduled / Open'}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => sendCeoInstruction(t, 'Please prioritize other urgent work and do this task later.')}
                                  className="px-2 py-0.5 rounded bg-background-secondary border border-border-subtle hover:border-accent-blue text-text-secondary hover:text-text-primary font-semibold cursor-pointer"
                                  title="Send notification to employee to do this later"
                                >
                                  Do Later
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setNoteTaskId(noteTaskId === t.id ? null : t.id); setNoteText(''); }}
                                  className="px-2 py-0.5 rounded bg-accent-blue/10 text-accent-blue hover:bg-accent-blue/20 font-semibold cursor-pointer"
                                >
                                  Update / Notify
                                </button>
                              </div>
                            </div>

                            {noteTaskId === t.id && (
                              <div className="flex items-center gap-1.5 pt-1">
                                <input
                                  autoFocus
                                  value={noteText}
                                  onChange={e => setNoteText(e.target.value)}
                                  placeholder={`Message ${u.name.split(' ')[0]} (triggers notification)...`}
                                  className="flex-1 rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-1 text-xs outline-none focus:border-accent-blue"
                                />
                                <button
                                  type="button"
                                  disabled={sendingNote || !noteText.trim()}
                                  onClick={() => sendCeoInstruction(t)}
                                  className="px-2.5 py-1 rounded-lg bg-accent-blue text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                >
                                  <Send size={11} /> Send
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Achieved / Completed Tasks on selected date */}
              {shownCompleted.length > 0 && (
                <div className="pt-2 border-t border-border-subtle/50 space-y-1.5">
                  <div className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    Achieved on {dateLabel} ({shownCompleted.length})
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {shownCompleted.map(t => {
                      const pLabel = resolvePriorityLabel(t);
                      const link = taskLinksMap[String(t.id)];
                      const cleanTitle = stripTaskCodePrefix(t.title, link?.full_code);
                      const projName = t.project_name || (t.project_id ? projects.find(p => Number(p.id) === Number(t.project_id))?.name : null);
                      const verStatus = localVerifications[t.id] ?? (t as any).verification_status;
                      if (verStatus === 'rejected') return null;
                      return (
                        <div
                          key={t.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => onOpenTaskPanel(t)}
                          onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpenTaskPanel(t); }}
                          className="w-full flex items-start justify-between gap-2 p-2 rounded-xl bg-emerald-500/5 border border-emerald-500/25 hover:border-emerald-500/50 text-left cursor-pointer"
                        >
                          <span className="flex items-start gap-2 min-w-0 flex-1">
                            <CheckCircle2 size={13} className="text-emerald-500 shrink-0 mt-0.5" />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 flex-wrap">
                                {pLabel && <PriorityBadge p={pLabel} />}
                                <span className={cn("text-xs font-semibold break-words", verStatus === 'verified' ? "line-through text-emerald-600 dark:text-emerald-400" : "text-text-primary")}>{cleanTitle}</span>
                                <span className={cn("px-1.5 py-0.5 rounded text-[9.5px] font-bold", verStatus === 'verified' ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400")}>
                                  {verStatus === 'verified' ? 'Verified' : 'Completed'}
                                </span>
                                {verStatus !== 'verified' && (
                                  <span className="inline-flex items-center gap-1 ml-1" onClick={e => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      onClick={async e => {
                                        e.stopPropagation();
                                        setLocalVerifications(prev => ({ ...prev, [t.id]: 'verified' }));
                                        await workcenterService.updateTask(t.id, { verification_status: 'verified' } as any).catch(() => {});
                                        onRefresh?.();
                                        window.dispatchEvent(new Event('cos:changed'));
                                        window.dispatchEvent(new Event('task:created'));
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9.5px] font-bold hover:bg-emerald-700 cursor-pointer"
                                    >
                                      Verify
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async e => {
                                        e.stopPropagation();
                                        setLocalVerifications(prev => ({ ...prev, [t.id]: 'rejected' }));
                                        await workcenterService.updateTask(t.id, { status: 'in_progress', verification_status: 'rejected' } as any).catch(() => {});
                                        onRefresh?.();
                                        window.dispatchEvent(new Event('cos:changed'));
                                        window.dispatchEvent(new Event('task:created'));
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 text-[9.5px] font-bold hover:bg-rose-500/25 cursor-pointer"
                                    >
                                      Redo
                                    </button>
                                  </span>
                                )}
                              </span>
                              {(projName || link?.full_code) && (
                                <span className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                                  {projName && (
                                    <span className="px-1.5 py-0.5 rounded bg-accent-blue/10 text-accent-blue font-semibold">
                                      {projName}
                                    </span>
                                  )}
                                  {link?.full_code && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                                      {link.full_code}
                                    </span>
                                  )}
                                </span>
                              )}
                            </span>
                          </span>
                          <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                            {t.scheduled_start_time ? `${t.scheduled_start_time}–${t.scheduled_end_time || ''}` : `Done ${formatISTDate(completionDayOf(t))}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {userMeetings.length > 0 && (
                <div className="pt-2 border-t border-border-subtle/50 space-y-1">
                  <div className="text-[10.5px] font-bold text-text-secondary uppercase tracking-wider">
                    Meetings ({userMeetings.length})
                  </div>
                  {userMeetings.map(m => (
                    <div key={m.id} className="flex items-center justify-between text-xs text-text-secondary">
                      <span className="truncate flex items-center gap-1.5">
                        <Video size={11} className="text-purple-500 shrink-0" />
                        <span>{m.title}</span>
                      </span>
                      <span className="font-mono text-[10px] shrink-0">{m.time}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-border-subtle flex justify-end">
                <button
                  type="button"
                  onClick={() => onAssignToTeammate(u)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent-blue/10 hover:bg-accent-blue hover:text-white text-accent-blue text-xs font-semibold transition-all cursor-pointer"
                >
                  <Plus size={12} /> Assign Task
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

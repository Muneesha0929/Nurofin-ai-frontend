'use client';

import { useMoveDeadline } from '@/components/timeline/useMoveDeadline';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  CheckCircle2, 
  Circle, 
  Clock, 
  Video, 
  MoreVertical, 
  Calendar, 
  Hash, 
  CornerDownRight, 
  User, 
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  Plus,
  Sparkles,
  CalendarCheck,
  Flame,
  AlertCircle,
  CalendarClock,
  Edit3,
  Building2,
  Target,
  FileText
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { WCTask, workcenterService } from '@/services/workcenter';
import { departmentTargetsService, TaskLinkInfo } from '@/services/departmentTargets';
import { issuesService } from '@/services/issues';
import { meetingsService } from '@/services/meetings';
import { usersService, UserAvailabilityResponse } from '@/services/users';
import { Meeting, Project } from '@/types';
import { today, isoDay } from './Widgets';
import { TeammateUser } from './QuickAddTaskInput';
import { PriorityBadge } from '@/components/timeline/PriorityChip';
import { stripTaskCodePrefix, formatDeptTaskCode } from '@/components/targets/ui';
import { EditMeetingModal } from './EditMeetingModal';

interface MyDayViewProps {
  allTasks?: (WCTask | any)[];
  tasks: WCTask[];
  meetings: Meeting[];
  currentUserId: string;
  currentUserName: string;
  isDirector: boolean;
  projects: Project[];
  teammates: TeammateUser[];
  onOpenTaskPanel: (t: WCTask) => void;
  onRefresh: () => void;
  onOpenMeetingModal: () => void;
  onCompleteTask: (taskId: number) => void;
  onTaskPatched?: (taskId: number, patch: Partial<WCTask>) => void;
  prefillAssignee?: TeammateUser | null;
  agendaFilter?: 'today' | 'scheduled' | 'unscheduled' | 'all';
  onAgendaFilterChange?: (mode: 'today' | 'scheduled' | 'unscheduled' | 'all') => void;
}

const compareMyDayTasksChronological = (a: WCTask, b: WCTask) => {
  const da = ((a.scheduled_date || a.deadline || '') as string).slice(0, 10) || '9999-12-31';
  const db = ((b.scheduled_date || b.deadline || '') as string).slice(0, 10) || '9999-12-31';
  if (da !== db) return da.localeCompare(db);

  const sa = (a.scheduled_start_time || '').slice(0, 5);
  const sb = (b.scheduled_start_time || '').slice(0, 5);
  if (sa && !sb) return -1;
  if (!sa && sb) return 1;
  if (sa && sb && sa !== sb) return sa.localeCompare(sb);

  const ea = (a.scheduled_end_time || '').slice(0, 5);
  const eb = (b.scheduled_end_time || '').slice(0, 5);
  if (ea && eb && ea !== eb) return ea.localeCompare(eb);

  const prioRank: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
  const pa = prioRank[String((a as any).ceo_priority || '').toUpperCase()] ?? 99;
  const pb = prioRank[String((b as any).ceo_priority || '').toUpperCase()] ?? 99;
  if (pa !== pb) return pa - pb;
  return Number(a.id) - Number(b.id);
};

export function MyDayView({
  allTasks,
  tasks,
  meetings,
  currentUserId,
  currentUserName,
  isDirector,
  projects,
  teammates,
  onOpenTaskPanel,
  onRefresh,
  onOpenMeetingModal,
  onCompleteTask,
  onTaskPatched,
  prefillAssignee,
  agendaFilter,
  onAgendaFilterChange,
}: MyDayViewProps) {
  const [internalAgendaFilter, setInternalAgendaFilter] = useState<'today' | 'scheduled' | 'unscheduled' | 'all'>('today');
  const effectiveAgendaFilter = agendaFilter ?? internalAgendaFilter;
  const setAgendaView = (mode: 'today' | 'scheduled' | 'unscheduled' | 'all') => {
    setInternalAgendaFilter(mode);
    onAgendaFilterChange?.(mode);
  };
  const [selectedUnschedWarnIds, setSelectedUnschedWarnIds] = useState<number[]>([]);
  const [localWarnedMap, setLocalWarnedMap] = useState<Record<number, boolean>>({});
  const [warnFeedbackMsg, setWarnFeedbackMsg] = useState<string | null>(null);

  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [activeMenuTaskId, setActiveMenuTaskId] = useState<number | null>(null);
  const [activeMenuMeetingId, setActiveMenuMeetingId] = useState<string | number | null>(null);
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  const [rescheduleTaskId, setRescheduleTaskId] = useState<number | null>(null);
  const [completingTaskIds, setCompletingTaskIds] = useState<Set<number>>(new Set());
  const [timingTask, setTimingTask] = useState<WCTask | null>(null);
  const [timingDate, setTimingDate] = useState('');
  const [timingStart, setTimingStart] = useState('10:00');
  const [timingEnd, setTimingEnd] = useState('11:00');
  const [timingDbAvailability, setTimingDbAvailability] = useState<UserAvailabilityResponse | null>(null);
  const [isSavingTiming, setIsSavingTiming] = useState(false);
  const [isPriorityDragOver, setIsPriorityDragOver] = useState(false);
  const priorityDragDepthRef = React.useRef(0);
  const [isMounted, setIsMounted] = useState(false);
  const [taskLinksMap, setTaskLinksMap] = useState<Record<string, TaskLinkInfo>>({});

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    const combined = [...(allTasks || []), ...(tasks || [])];
    const ids = Array.from(new Set(combined.map(t => Number(t?.id)).filter(id => Number.isFinite(id) && id > 0)));
    if (ids.length === 0) { setTaskLinksMap({}); return; }
    let alive = true;
    departmentTargetsService.taskLinks(ids).then(res => {
      if (alive && res) setTaskLinksMap(res);
    }).catch(() => {});
    return () => { alive = false; };
  }, [allTasks, tasks]);

  const now = today();

  // Check full backend DB availability (all tasks & meetings across the DB) when editing timing
  useEffect(() => {
    if (!timingTask || !currentUserId || !timingStart || !timingEnd || timingEnd <= timingStart) {
      setTimingDbAvailability(null);
      return;
    }
    const targetDate = (timingDate || timingTask.scheduled_date || timingTask.deadline || now).slice(0, 10);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      usersService.checkAvailability(currentUserId, targetDate, timingStart, timingEnd, timingTask.id > 0 ? timingTask.id : undefined, ctrl.signal)
        .then(setTimingDbAvailability)
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [timingTask, timingDate, timingStart, timingEnd, currentUserId, now]);
  const tomorrowDate = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return isoDay(d);
  })();

  // Filter today's meetings:
  // Show if date == today AND (isDirector OR user is owner OR user is in attendees/participants)
  const todaysMeetings = meetings.filter(m => {
    if (m.date !== now) return false;
    if (m.status === 'cancelled') return false;
    if (isDirector) return true;
    if (String(m.owner_id) === String(currentUserId)) return true;
    if (m.participants?.some(p => String(p.user_id) === String(currentUserId))) return true;
    if (m.attendees?.includes(currentUserName)) return true;
    return false;
  }).sort((a, b) => (a.time || '').localeCompare(b.time || ''));

  // Filter tomorrow's meetings:
  const tomorrowsMeetings = meetings.filter(m => {
    if (m.date !== tomorrowDate) return false;
    if (m.status === 'cancelled') return false;
    if (isDirector) return true;
    if (String(m.owner_id) === String(currentUserId)) return true;
    if (m.participants?.some(p => String(p.user_id) === String(currentUserId))) return true;
    if (m.attendees?.includes(currentUserName)) return true;
    return false;
  }).sort((a, b) => (a.time || '').localeCompare(b.time || ''));

  const isDone = (status?: string) => ['completed', 'done', 'resolved', 'closed'].includes(String(status || '').toLowerCase());

  // Filter today's tasks strictly to tasks assigned to the signed-in user
  const todaysTasks = tasks.filter(t => {
    const isMine = Boolean(currentUserId && String(t.assigned_to_id) === String(currentUserId));
    if (!isMine) return false;
    if (isDone(t.status)) {
      const doneDay = (t.actual_completion_date || t.scheduled_date || t.deadline || '').slice(0, 10);
      const schedDay = (t.scheduled_date || '').slice(0, 10);
      return doneDay === now || schedDay === now;
    }
    const dateToCheck = (t.scheduled_date || t.deadline || '')?.slice(0, 10);
    return !dateToCheck || dateToCheck === now;
  });

  const activeTasks = todaysTasks.filter(t => !isDone(t.status)).sort(compareMyDayTasksChronological);
  const completedTasks = todaysTasks.filter(t => isDone(t.status));
  const hasRealSlot = (t: WCTask) => {
    const hasStart = Boolean((t.scheduled_start_time || '').trim());
    if (isDone(t.status)) return hasStart;
    return !Boolean((t as any).pushed_to_next_day) && hasStart;
  };
  const scheduledTodayAllTasks = todaysTasks.filter(hasRealSlot).sort(compareMyDayTasksChronological);
  const isCompletedTodayTask = (t: WCTask) => {
    if (!isDone(t.status)) return false;
    const doneDay = (t.actual_completion_date || t.scheduled_date || t.deadline || '').slice(0, 10);
    const schedDay = (t.scheduled_date || '').slice(0, 10);
    return doneDay === now || schedDay === now;
  };

  // Deduplicated pool of incomplete tasks assigned to the user + tasks completed today (kept inline with strikeout)
  const myAssignedTasksPool = React.useMemo(() => {
    const map = new Map<number, WCTask>();
    const combined = [...(allTasks || []), ...(tasks || [])];
    for (const t of combined) {
      if (!t || t.id === undefined || t.id === null) continue;
      if (isDone(t.status) && !isCompletedTodayTask(t)) continue;
      const isMine = currentUserId
        ? String(t.assigned_to_id) === String(currentUserId)
        : true;
      if (!isMine) continue;
      if (!map.has(Number(t.id))) map.set(Number(t.id), t as WCTask);
    }
    return Array.from(map.values()).sort(compareMyDayTasksChronological);
  }, [allTasks, tasks, currentUserId, now]);

  const unscheduledPool = React.useMemo(() => {
    const map = new Map<number, WCTask>();
    const combined = [...(allTasks || []), ...(tasks || [])];
    for (const t of combined) {
      if (!t || t.id === undefined || t.id === null) continue;
      if (isDone(t.status)) {
        if (!isCompletedTodayTask(t) || (t.scheduled_start_time || '').trim()) continue;
      } else if (!Boolean((t as any).pushed_to_next_day) && (t.scheduled_start_time || '').trim()) {
        continue;
      }
      if (!isDirector && currentUserId && String(t.assigned_to_id) !== String(currentUserId)) continue;
      if (!map.has(Number(t.id))) map.set(Number(t.id), t as WCTask);
    }
    return Array.from(map.values()).sort(compareMyDayTasksChronological);
  }, [allTasks, tasks, isDirector, currentUserId, now]);

  const displayedActiveTasks = React.useMemo(() => {
    if (effectiveAgendaFilter === 'unscheduled') return unscheduledPool;
    if (effectiveAgendaFilter === 'all') return myAssignedTasksPool;
    return scheduledTodayAllTasks;
  }, [effectiveAgendaFilter, scheduledTodayAllTasks, unscheduledPool, myAssignedTasksPool]);

  const unifiedEntries = React.useMemo(() => {
    type TimelineEntry =
      | { kind: 'meeting'; sortDate: string; sortTime: string; meeting: Meeting; isTomorrowPreview?: boolean }
      | { kind: 'task'; sortDate: string; sortTime: string; task: WCTask };

    if (effectiveAgendaFilter === 'unscheduled') {
      return unscheduledPool.map(task => ({
        kind: 'task' as const,
        sortDate: ((task.scheduled_date || task.deadline || '') as string).slice(0, 10) || '9999-12-31',
        sortTime: '99:99',
        task,
      }));
    }

    const entries: TimelineEntry[] = [];
    const showingTodayOrScheduled = effectiveAgendaFilter === 'today' || effectiveAgendaFilter === 'scheduled';

    if (todaysMeetings.length > 0) {
      todaysMeetings.forEach(meeting => {
        entries.push({
          kind: 'meeting',
          sortDate: now,
          sortTime: (meeting.time || '09:00').slice(0, 5),
          meeting,
        });
      });
    } else if (showingTodayOrScheduled && scheduledTodayAllTasks.length === 0 && tomorrowsMeetings.length > 0) {
      tomorrowsMeetings.forEach(meeting => {
        entries.push({
          kind: 'meeting',
          sortDate: tomorrowDate,
          sortTime: (meeting.time || '09:00').slice(0, 5),
          meeting,
          isTomorrowPreview: true,
        });
      });
    }

    displayedActiveTasks.forEach(task => {
      const realTimed = isDone(task.status)
        ? Boolean((task.scheduled_start_time || '').trim())
        : (!Boolean((task as any).pushed_to_next_day) && Boolean((task.scheduled_start_time || '').trim()));
      const taskDate = isDone(task.status)
        ? now
        : (((task.scheduled_date || task.deadline || '') as string).slice(0, 10) || now);
      entries.push({
        kind: 'task',
        sortDate: taskDate,
        sortTime: realTimed ? String(task.scheduled_start_time).slice(0, 5) : '99:99',
        task,
      });
    });

    entries.sort((a, b) => {
      if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
      if (a.sortTime !== b.sortTime) return a.sortTime.localeCompare(b.sortTime);
      if (a.kind !== b.kind) return a.kind === 'meeting' ? -1 : 1;
      if (a.kind === 'task' && b.kind === 'task') return compareMyDayTasksChronological(a.task, b.task);
      return 0;
    });

    return entries;
  }, [effectiveAgendaFilter, todaysMeetings, tomorrowsMeetings, scheduledTodayAllTasks.length, displayedActiveTasks, unscheduledPool, now, tomorrowDate]);

  const totalCount = todaysTasks.length + todaysMeetings.length;
  const doneCount = completedTasks.length + todaysMeetings.filter(m => m.status === 'completed').length;
  const progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  // Handle Meeting RSVP (Accept / Decline)
  const handleAcceptMeeting = async (meetingId: string) => {
    try {
      await meetingsService.acceptMeeting(meetingId);
      onRefresh();
    } catch (err) {
      console.error('Failed to accept meeting:', err);
    }
  };

  const handleDeclineMeeting = async (meetingId: string) => {
    try {
      await meetingsService.declineMeeting(meetingId);
      onRefresh();
    } catch (err) {
      console.error('Failed to decline meeting:', err);
    }
  };

  // Handle Meeting Status Change (Joined / Completed)
  const handleUpdateMeetingStatus = async (meetingId: string | number, status: string) => {
    try {
      await meetingsService.updateMeeting(meetingId, { status } as any);
      onRefresh();
    } catch (err) {
      console.error('Failed to update meeting status:', err);
    }
  };

  // Handle Quick Reschedule for a meeting
  const handleRescheduleMeeting = async (meetingId: string | number, targetDate: string) => {
    try {
      await meetingsService.updateMeeting(meetingId, { date: targetDate });
      setActiveMenuMeetingId(null);
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('meeting:updated'));
        window.dispatchEvent(new CustomEvent('task:created'));
      }
    } catch (err) {
      console.error('Failed to reschedule meeting:', err);
    }
  };

  // Handle Delete / Cancel meeting
  const handleDeleteMeeting = async (meetingId: string | number) => {
    const target = meetings.find(m => String(m.id) === String(meetingId));
    const isRecurring = target?.is_recurring || Boolean(target?.recurrence_rule);
    const msg = isRecurring
      ? `This is a recurring meeting series. Do you want to cancel and delete all occurrences of "${target?.title}"?`
      : 'Are you sure you want to cancel and delete this meeting?';
    if (!confirm(msg)) return;
    try {
      await meetingsService.deleteMeeting(meetingId, true);
      setActiveMenuMeetingId(null);
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('meeting:updated'));
        window.dispatchEvent(new CustomEvent('task:created'));
      }
    } catch (err) {
      console.error('Failed to delete meeting:', err);
      alert('Failed to delete meeting');
    }
  };

  // Handle Quick Reschedule for a task
  const { moveDeadline, deadlineDialog } = useMoveDeadline();
  const handleReschedule = async (taskId: number, newDeadline: string) => {
    const t = tasks.find(x => x.id === taskId);
    setActiveMenuTaskId(null);
    setRescheduleTaskId(null);
    try {
      // a task that already has a deadline asks for the reason first
      await moveDeadline({ id: taskId, title: t?.title, deadline: t?.deadline }, newDeadline, onRefresh);
    } catch (err: any) {
      alert(err?.message || 'Could not move the deadline.');
    }
  };

  // Check if a specific time slot overlaps with another task or meeting on target date
  const toMinutes = (hhmm: string) => {
    const [h, m] = (hhmm || '09:00').split(':').map(n => parseInt(n, 10));
    return (isNaN(h) ? 9 : h) * 60 + (isNaN(m) ? 0 : m);
  };

  const getSlotOverlap = (startStr: string, endStr: string, currentTaskId?: number, targetDate?: string) => {
    const startMin = toMinutes(startStr);
    const endMin = toMinutes(endStr);
    const checkDate = (targetDate || now).slice(0, 10);

    // 1. Check other tasks for current user on target date (across all projects)
    const conflictingTask = (allTasks || tasks).find(t => {
      if (currentTaskId && Number(t.id) === Number(currentTaskId)) return false;
      if (t.status === 'completed' || t.status === 'done') return false;
      const isMine = String(t.assigned_to_id || t.assigneeId || t.assignedTo?.id) === String(currentUserId);
      if (!isMine) return false;

      const tDate = (t.scheduled_date || t.scheduledDate || t.deadline || t.dueDate || '')?.slice(0, 10);
      if (tDate !== checkDate) return false;

      const tStart = t.scheduled_start_time || t.scheduledStartTime;
      const tEnd = t.scheduled_end_time || t.scheduledEndTime;
      if (!tStart) return false;

      const tStartMin = toMinutes(tStart);
      const tEndMin = tEnd ? toMinutes(tEnd) : tStartMin + 60;

      return startMin < tEndMin && endMin > tStartMin;
    });

    if (conflictingTask) {
      return { hasOverlap: true, title: conflictingTask.title, type: 'task' as const };
    }

    // 2. Check today's meetings if scheduling on today's date
    if (checkDate === now) {
      const conflictingMeeting = todaysMeetings.find(m => {
        if (m.status === 'completed' || m.status === 'cancelled') return false;
        if (!m.time) return false;
        const mStartMin = toMinutes(m.time);
        const mEndMin = m.end_time ? toMinutes(m.end_time) : mStartMin + 60;

        return startMin < mEndMin && endMin > mStartMin;
      });

      if (conflictingMeeting) {
        return { hasOverlap: true, title: conflictingMeeting.title, type: 'meeting' as const };
      }
    }

    return { hasOverlap: false, title: '', type: 'task' as const };
  };

  // Get all free 1-hour slots for target date
  const getFreeSlotsToday = (currentTaskId?: number, targetDate?: string) => {
    const standardSlots = [
      { label: '9 to 10', start: '09:00', end: '10:00' },
      { label: '10 to 11', start: '10:00', end: '11:00' },
      { label: '11 to 12', start: '11:00', end: '12:00' },
      { label: '12 to 1', start: '12:00', end: '13:00' },
      { label: '1 to 2', start: '13:00', end: '14:00' },
      { label: '2 to 3', start: '14:00', end: '15:00' },
      { label: '3 to 4', start: '15:00', end: '16:00' },
      { label: '4 to 5', start: '16:00', end: '17:00' },
      { label: '5 to 6', start: '17:00', end: '18:00' },
      { label: '6 to 7', start: '18:00', end: '19:00' },
    ];

    return standardSlots.filter(s => !getSlotOverlap(s.start, s.end, currentTaskId, targetDate).hasOverlap);
  };

  // Handle Save Task Timing (e.g. 10:00 - 11:00) + optional planned day update
  const handleSaveTiming = async (newStart: string, newEnd: string, forceAllowOverlap = false) => {
    if (!timingTask) return;
    if (!newStart || !newEnd || newEnd <= newStart) {
      alert('End time must be after start time.');
      return;
    }
    const targetDate = timingDate || (timingTask.scheduled_date || timingTask.deadline || now).slice(0, 10);
    const overlap = getSlotOverlap(newStart, newEnd, timingTask.id, targetDate);
    let effectiveOverlap = overlap;
    if (!overlap.hasOverlap && currentUserId && !forceAllowOverlap) {
      try {
        const av = await usersService.checkAvailability(currentUserId, targetDate, newStart, newEnd, timingTask.id > 0 ? timingTask.id : undefined);
        if (av.is_busy) {
          const fc = av.conflicts?.[0];
          effectiveOverlap = {
            hasOverlap: true,
            title: fc?.title || av.reasons?.[0] || 'Busy slot',
            type: (fc?.type === 'meeting' || fc?.type === 'google_event' ? 'meeting' : 'task') as 'task' | 'meeting',
          };
        }
      } catch { /* ignore */ }
    }
    if (effectiveOverlap.hasOverlap && !forceAllowOverlap) {
      alert(`Cannot schedule: "${effectiveOverlap.title}" (${effectiveOverlap.type === 'meeting' ? 'Meeting' : 'Task'}) is already scheduled at this time.`);
      return;
    }
    const targetTask = timingTask;
    const patchPayload = {
      scheduled_date: targetDate,
      ...(targetTask.deadline ? {} : { deadline: targetDate }),
      scheduled_start_time: newStart,
      scheduled_end_time: newEnd,
    };
    onTaskPatched?.(Number(targetTask.id), { ...patchPayload, pushed_to_next_day: false } as Partial<WCTask>);
    setTimingTask(null);
    setIsSavingTiming(true);
    try {
      const realIssueId = (targetTask as any).issue_id ?? (targetTask.id < 0 ? Math.abs(targetTask.id) : null);
      if (realIssueId && targetTask.id < 0) {
        await issuesService.updateIssue(realIssueId, {
          scheduled_date: targetDate,
          scheduled_start_time: newStart,
          scheduled_end_time: newEnd,
        } as any);
      } else {
        await workcenterService.updateTask(targetTask.id, patchPayload);
      }
      onRefresh();
    } catch (err: any) {
      onTaskPatched?.(Number(targetTask.id), {
        scheduled_date: targetTask.scheduled_date ?? null,
        scheduled_start_time: targetTask.scheduled_start_time ?? null,
        scheduled_end_time: targetTask.scheduled_end_time ?? null,
        deadline: targetTask.deadline ?? null,
      });
      alert(err?.message || 'Failed to update task timing.');
    } finally {
      setIsSavingTiming(false);
    }
  };

  // Handle Clear Task Timing
  const handleClearTiming = async () => {
    if (!timingTask) return;
    const targetTask = timingTask;
    setIsSavingTiming(true);
    try {
      const realIssueId = (targetTask as any).issue_id ?? (targetTask.id < 0 ? Math.abs(targetTask.id) : null);
      if (realIssueId && targetTask.id < 0) {
        await issuesService.updateIssue(realIssueId, {
          scheduled_start_time: '',
          scheduled_end_time: '',
        } as any);
      } else {
        await workcenterService.updateTask(targetTask.id, {
          scheduled_start_time: '',
          scheduled_end_time: '',
        } as any);
      }
      onTaskPatched?.(Number(targetTask.id), {
        scheduled_start_time: null,
        scheduled_end_time: null,
      });
      setTimingTask(null);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Failed to clear task timing.');
    } finally {
      setIsSavingTiming(false);
    }
  };

  // Animated Checkbox Completion Handler (Shows satisfying blue tick feedback before transition)
  const handleCheckTask = (taskId: number) => {
    if (completingTaskIds.has(taskId)) return;
    setCompletingTaskIds(prev => new Set(prev).add(taskId));
    setTimeout(async () => {
      await onCompleteTask(taskId);
      setCompletingTaskIds(prev => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }, 450);
  };

  // Handle Uncompleting / Restoring a task
  const handleRestoreTask = async (taskId: number) => {
    try {
      await workcenterService.updateStatus(taskId, 'in_progress');
      // If linked to an issue, also update issue status
      const targetTask = (allTasks || tasks).find(t => Number(t.id) === Number(taskId));
      if (targetTask) {
        let issueId: number | null = null;
        const src = (targetTask as any).source;
        if (typeof src === 'string' && src.startsWith('issue:')) {
          issueId = parseInt(src.split(':')[1], 10);
        }
        if (issueId && !isNaN(issueId)) {
          try {
            await issuesService.updateStatus(issueId, 'in_progress');
          } catch (syncErr) {
            console.error('Failed to sync restore to issue:', syncErr);
          }
        }
      }
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('issue:updated'));
        window.dispatchEvent(new CustomEvent('task:created'));
      }
    } catch (err) {
      console.error('Failed to restore task:', err);
    }
  };

  // Handle Task Deletion
  const handleDeleteTask = async (taskId: number) => {
    if (!confirm('Are you sure you want to delete this task?')) return;
    try {
      await workcenterService.deleteTask(taskId);
      setActiveMenuTaskId(null);
      onRefresh();
    } catch (err) {
      console.error('Failed to delete task:', err);
    }
  };

  const dayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const formattedDate = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  const handlePriorityDragEnter = (e: React.DragEvent) => {
    if (
      !e.dataTransfer.types.includes('application/cos-priority-task') &&
      !e.dataTransfer.types.includes('application/json')
    ) {
      return;
    }
    e.preventDefault();
    priorityDragDepthRef.current += 1;
    setIsPriorityDragOver(true);
  };

  const handlePriorityDragOver = (e: React.DragEvent) => {
    if (
      !e.dataTransfer.types.includes('application/cos-priority-task') &&
      !e.dataTransfer.types.includes('application/json')
    ) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handlePriorityDragLeave = () => {
    priorityDragDepthRef.current = Math.max(0, priorityDragDepthRef.current - 1);
    if (priorityDragDepthRef.current === 0) {
      setIsPriorityDragOver(false);
    }
  };

  const handlePriorityDrop = async (e: React.DragEvent) => {
    const raw =
      e.dataTransfer.getData('application/cos-priority-task') ||
      e.dataTransfer.getData('application/json');
    priorityDragDepthRef.current = 0;
    setIsPriorityDragOver(false);
    if (!raw) return;
    e.preventDefault();
    try {
      const parsed = JSON.parse(raw);
      const droppedId = Number(parsed?.taskId ?? parsed?.id);
      if (!droppedId || Number.isNaN(droppedId)) return;
      let target: WCTask | undefined = [...(allTasks || []), ...(tasks || [])].find(
        t => Number(t.id) === droppedId
      ) as WCTask | undefined;
      if (!target && droppedId > 0) {
        target = await workcenterService.getTask(droppedId).catch(() => undefined);
      }
      if (!target) return;
      const freeSlots = getFreeSlotsToday(target.id, now);
      const firstFree = freeSlots[0];
      const curStart = target.scheduled_start_time ? String(target.scheduled_start_time).slice(0, 5) : '';
      const curEnd = target.scheduled_end_time ? String(target.scheduled_end_time).slice(0, 5) : '';
      setTimingDate(now);
      setTimingStart(curStart || firstFree?.start || '10:00');
      setTimingEnd(curEnd || firstFree?.end || '11:00');
      setTimingTask(target);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex flex-col gap-5 normal-case">
      {deadlineDialog}
      {/* Header section with clean daily planning */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-text-primary tracking-tight">
              My Day
            </h1>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-accent-blue/10 text-accent-blue border border-accent-blue/20">
              {dayName}, {formattedDate}
            </span>
          </div>
          <p className="text-xs text-text-secondary mt-1">
            {activeTasks.length === 0 && todaysMeetings.length === 0 ? (
              <span className="text-emerald-500 font-medium">✨ All clear for today! Take a breather or plan ahead.</span>
            ) : (
              <span>{activeTasks.length} task{activeTasks.length !== 1 ? 's' : ''} to do • {todaysMeetings.length} meeting{todaysMeetings.length !== 1 ? 's' : ''} scheduled</span>
            )}
          </p>
        </div>

        {/* Progress Pill */}
        {totalCount > 0 && (
          <div className="flex items-center gap-3 bg-background-secondary border border-border-subtle rounded-2xl px-3.5 py-2 self-start sm:self-auto">
            <div className="w-24 bg-background-primary h-2 rounded-full overflow-hidden border border-border-subtle">
              <div 
                className="h-full bg-accent-blue rounded-full transition-all duration-500" 
                style={{ width: `${progressPercent}%` }} 
              />
            </div>
            <span className="text-[11.5px] font-bold text-text-primary whitespace-nowrap">
              {progressPercent}% done
            </span>
          </div>
        )}
      </div>

      {/* UNIFIED MY DAY AGENDA (All Meetings & Tasks together chronologically from 9:00 AM — rendered once) */}
      <div
        onDragEnter={handlePriorityDragEnter}
        onDragOver={handlePriorityDragOver}
        onDragLeave={handlePriorityDragLeave}
        onDrop={handlePriorityDrop}
        className={cn(
          'space-y-2.5 rounded-2xl transition-all',
          isPriorityDragOver && 'ring-2 ring-accent-blue ring-dashed bg-accent-blue/5 p-2'
        )}
      >
        {isPriorityDragOver && (
          <div className="px-3 py-2 rounded-xl border border-dashed border-accent-blue bg-accent-blue/10 text-accent-blue text-xs font-bold flex items-center justify-center gap-2 normal-case">
            <Clock size={14} />
            Drop priority task here to choose its timing in My Day
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-text-secondary uppercase tracking-wider px-1">
          <div className="inline-flex items-center gap-1 bg-background-secondary p-1 rounded-xl border border-border-subtle normal-case">
            <button
              type="button"
              onClick={() => setAgendaView('today')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                (effectiveAgendaFilter === 'today' || effectiveAgendaFilter === 'scheduled') ? 'bg-accent-blue text-white shadow-2xs' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <CheckCircle2 size={12} />
              <span>Today&apos;s Focus ({scheduledTodayAllTasks.length + todaysMeetings.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAgendaView('unscheduled')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                effectiveAgendaFilter === 'unscheduled' ? 'bg-accent-red text-white shadow-2xs' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <AlertCircle size={12} />
              <span>Not Scheduled ({unscheduledPool.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAgendaView('all')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                effectiveAgendaFilter === 'all' ? 'bg-accent-blue text-white shadow-2xs' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <Clock size={12} />
              <span>All Assigned ({myAssignedTasksPool.length})</span>
            </button>
          </div>
          <div className="flex items-center gap-3 normal-case">
            <button
              type="button"
              onClick={onOpenMeetingModal}
              className="text-[11px] font-semibold text-accent-blue hover:underline cursor-pointer flex items-center gap-1"
            >
              <Video size={12} /> + Meeting
            </button>
            <button
              type="button"
              onClick={() => document.getElementById('global-quick-add-input')?.focus()}
              className="text-[11px] font-semibold text-accent-blue hover:underline cursor-pointer flex items-center gap-1"
            >
              <Plus size={12} /> Add Task
            </button>
          </div>
        </div>

        {warnFeedbackMsg && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300 font-semibold normal-case">
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle size={13} className="text-accent-red shrink-0" />
              {warnFeedbackMsg}
            </span>
            <button
              type="button"
              onClick={() => setWarnFeedbackMsg(null)}
              className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer px-1"
              aria-label="Dismiss warning notice"
            >
              ×
            </button>
          </div>
        )}

        {effectiveAgendaFilter === 'unscheduled' && isDirector && unscheduledPool.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-accent-red/5 border border-accent-red/25 text-xs normal-case">
            <label className="flex items-center gap-2 font-semibold text-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={unscheduledPool.every(t => selectedUnschedWarnIds.includes(Number(t.id)))}
                onChange={() => {
                  const allIds = unscheduledPool.map(t => Number(t.id)).filter(id => id > 0);
                  const allSel = allIds.every(id => selectedUnschedWarnIds.includes(id));
                  setSelectedUnschedWarnIds(allSel ? [] : allIds);
                }}
                className="accent-accent-red cursor-pointer"
              />
              <span>Select All Unscheduled ({unscheduledPool.length})</span>
            </label>
            <div className="flex items-center gap-2">
              {selectedUnschedWarnIds.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const ids = [...selectedUnschedWarnIds];
                    setLocalWarnedMap(prev => {
                      const next = { ...prev };
                      ids.forEach(id => { next[id] = true; });
                      return next;
                    });
                    setWarnFeedbackMsg(`Warn sent for ${ids.length} selected ${ids.length === 1 ? 'task' : 'tasks'}. Assignee(s) notified.`);
                    await workcenterService.bulkWarn(ids, true).catch(() => {});
                    setSelectedUnschedWarnIds([]);
                    onRefresh();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-accent-red text-white text-[11px] font-bold hover:opacity-90 cursor-pointer inline-flex items-center gap-1"
                >
                  <AlertCircle size={12} /> Warn Selected ({selectedUnschedWarnIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const allIds = unscheduledPool.map(t => Number(t.id)).filter(id => id > 0);
                  if (!allIds.length) return;
                  setLocalWarnedMap(prev => {
                    const next = { ...prev };
                    allIds.forEach(id => { next[id] = true; });
                    return next;
                  });
                  setWarnFeedbackMsg(`Warn sent for all ${allIds.length} unscheduled ${allIds.length === 1 ? 'task' : 'tasks'}. Assignee(s) notified.`);
                  await workcenterService.bulkWarn(allIds, true).catch(() => {});
                  setSelectedUnschedWarnIds([]);
                  onRefresh();
                }}
                className="px-2.5 py-1 rounded-lg border border-accent-red bg-background-primary text-accent-red hover:bg-accent-red hover:text-white text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
              >
                <AlertCircle size={12} /> Warn All ({unscheduledPool.length})
              </button>
            </div>
          </div>
        )}

        {unifiedEntries.length === 0 ? (
          <div className="p-8 text-center bg-background-secondary/40 border border-dashed border-border-subtle rounded-2xl">
            <Sparkles size={24} className="mx-auto text-accent-blue mb-2 opacity-80" />
            <h3 className="text-sm font-bold text-text-primary">
              {effectiveAgendaFilter === 'unscheduled'
                ? 'No unscheduled tasks'
                : effectiveAgendaFilter === 'all'
                  ? 'No incomplete tasks assigned to you'
                  : 'No tasks or meetings scheduled today'}
            </h3>
            <p className="text-xs text-text-secondary mt-1 max-w-sm mx-auto">
              Use &ldquo;Plan My Day&rdquo; above or click &ldquo;Add Task&rdquo; to schedule tasks with time ranges.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {unifiedEntries.map(entry => {
              if (entry.kind === 'task') {
                const t = entry.task;
                const taskDone = isDone(t.status);
                const link = taskLinksMap[String(t.id)];
                const objCode = link?.full_code || link?.objective_full_code || null;
                const deptLabel = link?.department ? (link.department.short_code || link.department.name) : null;
                const objLabel = link?.title || null;
                const pName = t.project_name || projects?.find(p => Number(p.id) === Number(t.project_id))?.name || link?.project_name || null;
                const parentTitle = t.parent_title || allTasks?.find(p => Number(p.id) === Number(t.parent_id))?.title;
                const hasProject = Boolean(pName);
                const isSubtask = Boolean(t.parent_id);
                const isCompleting = completingTaskIds.has(t.id);
                const isIssue = (t as any).source === 'issue' || (t as any).is_issue || t.title.startsWith('[Issue]');
                const displayTitle = stripTaskCodePrefix(t.title.replace(/^\[Issue\]\s*/i, ''), objCode || undefined);
                const assigneeName = t.assigned_to_name || teammates?.find(u => Number(u.id) === Number(t.assigned_to_id))?.name;
                const assignedByName = (t as any).assigned_by_name || null;
                const isAssignedToMe = String(t.assigned_to_id) === String(currentUserId) || (!t.assigned_to_id && !t.assigned_to_name);
                const isPushed = !taskDone && Boolean((t as any).pushed_to_next_day);
                const startT = !isPushed && t.scheduled_start_time ? t.scheduled_start_time.slice(0, 5) : '';
                const endT = !isPushed && t.scheduled_end_time ? t.scheduled_end_time.slice(0, 5) : '';
                const childSubtasks = (() => {
                  if (t.subtasks && t.subtasks.length > 0) return t.subtasks;
                  const seen = new Set<number>();
                  const out: WCTask[] = [];
                  for (const cand of [...(allTasks || []), ...(tasks || [])]) {
                    if (!cand || Number(cand.parent_id) !== Number(t.id) || seen.has(Number(cand.id))) continue;
                    seen.add(Number(cand.id));
                    out.push(cand as WCTask);
                  }
                  return out;
                })();

                return (
                  <div
                    key={`myday-task-${t.id}`}
                    className={cn(
                      "group relative flex items-center justify-between gap-3 p-3.5 rounded-2xl border shadow-xs transition-all duration-200",
                      isCompleting
                        ? "bg-accent-blue/10 border-accent-blue/40 shadow-sm"
                        : "bg-background-secondary border-border-subtle hover:border-accent-blue/50"
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {effectiveAgendaFilter === 'unscheduled' && isDirector && t.id > 0 && !taskDone && (
                        <input
                          type="checkbox"
                          checked={selectedUnschedWarnIds.includes(Number(t.id))}
                          onChange={() =>
                            setSelectedUnschedWarnIds(prev =>
                              prev.includes(Number(t.id)) ? prev.filter(x => x !== Number(t.id)) : [...prev, Number(t.id)]
                            )
                          }
                          className="mt-2.5 shrink-0 accent-accent-red cursor-pointer"
                          aria-label={`Select ${displayTitle}`}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTimingTask(t);
                          setTimingDate((t.scheduled_date || t.deadline || now).slice(0, 10));
                          setTimingStart(startT || '10:00');
                          setTimingEnd(endT || '11:00');
                        }}
                        title="Update task scheduled day & timing"
                        className={cn(
                          "flex items-center justify-center min-w-[84px] py-1.5 px-2 rounded-xl border text-center shrink-0 cursor-pointer transition-colors",
                          startT
                            ? "bg-background-primary border-border-subtle hover:border-accent-blue/50 text-accent-blue"
                            : "bg-amber-500/10 border-amber-500/30 hover:border-amber-500 text-amber-700 dark:text-amber-300"
                        )}
                      >
                        <span className="text-[11px] font-mono font-bold whitespace-nowrap">
                          {startT ? `${startT}${endT ? `–${endT}` : ''}` : 'Not Set'}
                        </span>
                      </button>

                      {isAssignedToMe ? (
                        <button
                          type="button"
                          onClick={() => (taskDone ? handleRestoreTask(t.id) : handleCheckTask(t.id))}
                          className={cn(
                            "mt-1 transition-colors cursor-pointer shrink-0",
                            taskDone ? "text-emerald-600 dark:text-emerald-400 hover:text-text-secondary" : "text-text-secondary hover:text-accent-blue"
                          )}
                          title={taskDone ? (isIssue ? "Click to reopen issue" : "Click to restore task") : (isIssue ? "Resolve issue" : "Mark as completed")}
                        >
                          {taskDone ? (
                            <CheckCircle2 size={18} />
                          ) : isCompleting ? (
                            <span className="w-[18px] h-[18px] rounded-full bg-accent-blue text-white flex items-center justify-center animate-in zoom-in-75 duration-150 shadow-xs">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          ) : (
                            <Circle size={18} className="hover:text-accent-blue transition-colors" />
                          )}
                        </button>
                      ) : taskDone ? (
                        <span className="mt-1 text-emerald-600 dark:text-emerald-400 shrink-0" title="Completed">
                          <CheckCircle2 size={18} />
                        </span>
                      ) : null}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {objCode && (
                            <span className="font-mono text-[10.5px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                              {formatDeptTaskCode(objCode)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenTaskPanel(t)}
                            className={cn(
                              "text-[13.5px] font-bold text-left transition-all whitespace-normal break-words cursor-pointer",
                              taskDone || isCompleting
                                ? "line-through text-text-secondary"
                                : "text-text-primary hover:text-accent-blue"
                            )}
                          >
                            {displayTitle}
                          </button>

                          {taskDone && (
                            <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                              {isIssue ? 'Resolved' : 'Completed'}
                            </span>
                          )}

                          <PriorityBadge p={(t as any).ceo_priority} />

                          {t.priority && (
                            <span className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-background-primary border border-border-subtle text-text-secondary shrink-0">
                              {t.priority}
                            </span>
                          )}

                          {isPushed && (
                            <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 shrink-0">
                              Yesterday&apos;s Task
                            </span>
                          )}

                          {isIssue && (
                            <span className="text-[9.5px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1 shrink-0">
                              <AlertCircle size={10} className="stroke-[2.5]" /> Issue
                            </span>
                          )}
                        </div>

                        {t.description && (
                          <div className="text-[11px] text-text-secondary line-clamp-1 mt-1 flex items-center gap-1">
                            <FileText size={10} className="shrink-0 opacity-70" />
                            <span className="truncate">{t.description}</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] text-text-secondary">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold text-[11px] shrink-0">
                            <User size={10} className="stroke-[2.5]" />
                            <span className="truncate max-w-[180px] sm:max-w-none">
                              {isAssignedToMe ? `Myself (@${currentUserName || 'me'})` : `@${assigneeName || 'Teammate'}`}
                              {assignedByName && assignedByName !== assigneeName ? ` · by ${assignedByName}` : ''}
                            </span>
                          </span>

                          {deptLabel && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20 font-bold text-[11px] shrink-0">
                              <Building2 size={10} />
                              <span>{deptLabel}</span>
                            </span>
                          )}

                          {objLabel && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 font-semibold text-[11px] max-w-[220px]">
                              <Target size={10} className="shrink-0" />
                              <span className="truncate">{objLabel}</span>
                            </span>
                          )}

                          {hasProject && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-accent-blue/15 text-accent-blue font-bold text-[11px] border border-accent-blue/30 shrink-0">
                              <Hash size={10} className="stroke-[2.5]" />
                              <span className="truncate max-w-[140px] sm:max-w-[180px]">{pName}</span>
                            </span>
                          )}

                          {isSubtask && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-400 font-bold text-[11px] border border-purple-500/30 shrink-0">
                              <CornerDownRight size={10} className="stroke-[2.5]" />
                              <span className="truncate max-w-[160px] sm:max-w-[220px]">Subtask of: <strong className="font-extrabold">{parentTitle || 'Parent Task'}</strong></span>
                            </span>
                          )}

                          {childSubtasks.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[11px] font-semibold shrink-0">
                              <span>{childSubtasks.filter((st: any) => isDone(st.status)).length}/{childSubtasks.length} subtasks</span>
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-text-secondary">
                            <Calendar size={11} className="text-accent-blue" />
                            <span>
                              {(() => {
                                const d = (t.scheduled_date || t.deadline || '').slice(0, 10);
                                if (!d) return 'Unscheduled';
                                if (d === now) return 'Today';
                                if (d === tomorrowDate) return 'Tomorrow';
                                return d;
                              })()}
                            </span>
                          </span>
                        </div>

                        {childSubtasks.length > 0 && (
                          <div className="mt-2 pl-2 border-l-2 border-purple-500/30 flex flex-wrap gap-1.5">
                            {childSubtasks.map((st: any) => {
                              const stDone = isDone(st.status);
                              return (
                                <button
                                  key={`sub-chip-${st.id}`}
                                  type="button"
                                  onClick={() => onOpenTaskPanel(st)}
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer transition-colors max-w-[240px]',
                                    stDone
                                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300 line-through'
                                      : 'bg-background-primary border-border-subtle text-text-primary hover:border-purple-500/50'
                                  )}
                                  title={st.title}
                                >
                                  {stDone ? <Check size={10} className="shrink-0" /> : <CornerDownRight size={10} className="shrink-0 text-purple-500" />}
                                  <span className="truncate">{stripTaskCodePrefix(st.title)}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="relative shrink-0 flex items-center gap-1.5">
                      {effectiveAgendaFilter === 'unscheduled' && isDirector && t.id > 0 && (() => {
                        const warned = localWarnedMap[Number(t.id)] ?? Boolean((t as any).ceo_warned);
                        return (
                          <button
                            type="button"
                            onClick={async () => {
                              const nextWarn = !warned;
                              setLocalWarnedMap(prev => ({ ...prev, [Number(t.id)]: nextWarn }));
                              setWarnFeedbackMsg(nextWarn ? `Warn sent for "${displayTitle}". Assignee notified.` : `Warn cleared for "${displayTitle}".`);
                              await workcenterService.updateTask(Number(t.id), { ceo_warned: nextWarn }).catch(() => {});
                              onRefresh();
                            }}
                            className={cn(
                              'px-2 py-1 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors',
                              warned
                                ? 'bg-accent-red text-white'
                                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300'
                            )}
                            title={warned ? 'Remove CEO warning' : 'Warn assignee to schedule & complete'}
                          >
                            <AlertCircle size={11} /> {warned ? 'Warned' : 'Warn'}
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setActiveMenuTaskId(activeMenuTaskId === t.id ? null : t.id)}
                        className="w-7 h-7 rounded-lg hover:bg-background-primary text-text-secondary hover:text-text-primary flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <MoreVertical size={14} />
                      </button>

                      {activeMenuTaskId === t.id && (
                        <div className="absolute right-0 top-full mt-1.5 z-40 w-44 bg-background-secondary border border-border-subtle rounded-xl shadow-2xl p-1.5 flex flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => { onOpenTaskPanel(t); setActiveMenuTaskId(null); }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer"
                          >
                            View Details
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const d = (t.scheduled_date || t.deadline || now).slice(0, 10);
                              const free = getFreeSlotsToday(t.id, d)[0];
                              setTimingTask(t);
                              setTimingDate(d);
                              setTimingStart(startT || free?.start || '10:00');
                              setTimingEnd(endT || free?.end || '11:00');
                              setActiveMenuTaskId(null);
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <Clock size={12} className="text-accent-blue" />
                            <span>Change Timing</span>
                          </button>

                          <div className="px-2.5 py-1 text-[10px] uppercase font-bold text-text-secondary">
                            Reschedule
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date(Date.now() + 86400000);
                              handleReschedule(t.id, isoDay(d));
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer"
                          >
                            Tomorrow
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + ((7 - d.getDay() + 1) % 7 || 7));
                              handleReschedule(t.id, isoDay(d));
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer"
                          >
                            Next Monday
                          </button>

                          <div className="border-t border-border-subtle my-0.5" />
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(t.id)}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-accent-red hover:bg-accent-red/10 rounded-lg transition-colors cursor-pointer font-medium"
                          >
                            Delete Task
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }
              const m = entry.meeting;
              const isOwner = String(m.owner_id) === String(currentUserId) || m.owner_name === currentUserName;
              const myParticipant = m.participants?.find(p => String(p.user_id) === String(currentUserId));
              const myRsvpStatus = myParticipant?.status || (isOwner ? 'accepted' : 'pending');
              const isCompleted = m.status === 'completed';
              const isLive = m.status === 'in_progress';
              const isRecurring = m.is_recurring || Boolean(m.recurrence_rule);
              const isNextDayProgressed = isRecurring && isCompleted;
              const isTomorrowOnly = Boolean(entry.isTomorrowPreview);

              const tomorrowMeeting = isRecurring 
                ? meetings.find(other => other.date === tomorrowDate && other.title === m.title && other.status !== 'cancelled')
                : null;

              return (
                <div
                  key={m.id}
                  className={cn(
                    'group relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border transition-all',
                    isNextDayProgressed || isTomorrowOnly
                      ? 'bg-accent-blue/[0.04] border-accent-blue/30 shadow-xs'
                      : isCompleted 
                        ? 'bg-background-secondary/40 border-border-subtle opacity-70' 
                        : isLive 
                          ? 'bg-emerald-500/5 border-emerald-500/30 shadow-xs'
                          : 'bg-background-secondary border-border-subtle hover:border-accent-blue/40 shadow-xs'
                  )}
                >
                  {/* Left: Time & Details */}
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex flex-col items-center justify-center w-14 py-1.5 px-1 rounded-xl bg-background-primary border border-border-subtle text-center shrink-0">
                      <span className="text-[11px] font-bold text-text-primary leading-tight">
                        {isNextDayProgressed ? (tomorrowMeeting?.time || m.time) : m.time}
                      </span>
                      <span className={cn("text-[9px] uppercase tracking-wider font-bold", (isNextDayProgressed || isTomorrowOnly) ? "text-accent-blue" : "text-text-secondary")}>
                        {isNextDayProgressed || isTomorrowOnly ? "Tomorrow" : (m.duration.includes('-') ? m.duration.split('-')[1]?.trim() : 'Call')}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className={cn('text-[13.5px] font-bold text-text-primary truncate', isCompleted && !isNextDayProgressed && 'line-through text-text-secondary')}>
                          {m.title}
                        </h4>

                        {/* Status Badges */}
                        {isNextDayProgressed ? (
                          <>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-accent-blue/15 text-accent-blue border border-accent-blue/30 flex items-center gap-1 shadow-xs">
                              <CalendarClock size={11} /> Scheduled for Tomorrow ({tomorrowMeeting?.time || m.time})
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              ✔ Finished Today
                            </span>
                          </>
                        ) : isTomorrowOnly ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-accent-blue/15 text-accent-blue border border-accent-blue/30 flex items-center gap-1 shadow-xs">
                            <CalendarClock size={11} /> Scheduled for Tomorrow
                          </span>
                        ) : isCompleted ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-background-primary text-text-secondary border border-border-subtle">
                            ✔ Finished
                          </span>
                        ) : isLive ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 animate-pulse flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Live / Joined
                          </span>
                        ) : null}

                        {isOwner && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                            Host
                          </span>
                        )}
                      </div>

                      {/* Subtitle helper or Notes */}
                      {isNextDayProgressed || isTomorrowOnly ? (
                        <p className="text-[11.5px] text-accent-blue font-medium mt-0.5 flex items-center gap-1">
                          <Calendar size={11} /> Join tomorrow from {tomorrowMeeting?.time || m.time} {m.duration?.includes('-') ? `to ${m.duration.split('-')[1]?.trim()}` : (m.duration ? `(${m.duration})` : '')}
                        </p>
                      ) : m.notes ? (
                        <p className="text-[11.5px] text-text-secondary line-clamp-1 mt-0.5">
                          {m.notes}
                        </p>
                      ) : null}

                      {/* Participants Avatars with RSVP Status */}
                      {m.participants && m.participants.length > 0 && (
                        <div className="flex items-center gap-1.5 mt-2">
                          <div className="flex -space-x-1.5 overflow-hidden">
                            {m.participants.slice(0, 5).map(p => (
                              <div key={p.id} className="relative inline-block" title={`${p.user_name} (${p.status})`}>
                                {p.user_avatar ? (
                                  <img src={p.user_avatar} alt={p.user_name} className="w-5 h-5 rounded-full ring-2 ring-background-secondary object-cover" />
                                ) : (
                                  <span className="w-5 h-5 rounded-full bg-accent-blue/20 ring-2 ring-background-secondary text-accent-blue text-[9px] font-bold flex items-center justify-center">
                                    {p.user_name.slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                                {/* RSVP dot */}
                                <span className={cn(
                                  'absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-background-secondary',
                                  p.status === 'accepted' ? 'bg-emerald-500' : p.status === 'declined' ? 'bg-accent-red' : 'bg-amber-400'
                                )} />
                              </div>
                            ))}
                          </div>
                          {m.participants.length > 5 && (
                            <span className="text-[10px] text-text-secondary">+{m.participants.length - 5}</span>
                          )}
                          <span className="text-[10.5px] text-text-secondary ml-1">
                            {m.participants.filter(p => p.status === 'accepted').length} accepted
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Actions: Google Calendar RSVP Prompt & Join / Status controls */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {/* RSVP Prompt for Invited Teammate */}
                    {!isOwner && myRsvpStatus === 'pending' && !isCompleted && !isTomorrowOnly && (
                      <div className="flex items-center gap-1.5 bg-background-primary p-1 rounded-xl border border-border-subtle">
                        <span className="text-[11px] font-medium text-text-secondary px-1.5">Going?</span>
                        <button
                          type="button"
                          onClick={() => handleAcceptMeeting(m.id)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-semibold transition-colors cursor-pointer shadow-xs"
                        >
                          <Check size={11} /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeclineMeeting(m.id)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-accent-red/10 text-text-secondary hover:text-accent-red text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          <X size={11} /> Decline
                        </button>
                      </div>
                    )}

                    {!isOwner && myRsvpStatus === 'accepted' && !isCompleted && !isTomorrowOnly && (
                      <span className="text-[11px] font-semibold text-emerald-500 flex items-center gap-1 px-2 py-1 bg-emerald-500/10 rounded-lg">
                        <Check size={12} /> Accepted
                      </span>
                    )}

                    {!isOwner && myRsvpStatus === 'declined' && (
                      <span className="text-[11px] font-semibold text-accent-red flex items-center gap-1 px-2 py-1 bg-accent-red/10 rounded-lg">
                        <X size={12} /> Declined
                      </span>
                    )}

                    {/* Join Meeting Link Button */}
                    {(tomorrowMeeting?.meeting_link || m.meeting_link) && (!isCompleted || isNextDayProgressed || isTomorrowOnly) && (
                      <a
                        href={tomorrowMeeting?.meeting_link || m.meeting_link}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => {
                          if (!isCompleted && !isTomorrowOnly && m.status !== 'in_progress') {
                            handleUpdateMeetingStatus(m.id, 'in_progress');
                          }
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-xs font-semibold rounded-xl transition-all cursor-pointer shadow-sm"
                        title={(isNextDayProgressed || isTomorrowOnly) ? `Join tomorrow from ${tomorrowMeeting?.time || m.time}` : 'Join meeting'}
                      >
                        <Video size={13} />
                        <span>{isNextDayProgressed || isTomorrowOnly ? 'Join Tomorrow' : 'Join'}</span>
                        <ExternalLink size={10} className="opacity-80" />
                      </a>
                    )}

                    {/* Mark as Finished / Live toggle */}
                    {!isCompleted ? (
                      <button
                        type="button"
                        onClick={() => handleUpdateMeetingStatus(m.id, 'completed')}
                        title="Mark meeting as finished"
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-border-subtle hover:border-emerald-500 hover:text-emerald-500 text-xs font-medium text-text-secondary transition-all cursor-pointer"
                      >
                        <CheckCircle2 size={13} />
                        <span className="hidden md:inline">Finish</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUpdateMeetingStatus(m.id, 'scheduled')}
                        className="text-[11px] font-medium text-text-secondary hover:text-accent-blue hover:underline cursor-pointer"
                      >
                        Reopen
                      </button>
                    )}

                    {/* Edit Meeting Button */}
                    <button
                      type="button"
                      onClick={() => setEditingMeeting(m)}
                      title="Edit meeting details and timing"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-border-subtle hover:border-accent-blue hover:text-accent-blue text-xs font-medium text-text-secondary transition-all cursor-pointer"
                    >
                      <Edit3 size={13} />
                      <span className="hidden lg:inline">Edit</span>
                    </button>

                    {/* 3-dots More Actions Menu */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setActiveMenuMeetingId(activeMenuMeetingId === m.id ? null : m.id)}
                        className="p-1.5 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-xl transition-colors cursor-pointer"
                        title="More options"
                      >
                        <MoreVertical size={14} />
                      </button>

                      {activeMenuMeetingId === m.id && (
                        <div 
                          className="absolute right-0 top-full mt-1.5 z-40 w-48 bg-background-secondary border border-border-subtle rounded-xl shadow-2xl p-1.5 flex flex-col gap-0.5 animate-in fade-in duration-100"
                          style={{ backgroundColor: 'var(--bg-secondary)', opacity: 1 }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMeeting(m);
                              setActiveMenuMeetingId(null);
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer flex items-center gap-2"
                          >
                            <Edit3 size={12} className="text-accent-blue" />
                            <span>Edit / Reschedule Details</span>
                          </button>

                          {m.meeting_link && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(m.meeting_link || '');
                                setActiveMenuMeetingId(null);
                                alert('Meeting link copied to clipboard!');
                              }}
                              className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer flex items-center gap-2"
                            >
                              <ExternalLink size={12} className="text-accent-blue" />
                              <span>Copy Meeting Link</span>
                            </button>
                          )}

                          <div className="px-2.5 py-1 text-[10px] uppercase font-bold text-text-secondary border-t border-border-subtle mt-0.5 pt-1">
                            Quick Reschedule
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date(Date.now() + 86400000);
                              handleRescheduleMeeting(m.id, isoDay(d));
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer flex items-center gap-2"
                          >
                            <Calendar size={12} className="text-accent-blue" />
                            <span>Reschedule to Tomorrow</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + ((7 - d.getDay() + 1) % 7 || 7));
                              handleRescheduleMeeting(m.id, isoDay(d));
                            }}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-text-primary hover:bg-accent-blue/10 hover:text-accent-blue rounded-lg transition-colors cursor-pointer flex items-center gap-2"
                          >
                            <CalendarCheck size={12} className="text-accent-blue" />
                            <span>Reschedule to Next Mon</span>
                          </button>

                          <div className="border-t border-border-subtle my-0.5" />
                          <button
                            type="button"
                            onClick={() => handleDeleteMeeting(m.id)}
                            className="w-full text-left px-2.5 py-1.5 text-xs text-accent-red hover:bg-accent-red/10 rounded-lg transition-colors cursor-pointer font-medium flex items-center gap-2"
                          >
                            <X size={12} />
                            <span>Cancel / Delete Meeting</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* TASK TIMING MODAL (Supports planned date, presets like 9 to 10, 10 to 11, etc. and custom hours) */}
      {timingTask && isMounted && (() => {
        const effTargetDate = timingDate || (timingTask.scheduled_date || timingTask.deadline || now).slice(0, 10);
        const localOverlap = getSlotOverlap(timingStart, timingEnd, timingTask.id, effTargetDate);
        const dbConflict = timingDbAvailability?.is_busy ? timingDbAvailability.conflicts?.[0] : null;
        const overlap = localOverlap.hasOverlap
          ? localOverlap
          : timingDbAvailability?.is_busy
            ? {
                hasOverlap: true,
                title: dbConflict?.title || timingDbAvailability.reasons?.[0] || 'Busy',
                type: (dbConflict?.type === 'meeting' || dbConflict?.type === 'google_event' ? 'meeting' : 'task') as 'task' | 'meeting',
              }
            : localOverlap;
        const freeSlots = getFreeSlotsToday(timingTask.id, effTargetDate);

        const modalEl = (
          <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-background-secondary border border-border-subtle rounded-2xl p-5 shadow-2xl w-full max-w-sm flex flex-col gap-4 animate-in zoom-in-95 duration-150 relative z-[10060]">
              <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-text-primary flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-accent-blue shrink-0" />
                    <span>Update Task Timing</span>
                  </h3>
                  <p className="text-xs text-text-secondary truncate mt-0.5">
                    {timingTask.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTimingTask(null)}
                  className="p-1 rounded-lg text-text-secondary hover:text-text-primary hover:bg-background-primary transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Overlap Warning Box if slot is occupied */}
              {overlap.hasOverlap && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle size={16} className="text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Overlap detected: </span>
                      <span>
                        &quot;{overlap.title}&quot; ({overlap.type === 'meeting' ? 'Meeting' : 'Task'}) is already scheduled at this time.
                      </span>
                    </div>
                  </div>

                  {freeSlots.length > 0 && (
                    <div className="pt-2 border-t border-amber-500/20">
                      <span className="text-[11px] font-semibold text-text-primary block mb-1.5">
                        You can schedule at this time:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {freeSlots.slice(0, 4).map(slot => (
                          <button
                            key={slot.label}
                            type="button"
                            onClick={() => {
                              setTimingStart(slot.start);
                              setTimingEnd(slot.end);
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-background-primary hover:bg-accent-blue hover:text-white border border-border-subtle transition-all cursor-pointer shadow-2xs"
                          >
                            {slot.label} ({slot.start}-{slot.end})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quick 1-Click Timing Slots */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-text-secondary uppercase tracking-wider">
                  Quick Preset Slots
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: '9 to 10', start: '09:00', end: '10:00' },
                    { label: '10 to 11', start: '10:00', end: '11:00' },
                    { label: '11 to 12', start: '11:00', end: '12:00' },
                    { label: '12 to 1', start: '12:00', end: '13:00' },
                    { label: '1 to 2', start: '13:00', end: '14:00' },
                    { label: '2 to 3', start: '14:00', end: '15:00' },
                    { label: '3 to 4', start: '15:00', end: '16:00' },
                    { label: '4 to 5', start: '16:00', end: '17:00' },
                    { label: '5 to 6', start: '17:00', end: '18:00' },
                  ].map(slot => {
                    const isCurrent = timingStart === slot.start && timingEnd === slot.end;
                    const slotOverlap = getSlotOverlap(slot.start, slot.end, timingTask.id, effTargetDate);
                    return (
                      <button
                        key={slot.label}
                        type="button"
                        onClick={() => {
                          setTimingStart(slot.start);
                          setTimingEnd(slot.end);
                        }}
                        className={cn(
                          'py-1.5 px-2 text-xs font-semibold rounded-lg border transition-all text-center cursor-pointer relative',
                          isCurrent
                            ? 'bg-accent-blue text-white border-accent-blue shadow-xs font-bold'
                            : slotOverlap.hasOverlap
                            ? 'bg-background-primary/60 border-amber-500/30 text-text-secondary hover:border-amber-500/60'
                            : 'bg-background-primary border-border-subtle hover:border-accent-blue/40 text-text-secondary hover:text-text-primary'
                        )}
                      >
                        <div className="flex items-center justify-center gap-1">
                          <span>{slot.label}</span>
                          {slotOverlap.hasOverlap && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title={`Occupied by ${slotOverlap.title}`} />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Planned Date + Custom Time Selector */}
              <div className="space-y-2 pt-2 border-t border-border-subtle/50">
                <div>
                  <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider block mb-1">Planned Date</span>
                  <input
                    type="date"
                    value={effTargetDate}
                    onChange={e => setTimingDate(e.target.value || now)}
                    className="w-full h-9 bg-background-primary border border-border-subtle rounded-lg px-2 text-xs text-text-primary focus:border-accent-blue outline-none"
                  />
                </div>
                <label className="text-[10px] font-bold text-text-secondary uppercase tracking-wider block">
                  Or Custom Start & End Time
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-text-secondary block mb-1">Start Time</span>
                    <input
                      type="time"
                      value={timingStart}
                      onChange={e => setTimingStart(e.target.value)}
                      className="w-full h-9 bg-background-primary border border-border-subtle rounded-lg px-2 text-xs text-text-primary focus:border-accent-blue outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-text-secondary block mb-1">End Time</span>
                    <input
                      type="time"
                      value={timingEnd}
                      onChange={e => setTimingEnd(e.target.value)}
                      className="w-full h-9 bg-background-primary border border-border-subtle rounded-lg px-2 text-xs text-text-primary focus:border-accent-blue outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Footer buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-border-subtle mt-1">
                <button
                  type="button"
                  onClick={handleClearTiming}
                  disabled={isSavingTiming}
                  className="text-xs text-accent-red hover:underline font-medium cursor-pointer"
                >
                  Clear Time
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTimingTask(null)}
                    disabled={isSavingTiming}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-text-secondary hover:bg-background-primary transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  {overlap.hasOverlap && (
                    <button
                      type="button"
                      onClick={() => handleSaveTiming(timingStart, timingEnd, true)}
                      disabled={isSavingTiming}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 cursor-pointer"
                    >
                      Schedule Anyway
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSaveTiming(timingStart, timingEnd)}
                    disabled={isSavingTiming || overlap.hasOverlap}
                    title={overlap.hasOverlap ? `Overlaps with ${overlap.title}` : 'Save Timing'}
                    className={cn(
                      "px-4 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs",
                      overlap.hasOverlap
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-not-allowed opacity-75"
                        : "bg-accent-blue hover:bg-accent-blue-hover text-white cursor-pointer"
                    )}
                  >
                    {isSavingTiming ? 'Saving...' : overlap.hasOverlap ? 'Overlap Blocked' : 'Save Timing'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );

        return typeof document !== 'undefined' ? createPortal(modalEl, document.body) : modalEl;
      })()}

      {/* EDIT / RESCHEDULE MEETING MODAL */}
      <EditMeetingModal
        isOpen={!!editingMeeting}
        onClose={() => setEditingMeeting(null)}
        onUpdated={onRefresh}
        meeting={editingMeeting}
        teammates={teammates}
        currentUserId={currentUserId}
      />
    </div>
  );
}

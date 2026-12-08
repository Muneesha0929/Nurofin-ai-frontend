'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Sun,
  Clock,
  Check,
  Sparkles,
  AlertTriangle,
  Bell,
  Calendar,
  CalendarClock,
  ListTodo,
  Loader2,
  Flag,
  GripHorizontal,
  Maximize2,
  Minimize2,
  ArrowLeft,
  Building2,
  Target,
  Pencil,
  Send,
  FolderKanban,
  User,
  MessageSquare,
  CheckCircle2,
  CalendarOff,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { WCTask, TaskComment, workcenterService } from '@/services/workcenter';
import { issuesService } from '@/services/issues';
import { tasksService } from '@/services/tasks';
import { projectsService } from '@/services/projects';
import { departmentTargetsService, TaskLinkInfo } from '@/services/departmentTargets';
import { usersService, UserAvailabilityResponse } from '@/services/users';
import { plannerService, ScheduleEvent } from '@/services/planner';
import { timelineService, type PriorityItem } from '@/services/timeline';
import { useStore } from '@/lib/store';
import { canSetPriority } from '@/components/timeline/PriorityChip';
import { formatPushedRange, formatDeptTaskCode, stripTaskCodePrefix } from '@/components/targets/ui';
import { Meeting, Project } from '@/types';
import { today, isoDay } from './Widgets';
import { CompleteTaskModal } from '@/components/CompleteTaskModal';

export interface PriorityRankInfo {
  label: string;
  rank: number;
  objectiveId?: number;
  objectiveTitle?: string;
}

interface PlanMyDayModalProps {
  isOpen: boolean;
  onClose: () => void;
  overdueTasks: WCTask[];
  allAssignedTasks?: WCTask[];
  priorityRanks?: Record<number, PriorityRankInfo>;
  ceoPriorities?: PriorityItem[];
  hodDeptIds?: number[];
  todayTasks: WCTask[];
  todayMeetings: Meeting[];
  onRefresh: () => void;
  onTaskPatched?: (taskId: number, patch: Partial<WCTask>) => void;
  onDonePlanning?: () => void;
  currentUserId?: string;
  initialPlanPriority?: PriorityItem | null;
}

const SLOTS = [
  { label: '09:00 – 10:00', start: '09:00', end: '10:00' },
  { label: '10:00 – 11:00', start: '10:00', end: '11:00' },
  { label: '11:00 – 12:00', start: '11:00', end: '12:00' },
  { label: '12:00 – 13:00', start: '12:00', end: '13:00' },
  { label: '13:00 – 14:00', start: '13:00', end: '14:00' },
  { label: '14:00 – 15:00', start: '14:00', end: '15:00' },
  { label: '15:00 – 16:00', start: '15:00', end: '16:00' },
  { label: '16:00 – 17:00', start: '16:00', end: '17:00' },
  { label: '17:00 – 18:00', start: '17:00', end: '18:00' },
];

const CEO_PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
const CEO_PRIO_CLS: Record<string, string> = {
  P1: 'bg-accent-red/15 text-accent-red border-accent-red/30',
  P2: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  P3: 'bg-accent-blue/15 text-accent-blue border-accent-blue/30',
};

const getTaskPriorityMeta = (
  t: WCTask,
  priorityRanks?: Record<number, PriorityRankInfo>,
  priorityTasksById?: Map<number, PriorityItem>
) => {
  const mapped = priorityRanks?.[Number(t.id)];
  if (mapped && CEO_PRIO_RANK[mapped.label]) {
    const cls = CEO_PRIO_CLS[mapped.label] || CEO_PRIO_CLS.P3;
    return { isPrioritySection: true, rank: mapped.rank, label: mapped.label, cls, objectiveId: mapped.objectiveId, objectiveTitle: mapped.objectiveTitle };
  }
  const directCeo = String((t as any).ceo_priority || '').trim().toUpperCase();
  if (CEO_PRIO_RANK[directCeo]) {
    return {
      isPrioritySection: true,
      rank: CEO_PRIO_RANK[directCeo],
      label: directCeo,
      cls: CEO_PRIO_CLS[directCeo],
      objectiveId: undefined as number | undefined,
      objectiveTitle: undefined,
    };
  }
  const pi = priorityTasksById?.get(Number(t.id));
  if (pi && CEO_PRIO_RANK[pi.priority]) {
    return {
      isPrioritySection: true,
      rank: CEO_PRIO_RANK[pi.priority],
      label: pi.priority,
      cls: CEO_PRIO_CLS[pi.priority],
      objectiveId: undefined as number | undefined,
      objectiveTitle: undefined,
    };
  }
  return {
    isPrioritySection: false,
    rank: 99,
    label: '',
    cls: '',
    objectiveId: undefined as number | undefined,
    objectiveTitle: undefined,
  };
};

const formatTimeRange = (start?: string | null, end?: string | null) => {
  if (!start) return null;
  const s = start.slice(0, 5);
  const e = end ? end.slice(0, 5) : '';
  return e ? `${s} – ${e}` : s;
};

type LocalScheduleMap = Record<number, { date: string; start: string; end: string }>;

// Auto-pushed and not planned again: its old day/slot is not a real plan.
const isPushedUnplanned = (t: WCTask, local: LocalScheduleMap) =>
  Boolean(t.pushed_to_next_day) && !local[Number(t.id)];

function effectiveScheduleOf(t: WCTask, local: LocalScheduleMap) {
  const l = local[Number(t.id)];
  if (isPushedUnplanned(t, local)) {
    return { date: (t.deadline || '').slice(0, 10), scheduledDateOnly: '', start: '', end: '' };
  }
  const date = (l?.date || t.scheduled_date || t.deadline || '').slice(0, 10);
  const scheduledDateOnly = (l?.date || t.scheduled_date || '').slice(0, 10);
  const start = l?.start ?? t.scheduled_start_time ?? '';
  const end = l?.end ?? t.scheduled_end_time ?? '';
  return { date, scheduledDateOnly, start, end };
}

function compareChronological(
  a: WCTask,
  b: WCTask,
  local: LocalScheduleMap,
  priorityRanks?: Record<number, PriorityRankInfo>,
  priorityTasksById?: Map<number, PriorityItem>
) {
  const sa = effectiveScheduleOf(a, local);
  const sb = effectiveScheduleOf(b, local);
  const da = sa.date || '9999-12-31';
  const db = sb.date || '9999-12-31';
  if (da !== db) return da.localeCompare(db);

  if (sa.start && !sb.start) return -1;
  if (!sa.start && sb.start) return 1;
  if (sa.start && sb.start && sa.start !== sb.start) return sa.start.localeCompare(sb.start);
  if (sa.end && sb.end && sa.end !== sb.end) return sa.end.localeCompare(sb.end);

  const ra = getTaskPriorityMeta(a, priorityRanks, priorityTasksById).rank;
  const rb = getTaskPriorityMeta(b, priorityRanks, priorityTasksById).rank;
  if (ra !== rb) return ra - rb;
  return Number(a.id) - Number(b.id);
}

export function PlanMyDayModal({
  isOpen,
  onClose,
  overdueTasks = [],
  allAssignedTasks = [],
  priorityRanks,
  ceoPriorities = [],
  hodDeptIds = [],
  todayTasks = [],
  todayMeetings = [],
  onRefresh,
  onTaskPatched,
  onDonePlanning,
  currentUserId,
  initialPlanPriority,
}: PlanMyDayModalProps) {
  const now = today();
  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return isoDay(d);
  }, []);

  const { userProfile } = useStore();
  const isCeo = canSetPriority(userProfile);
  const canManageObjective = (deptId?: number) => {
    const role = String(userProfile?.role || '').toLowerCase();
    if (['ceo', 'super_admin', 'director', 'admin'].includes(role) || String(userProfile?.id) === '1') return true;
    return deptId != null && hodDeptIds.includes(Number(deptId));
  };

  const [activeTab, setActiveTab] = useState<'plan' | 'scheduled' | 'all'>('plan');
  const [doneBanner, setDoneBanner] = useState(false);

  const [completingTask, setCompletingTask] = useState<WCTask | null>(null);
  const [extendedTime, setExtendedTime] = useState('');
  const [completedLocally, setCompletedLocally] = useState<Set<number>>(new Set());
  const [scheduledLocally, setScheduledLocally] = useState<LocalScheduleMap>({});
  const [scheduledObjIdsLocally, setScheduledObjIdsLocally] = useState<Set<number>>(new Set());
  const [completedObjIdsLocally, setCompletedObjIdsLocally] = useState<Set<number>>(new Set());
  const [createdTasksLocally, setCreatedTasksLocally] = useState<WCTask[]>([]);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [schedulingTask, setSchedulingTask] = useState<WCTask | null>(null);
  const [schedulingObjective, setSchedulingObjective] = useState<PriorityItem | null>(null);
  const [slotDate, setSlotDate] = useState(now);
  const [slotStart, setSlotStart] = useState('10:00');
  const [slotEnd, setSlotEnd] = useState('11:00');
  const [slotDbAvailability, setSlotDbAvailability] = useState<UserAvailabilityResponse | null>(null);
  const [assigneeDayEvents, setAssigneeDayEvents] = useState<ScheduleEvent[]>([]);
  const [p1Warning, setP1Warning] = useState<string | null>(null);
  const [pendingDoTodayTask, setPendingDoTodayTask] = useState<WCTask | null>(null);
  const [confirmCloseWarning, setConfirmCloseWarning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [remindedIds, setRemindedIds] = useState<Set<number>>(new Set());
  const [taskLinksMap, setTaskLinksMap] = useState<Record<string, TaskLinkInfo>>({});
  const [teammatesList, setTeammatesList] = useState<Array<{ id: number; name: string }>>([]);
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [patchedTasksLocally, setPatchedTasksLocally] = useState<Record<number, Partial<WCTask>>>({});

  // Full Task Detail & Edit state inside Plan My Day
  const [detailTask, setDetailTask] = useState<WCTask | null>(null);
  const [detailEditing, setDetailEditing] = useState(false);
  const [detailComments, setDetailComments] = useState<TaskComment[]>([]);
  const [loadingDetailComments, setLoadingDetailComments] = useState(false);
  const [newFollowup, setNewFollowup] = useState('');
  const [postingFollowup, setPostingFollowup] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState('todo');
  const [editPriority, setEditPriority] = useState('medium');
  const [editCeoPriority, setEditCeoPriority] = useState<string>('');
  const [editAssigneeId, setEditAssigneeId] = useState<string>('');
  const [editProjectId, setEditProjectId] = useState<string>('');
  const [editDeadline, setEditDeadline] = useState<string>('');
  const [editDeadlineReason, setEditDeadlineReason] = useState<string>('');
  const [editScheduledDate, setEditScheduledDate] = useState<string>('');
  const [editStartTime, setEditStartTime] = useState<string>('');
  const [editEndTime, setEditEndTime] = useState<string>('');
  const [savingDetail, setSavingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Inline Push Task state inside Plan My Day
  const [pushingTask, setPushingTask] = useState<WCTask | null>(null);
  const [pushDate, setPushDate] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  // Draggable + Resizable dialog state so full task titles are always easy to read
  const [dragPos, setDragPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [boxSize, setBoxSize] = useState<{ w: number | null; h: number | null }>({ w: null, h: null });
  const [isExpanded, setIsExpanded] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeState = useRef<{ axis: 'x' | 'y' | 'xy'; startX: number; startY: number; origW: number; origH: number } | null>(null);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    setActiveTab('plan');
    setDoneBanner(false);
    setP1Warning(null);
    setPendingDoTodayTask(null);
    setSchedulingTask(null);
    setSchedulingObjective(null);
    setConfirmCloseWarning(false);
    setActionError(null);
    setCompletedLocally(new Set());
    setScheduledLocally({});
    setPatchedTasksLocally({});
    setScheduledObjIdsLocally(new Set());
    setCompletedObjIdsLocally(new Set());
    setCreatedTasksLocally([]);
    setDetailTask(null);
    setDetailEditing(false);
    setDetailError(null);
    setPushingTask(null);
    setDragPos({ x: 0, y: 0 });
    setBoxSize({ w: null, h: null });
    setIsExpanded(false);
    usersService.getUsers()
      .then(us => setTeammatesList((us || []).map(u => ({ id: Number(u.id), name: u.name }))))
      .catch(() => {});
    projectsService.getProjects()
      .then(ps => setProjectsList(ps || []))
      .catch(() => {});
    try {
      const saved = localStorage.getItem(`nurofin-pmd-remind:${currentUserId || 'me'}:${now}`);
      if (saved) setRemindedIds(new Set(JSON.parse(saved)));
      else setRemindedIds(new Set());
    } catch {
      setRemindedIds(new Set());
    }
    if (initialPlanPriority) {
      const isTaskItem = initialPlanPriority.kind === 'task' || (initialPlanPriority.task_id != null && initialPlanPriority.task_id > 0);
      if (isTaskItem && initialPlanPriority.task_id) {
        const matchedTask = [...(allAssignedTasks || []), ...(overdueTasks || []), ...(todayTasks || [])]
          .find(t => Number(t.id) === Number(initialPlanPriority.task_id));
        const targetTask = matchedTask || ({
          id: Number(initialPlanPriority.task_id),
          title: initialPlanPriority.title,
          status: initialPlanPriority.status || 'todo',
          priority: 'medium',
          ceo_priority: initialPlanPriority.priority,
          assigned_to_id: initialPlanPriority.owner?.id ?? null,
          deadline: initialPlanPriority.deadline || null,
          subtasks: [],
        } as unknown as WCTask);
        setSchedulingTask(targetTask);
        setSlotDate(now);
        setSlotStart((targetTask.scheduled_start_time || '10:00').slice(0, 5));
        setSlotEnd((targetTask.scheduled_end_time || '11:00').slice(0, 5));
      } else {
        setSchedulingObjective(initialPlanPriority);
        setSlotDate(now);
        setSlotStart('10:00');
        setSlotEnd('11:00');
      }
    }
  }, [isOpen, currentUserId, now, initialPlanPriority]);

  useEffect(() => {
    if (!isOpen) return;
    const onMove = (e: MouseEvent) => {
      if (dragState.current) {
        const dx = e.clientX - dragState.current.startX;
        const dy = e.clientY - dragState.current.startY;
        const maxX = Math.max(120, Math.floor(window.innerWidth * 0.42));
        const maxY = Math.max(80, Math.floor(window.innerHeight * 0.38));
        setDragPos({
          x: Math.max(-maxX, Math.min(maxX, dragState.current.origX + dx)),
          y: Math.max(-maxY, Math.min(maxY, dragState.current.origY + dy)),
        });
      } else if (resizeState.current) {
        const { axis, startX, startY, origW, origH } = resizeState.current;
        const nextW = axis === 'y' ? origW : Math.max(460, Math.min(window.innerWidth - 24, origW + (e.clientX - startX)));
        const nextH = axis === 'x' ? origH : Math.max(360, Math.min(window.innerHeight - 24, origH + (e.clientY - startY)));
        setBoxSize({ w: nextW, h: nextH });
        setIsExpanded(false);
      }
    };
    const onUp = () => {
      dragState.current = null;
      resizeState.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isOpen]);

  const startDrag = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragState.current = { startX: e.clientX, startY: e.clientY, origX: dragPos.x, origY: dragPos.y };
  };

  const startResize = (axis: 'x' | 'y' | 'xy') => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = dialogRef.current?.getBoundingClientRect();
    resizeState.current = {
      axis,
      startX: e.clientX,
      startY: e.clientY,
      origW: rect ? rect.width : 780,
      origH: rect ? rect.height : Math.round(window.innerHeight * 0.85),
    };
  };

  const isDone = (status?: string) =>
    ['completed', 'done', 'resolved', 'closed'].includes(String(status || '').toLowerCase());

  const priorityTasksById = useMemo(() => {
    const m = new Map<number, PriorityItem>();
    for (const pi of ceoPriorities || []) {
      if ((pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0)) && pi.status !== 'done' && pi.status !== 'completed') {
        m.set(Number(pi.task_id), pi);
      }
    }
    return m;
  }, [ceoPriorities]);

  // Combine all active tasks strictly assigned to this user
  const myPlanningPool = useMemo(() => {
    const map = new Map<number, WCTask>();
    const combined = [...createdTasksLocally, ...(allAssignedTasks || []), ...(overdueTasks || []), ...(todayTasks || [])];
    for (const rawT of combined) {
      if (!rawT || rawT.id === undefined || rawT.id === null) continue;
      const tid = Number(rawT.id);
      const localPatch = patchedTasksLocally[tid];
      const t = localPatch ? ({ ...rawT, ...localPatch } as WCTask) : rawT;
      if (isDone(t.status)) continue;
      if (completedLocally.has(tid)) continue;
      const isMine = currentUserId
        ? (t.assigned_to_id != null && String(t.assigned_to_id) === String(currentUserId))
        : (t.assigned_to_id != null);
      if (!isMine) continue;
      if (!map.has(tid)) map.set(tid, t);
    }

    // Ensure assigned CEO priority tasks from /priorities/mine appear even if absent from task list
    for (const [tid, pi] of priorityTasksById.entries()) {
      if (completedLocally.has(tid) || map.has(tid)) continue;
      const isOwnedByMe = pi.owner?.id != null && (!currentUserId || String(pi.owner.id) === String(currentUserId));
      if (!isOwnedByMe) continue;
      const localPatch = patchedTasksLocally[tid];
      const baseTask = {
        id: tid,
        title: pi.title,
        description: null,
        status: pi.status || 'todo',
        priority: 'medium',
        ceo_priority: pi.priority,
        deadline: pi.deadline,
        scheduled_date: pi.scheduled_date ?? null,
        scheduled_start_time: pi.scheduled_start_time ?? null,
        scheduled_end_time: pi.scheduled_end_time ?? null,
        assigned_to_id: pi.owner?.id ?? null,
        assigned_to_name: pi.owner?.name ?? null,
        project_id: null,
        project_name: pi.department?.name || null,
        parent_id: null,
        quarter_id: null,
        subtasks: [],
      } as any;
      const merged = localPatch ? ({ ...baseTask, ...localPatch } as WCTask) : baseTask;
      if (isDone(merged.status)) continue;
      if (currentUserId && String(merged.assigned_to_id) !== String(currentUserId)) continue;
      map.set(tid, merged);
    }
    return Array.from(map.values());
  }, [createdTasksLocally, allAssignedTasks, overdueTasks, todayTasks, currentUserId, completedLocally, patchedTasksLocally, priorityTasksById]);

  useEffect(() => {
    if (!isOpen) return;
    const ids = myPlanningPool.map(t => Number(t.id)).filter(id => Number.isFinite(id) && id > 0);
    if (ids.length === 0) { setTaskLinksMap({}); return; }
    departmentTargetsService.taskLinks(ids).then(setTaskLinksMap).catch(() => {});
  }, [isOpen, myPlanningPool]);

  // Split into: 1) CEO Priority Tasks (P1, P2, P3)  2) Normal Assigned Tasks
  const { priorityTasks, otherTasks, pushedTasks } = useMemo(() => {
    const prios: Array<{ task: WCTask; meta: ReturnType<typeof getTaskPriorityMeta> }> = [];
    const others: Array<{ task: WCTask; meta: ReturnType<typeof getTaskPriorityMeta> }> = [];
    const pushed: Array<{ task: WCTask; meta: ReturnType<typeof getTaskPriorityMeta> }> = [];

    for (const t of myPlanningPool) {
      const meta = getTaskPriorityMeta(t, priorityRanks, priorityTasksById);
      if (meta.isPrioritySection) prios.push({ task: t, meta });
      else if (isPushedUnplanned(t, scheduledLocally)) pushed.push({ task: t, meta });
      else others.push({ task: t, meta });
    }
    // Oldest leftovers first
    pushed.sort((a, b) => String(a.task.pushed_from_date || a.task.deadline || '').localeCompare(String(b.task.pushed_from_date || b.task.deadline || '')));

    prios.sort((a, b) => {
      if (a.meta.rank !== b.meta.rank) return a.meta.rank - b.meta.rank;
      return compareChronological(a.task, b.task, scheduledLocally, priorityRanks, priorityTasksById);
    });

    others.sort((a, b) => compareChronological(a.task, b.task, scheduledLocally, priorityRanks, priorityTasksById));

    return { priorityTasks: prios, otherTasks: others, pushedTasks: pushed };
  }, [myPlanningPool, priorityRanks, priorityTasksById, scheduledLocally]);

  // CEO Priority Objectives/Sub-objectives assigned to this user that do not yet have any linked task in myPlanningPool
  const unlinkedPriorityObjectives = useMemo(() => {
    return (ceoPriorities || [])
      .filter(pi => {
        if (!pi || pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0)) return false;
        if (currentUserId && (!pi.owner?.id || String(pi.owner.id) !== String(currentUserId))) return false;
        if (!CEO_PRIO_RANK[pi.priority] || pi.status === 'done' || pi.status === 'completed') return false;
        if (scheduledObjIdsLocally.has(pi.objective_id) || completedObjIdsLocally.has(pi.objective_id)) return false;
        const matchedTaskExists = priorityTasks.some(({ meta }) =>
          Boolean(
            (meta.objectiveId != null && Number(meta.objectiveId) === Number(pi.objective_id)) ||
            (meta.objectiveTitle && (meta.objectiveTitle === pi.full_code || meta.objectiveTitle === pi.title))
          )
        );
        return !matchedTaskExists;
      })
      .sort((a, b) => (CEO_PRIO_RANK[a.priority] ?? 9) - (CEO_PRIO_RANK[b.priority] ?? 9));
  }, [ceoPriorities, priorityTasks, scheduledObjIdsLocally, completedObjIdsLocally, currentUserId]);

  // Scheduled tasks (have explicit scheduled start time), sorted chronologically
  const scheduledChronological = useMemo(() => {
    return myPlanningPool
      .filter(t => {
        const eff = effectiveScheduleOf(t, scheduledLocally);
        return Boolean(eff.start);
      })
      .sort((a, b) => compareChronological(a, b, scheduledLocally, priorityRanks, priorityTasksById))
      .map(task => ({ task, meta: getTaskPriorityMeta(task, priorityRanks, priorityTasksById) }));
  }, [myPlanningPool, scheduledLocally, priorityRanks, priorityTasksById]);

  // All tasks assigned to the user, sorted chronologically with time ranges
  const allAssignedChronological = useMemo(() => {
    return [...myPlanningPool]
      .sort((a, b) => compareChronological(a, b, scheduledLocally, priorityRanks, priorityTasksById))
      .map(task => ({ task, meta: getTaskPriorityMeta(task, priorityRanks, priorityTasksById) }));
  }, [myPlanningPool, scheduledLocally, priorityRanks, priorityTasksById]);

  // Any P1/P2/P3 priority task not yet given a time slot (or planned for a future date) and not completed
  const unplannedPriorityTasks = useMemo(() => {
    return priorityTasks.filter(({ task }) => {
      const eff = effectiveScheduleOf(task, scheduledLocally);
      const hasTimeSlot = Boolean(scheduledLocally[Number(task.id)] || eff.start);
      const isPlannedFuture = Boolean(eff.scheduledDateOnly && eff.scheduledDateOnly > now);
      return !hasTimeSlot && !isPlannedFuture;
    });
  }, [priorityTasks, now, scheduledLocally]);

  const toMinutes = (hhmm: string) => {
    const [h, m] = (hhmm || '09:00').split(':').map(n => parseInt(n, 10));
    return (isNaN(h) ? 9 : h) * 60 + (isNaN(m) ? 0 : m);
  };

  const targetScheduleUserId = schedulingTask?.assigned_to_id || schedulingObjective?.owner?.id || (currentUserId ? Number(currentUserId) : null);
  const targetScheduleUserName = schedulingTask?.assigned_to_name || schedulingObjective?.owner?.name || 'Your';

  const checkOverlap = (startStr: string, endStr: string, ignoreTaskId?: number, targetDate: string = now) => {
    const sMin = toMinutes(startStr);
    const eMin = toMinutes(endStr);

    if (targetScheduleUserId && String(targetScheduleUserId) !== String(currentUserId)) {
      const evtConflict = assigneeDayEvents.find(ev => {
        const evDate = (ev.date || (ev.start ? ev.start.slice(0, 10) : '')).slice(0, 10);
        if (evDate && evDate !== targetDate) return false;
        const st = ev.start_time || (ev.start && ev.start.includes('T') ? ev.start.slice(11, 16) : '');
        const et = ev.end_time || (ev.end && ev.end.includes('T') ? ev.end.slice(11, 16) : '');
        if (!st) return false;
        const ms = toMinutes(st);
        const me = et ? toMinutes(et) : ms + 60;
        return sMin < me && eMin > ms;
      });
      if (evtConflict) return { conflict: true, title: evtConflict.title, kind: (evtConflict.type === 'meeting' ? 'meeting' : 'task') as 'task' | 'meeting' };
      return { conflict: false, title: '', kind: 'task' as const };
    }

    const candidateTasks = [...myPlanningPool, ...(todayTasks || [])];
    const seen = new Set<number>();
    const taskConflict = candidateTasks.find(t => {
      if (!t || t.id === undefined) return false;
      const tid = Number(t.id);
      if (seen.has(tid)) return false;
      seen.add(tid);
      if (ignoreTaskId && tid === Number(ignoreTaskId)) return false;
      if (isDone(t.status) || completedLocally.has(tid)) return false;
      const eff = effectiveScheduleOf(t, scheduledLocally);
      if (eff.date !== targetDate) return false;
      if (!eff.start) return false;
      const ts = toMinutes(eff.start);
      const te = eff.end ? toMinutes(eff.end) : ts + 60;
      return sMin < te && eMin > ts;
    });
    if (taskConflict) return { conflict: true, title: taskConflict.title, kind: 'task' as const };

    if (targetDate === now) {
      const meetingConflict = (todayMeetings || []).find(m => {
        if (m.status === 'cancelled' || m.status === 'completed' || !m.time) return false;
        const ms = toMinutes(m.time);
        const me = m.end_time ? toMinutes(m.end_time) : ms + 60;
        return sMin < me && eMin > ms;
      });
      if (meetingConflict) return { conflict: true, title: meetingConflict.title, kind: 'meeting' as const };
    }

    return { conflict: false, title: '', kind: 'task' as const };
  };

  const freeSlots = useMemo(
    () => SLOTS.filter(s => !checkOverlap(s.start, s.end, schedulingTask?.id, slotDate).conflict),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myPlanningPool, todayTasks, todayMeetings, schedulingTask, slotDate, now, completedLocally, scheduledLocally]
  );

  useEffect(() => {
    if (!isOpen || (!schedulingTask && !schedulingObjective) || !targetScheduleUserId) {
      setSlotDbAvailability(null);
      setAssigneeDayEvents([]);
      return;
    }
    const targetDate = slotDate || now;
    const ctrl = new AbortController();
    plannerService.getSchedule(Number(targetScheduleUserId), targetDate, targetDate)
      .then(res => setAssigneeDayEvents(res?.schedule || []))
      .catch(() => setAssigneeDayEvents([]));

    if (!slotStart || !slotEnd || slotEnd <= slotStart) return () => ctrl.abort();
    const timer = setTimeout(() => {
      usersService.checkAvailability(String(targetScheduleUserId), targetDate, slotStart, slotEnd, schedulingTask?.id && schedulingTask.id > 0 ? schedulingTask.id : undefined, ctrl.signal)
        .then(setSlotDbAvailability)
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [isOpen, schedulingTask, schedulingObjective, targetScheduleUserId, slotDate, slotStart, slotEnd, now]);

  if (!isOpen) return null;

  const openObjectiveTimePicker = (pi: PriorityItem) => {
    setActionError(null);
    setConfirmCloseWarning(false);
    setP1Warning(null);
    setPendingDoTodayTask(null);
    setSchedulingTask(null);
    setSchedulingObjective(pi);
    const initialDate = now;
    setSlotDate(initialDate);
    const firstFree = SLOTS.find(s => !checkOverlap(s.start, s.end, undefined, initialDate).conflict) || SLOTS[0];
    setSlotStart(firstFree.start);
    setSlotEnd(firstFree.end);
  };

  const openTimePicker = (task: WCTask, forceIgnoreP1 = false) => {
    setActionError(null);
    setConfirmCloseWarning(false);
    const meta = getTaskPriorityMeta(task, priorityRanks, priorityTasksById);
    if (!forceIgnoreP1 && meta.rank > 1) {
      const unplannedTopP1 = unplannedPriorityTasks.find(
        p => p.meta.rank === 1 && Number(p.task.id) !== Number(task.id)
      );
      if (unplannedTopP1) {
        setP1Warning(`Your ${unplannedTopP1.meta.label} task "${unplannedTopP1.task.title}" is a priority and is not scheduled yet.`);
        setPendingDoTodayTask(task);
        return;
      }
    }

    setP1Warning(null);
    setPendingDoTodayTask(null);
    setSchedulingObjective(null);
    setSchedulingTask(task);
    const eff = effectiveScheduleOf(task, scheduledLocally);
    const initialDate = eff.scheduledDateOnly && eff.scheduledDateOnly >= now ? eff.scheduledDateOnly : now;
    setSlotDate(initialDate);
    const firstFree = SLOTS.find(s => !checkOverlap(s.start, s.end, task.id, initialDate).conflict) || SLOTS[0];
    setSlotStart(eff.start ? eff.start.slice(0, 5) : firstFree.start);
    setSlotEnd(eff.end ? eff.end.slice(0, 5) : firstFree.end);
  };

  const confirmSchedule = async () => {
    if (!schedulingTask && !schedulingObjective) return;
    if (!slotStart || !slotEnd || slotEnd <= slotStart) {
      setActionError('End time must be after start time.');
      return;
    }
    const targetDate = slotDate || now;
    setActionError(null);

    if (schedulingObjective) {
      setBusyTaskId(-schedulingObjective.objective_id);
      try {
        const created: any = await workcenterService.createTask({
          title: schedulingObjective.title,
          priority: 'medium',
          ...(isCeo ? { ceo_priority: schedulingObjective.priority } : {}),
          assigned_to_id: schedulingObjective.owner?.id ? Number(schedulingObjective.owner.id) : (currentUserId ? Number(currentUserId) : undefined),
          deadline: schedulingObjective.deadline || targetDate,
          scheduled_date: targetDate,
          scheduled_start_time: slotStart,
          scheduled_end_time: slotEnd,
        });
        const newId = created?.id ?? created?.data?.id;
        if (newId) {
          await departmentTargetsService.linkTask(schedulingObjective.objective_id, Number(newId)).catch(() => {});
          const hydratedTask: WCTask = {
            ...(created?.data || created),
            id: Number(newId),
            title: created?.title || schedulingObjective.title,
            status: created?.status || 'todo',
            priority: created?.priority || 'medium',
            ceo_priority: schedulingObjective.priority,
            assigned_to_id: created?.assigned_to_id ?? (currentUserId ? Number(currentUserId) : null),
            deadline: created?.deadline || schedulingObjective.deadline || targetDate,
            scheduled_date: targetDate,
            scheduled_start_time: slotStart,
            scheduled_end_time: slotEnd,
            subtasks: created?.subtasks || [],
          };
          setCreatedTasksLocally(prev => [hydratedTask, ...prev.filter(x => Number(x.id) !== Number(newId))]);
          setScheduledLocally(prev => ({ ...prev, [Number(newId)]: { date: targetDate, start: slotStart, end: slotEnd } }));
        }
        setScheduledObjIdsLocally(prev => new Set(prev).add(schedulingObjective.objective_id));
        setSchedulingObjective(null);
        onRefresh();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('task:created'));
          window.dispatchEvent(new CustomEvent('cos:changed'));
        }
      } catch (err: any) {
        setActionError(err?.message || 'Failed to schedule priority objective. Please try again.');
      } finally {
        setBusyTaskId(null);
      }
      return;
    }

    if (!schedulingTask) return;
    const targetTask = schedulingTask;
    const prevSchedule = scheduledLocally[Number(targetTask.id)];
    const patchPayload = {
      scheduled_date: targetDate,
      ...(targetTask.deadline ? {} : { deadline: targetDate }),
      scheduled_start_time: slotStart,
      scheduled_end_time: slotEnd,
    };

    // Apply optimistically so the UI responds immediately with zero wait
    setScheduledLocally(prev => ({ ...prev, [Number(targetTask.id)]: { date: targetDate, start: slotStart, end: slotEnd } }));
    setCreatedTasksLocally(prev => prev.map(x => Number(x.id) === Number(targetTask.id) ? { ...x, ...patchPayload, pushed_to_next_day: false } : x));
    onTaskPatched?.(Number(targetTask.id), { ...patchPayload, pushed_to_next_day: false });
    setSchedulingTask(null);
    setBusyTaskId(targetTask.id);

    try {
      const realIssueId = (targetTask as any).issue_id ?? (targetTask.id < 0 ? Math.abs(targetTask.id) : null);
      if (realIssueId && targetTask.id < 0) {
        await issuesService.updateIssue(realIssueId, {
          deadline: targetTask.deadline || targetDate,
          scheduled_date: targetDate,
          scheduled_start_time: slotStart,
          scheduled_end_time: slotEnd,
        } as any);
      } else {
        await workcenterService.updateTask(targetTask.id, patchPayload);
      }
      onRefresh();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
    } catch (err: any) {
      // Roll back optimistic state on error
      setScheduledLocally(prev => {
        const next = { ...prev };
        if (prevSchedule) next[Number(targetTask.id)] = prevSchedule;
        else delete next[Number(targetTask.id)];
        return next;
      });
      onTaskPatched?.(Number(targetTask.id), {
        scheduled_date: targetTask.scheduled_date ?? null,
        scheduled_start_time: targetTask.scheduled_start_time ?? null,
        scheduled_end_time: targetTask.scheduled_end_time ?? null,
        deadline: targetTask.deadline ?? null,
      });
      setActionError(err?.message || 'Failed to update planned date & time slot. Please try again.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleRemindLater = (task: WCTask) => {
    const next = new Set(remindedIds);
    next.add(task.id);
    setRemindedIds(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(`nurofin-pmd-remind:${currentUserId || 'me'}:${now}`, JSON.stringify([...next]));
    }
  };

  const openTaskDetail = (task: WCTask, startInEdit = false) => {
    setDetailError(null);
    setDetailTask(task);
    setDetailEditing(startInEdit);
    const eff = effectiveScheduleOf(task, scheduledLocally);
    setEditTitle(task.title || '');
    setEditDesc(task.description || '');
    setEditStatus(task.status || 'todo');
    setEditPriority(task.priority || 'medium');
    setEditCeoPriority(String((task as any).ceo_priority || ''));
    setEditAssigneeId(task.assigned_to_id != null ? String(task.assigned_to_id) : '');
    setEditProjectId(task.project_id != null ? String(task.project_id) : '');
    setEditDeadline(task.deadline ? String(task.deadline).slice(0, 10) : '');
    setEditDeadlineReason('');
    setEditScheduledDate(eff.scheduledDateOnly || '');
    setEditStartTime(eff.start ? eff.start.slice(0, 5) : '');
    setEditEndTime(eff.end ? eff.end.slice(0, 5) : '');
    setNewFollowup('');
    if (task.id > 0) {
      setLoadingDetailComments(true);
      workcenterService.getComments(task.id)
        .then(list => setDetailComments(Array.isArray(list) ? list : []))
        .catch(() => setDetailComments([]))
        .finally(() => setLoadingDetailComments(false));
      // Fetch full task record in case subtasks/description weren't hydrated
      workcenterService.getTask(task.id)
        .then(full => {
          if (!full) return;
          setDetailTask(prev => (prev && Number(prev.id) === Number(full.id) ? { ...prev, ...full } : prev));
          if (!startInEdit) {
            setEditTitle(full.title || '');
            setEditDesc(full.description || '');
          }
        })
        .catch(() => {});
    } else {
      setDetailComments([]);
    }
  };

  const saveTaskDetailEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTask) return;
    if (!editTitle.trim()) {
      setDetailError('Task name cannot be empty.');
      return;
    }
    if (editStartTime && editEndTime && editEndTime <= editStartTime) {
      setDetailError('End time must be after start time.');
      return;
    }
    const oldDeadline = detailTask.deadline ? String(detailTask.deadline).slice(0, 10) : '';
    const newDeadline = editDeadline.trim().slice(0, 10);
    const deadlineChanged = Boolean(oldDeadline && newDeadline && oldDeadline !== newDeadline);
    if (deadlineChanged && editDeadlineReason.trim().length < 3) {
      setDetailError('Please enter a short reason (at least 3 chars) for moving an existing deadline.');
      return;
    }

    setSavingDetail(true);
    setDetailError(null);
    try {
      const realIssueId = (detailTask as any).issue_id ?? (detailTask.id < 0 ? Math.abs(detailTask.id) : null);
      const nextAssigneeNum = editAssigneeId ? Number(editAssigneeId) : 0;
      const nextProjectNum = editProjectId ? Number(editProjectId) : 0;
      const nextAssigneeName = nextAssigneeNum
        ? (teammatesList.find(u => u.id === nextAssigneeNum)?.name || detailTask.assigned_to_name || null)
        : null;
      const nextProjectName = nextProjectNum
        ? (projectsList.find(p => Number(p.id) === nextProjectNum)?.name || detailTask.project_name || null)
        : null;

      if (realIssueId && detailTask.id < 0) {
        await issuesService.updateIssue(realIssueId, {
          title: editTitle.trim(),
          description: editDesc.trim() || undefined,
          status: editStatus === 'completed' ? 'resolved' : editStatus,
          priority: editPriority,
          assigned_user_id: nextAssigneeNum || null,
          project_id: nextProjectNum || null,
          deadline: newDeadline || undefined,
          scheduled_date: editScheduledDate || '',
          scheduled_start_time: editStartTime || '',
          scheduled_end_time: editEndTime || '',
        } as any);
      } else {
        if (deadlineChanged && detailTask.id > 0) {
          await timelineService.extendTask(detailTask.id, newDeadline, editDeadlineReason.trim());
        }
        const canEditPrio = isCeo || String(detailTask.assigned_to_id || '') === String(currentUserId || '') || String(detailTask.assigned_by_id || '') === String(currentUserId || '');
        await workcenterService.updateTask(detailTask.id, {
          title: editTitle.trim(),
          description: editDesc.trim(),
          status: editStatus,
          priority: editPriority,
          ...(canEditPrio ? { ceo_priority: (editCeoPriority || null) as any } : {}),
          assigned_to_id: nextAssigneeNum,
          project_id: nextProjectNum,
          ...(!oldDeadline && newDeadline ? { deadline: newDeadline } : {}),
          scheduled_date: editScheduledDate || '',
          scheduled_start_time: editStartTime || '',
          scheduled_end_time: editEndTime || '',
        });
      }

      const patch: Partial<WCTask> = {
        title: editTitle.trim(),
        description: editDesc.trim() || null,
        status: editStatus,
        priority: editPriority,
        ...(editCeoPriority !== undefined ? { ceo_priority: (editCeoPriority || null) as any } : {}),
        assigned_to_id: nextAssigneeNum || null,
        assigned_to_name: nextAssigneeName,
        project_id: nextProjectNum || null,
        project_name: nextProjectName,
        deadline: newDeadline || detailTask.deadline || null,
        scheduled_date: editScheduledDate || null,
        scheduled_start_time: editStartTime || null,
        scheduled_end_time: editEndTime || null,
        ...((editScheduledDate || editStartTime) ? { pushed_to_next_day: false } : {}),
      };
      setPatchedTasksLocally(prev => ({ ...prev, [Number(detailTask.id)]: { ...(prev[Number(detailTask.id)] || {}), ...patch } }));
      if (editStartTime) {
        setScheduledLocally(prev => ({
          ...prev,
          [Number(detailTask.id)]: { date: editScheduledDate || newDeadline || now, start: editStartTime, end: editEndTime || '' },
        }));
      } else {
        setScheduledLocally(prev => {
          const next = { ...prev };
          delete next[Number(detailTask.id)];
          return next;
        });
      }
      setDetailTask(prev => (prev ? { ...prev, ...patch } : null));
      onTaskPatched?.(Number(detailTask.id), patch);
      setDetailEditing(false);
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('task:created'));
        window.dispatchEvent(new CustomEvent('cos:changed'));
      }
    } catch (err: any) {
      setDetailError(err?.message || 'Failed to save changes.');
    } finally {
      setSavingDetail(false);
    }
  };

  const postDetailFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTask || detailTask.id <= 0 || !newFollowup.trim()) return;
    setPostingFollowup(true);
    try {
      await workcenterService.addComment(detailTask.id, { content: newFollowup.trim() });
      setNewFollowup('');
      const list = await workcenterService.getComments(detailTask.id);
      setDetailComments(Array.isArray(list) ? list : []);
      onRefresh();
    } catch (err: any) {
      setDetailError(err?.message || 'Failed to post update.');
    } finally {
      setPostingFollowup(false);
    }
  };

  const toggleDetailFollowup = async (c: TaskComment) => {
    if (!detailTask || detailTask.id <= 0) return;
    try {
      await workcenterService.updateComment(detailTask.id, c.id, { is_followup_completed: !c.is_followup_completed });
      const list = await workcenterService.getComments(detailTask.id);
      setDetailComments(Array.isArray(list) ? list : []);
    } catch { /* ignore */ }
  };

  const openPushBar = (task: WCTask) => {
    setActionError(null);
    setSchedulingTask(null);
    setSchedulingObjective(null);
    setPushingTask(task);
    setPushDate(tomorrow);
  };

  const confirmPushTask = async (mode: 'date' | 'flexible' | 'unscheduled', explicitDate?: string) => {
    if (!pushingTask) return;
    const targetTask = pushingTask;
    const targetDay = mode === 'date' ? (explicitDate || pushDate || tomorrow) : mode === 'flexible' ? (effectiveScheduleOf(targetTask, scheduledLocally).scheduledDateOnly || now) : null;
    setPushBusy(true);
    setActionError(null);
    try {
      const realIssueId = (targetTask as any).issue_id ?? (targetTask.id < 0 ? Math.abs(targetTask.id) : null);
      const eff = effectiveScheduleOf(targetTask, scheduledLocally);
      const clearTimes = mode !== 'date';
      if (realIssueId && targetTask.id < 0) {
        await issuesService.updateIssue(realIssueId, {
          scheduled_date: targetDay ?? '',
          ...(clearTimes ? { scheduled_start_time: '', scheduled_end_time: '' } : {}),
          pushed_to_next_day: mode === 'date',
        } as any);
      } else {
        await tasksService.updateTask(String(targetTask.id), {
          scheduledDate: (targetDay ?? '') as any,
          ...(clearTimes ? { scheduledStartTime: '' as any, scheduledEndTime: '' as any } : {}),
          pushed_to_next_day: mode === 'date',
        });
      }

      const patch: Partial<WCTask> = {
        scheduled_date: targetDay,
        ...(clearTimes ? { scheduled_start_time: null, scheduled_end_time: null } : {}),
        ...(mode === 'date' ? { pushed_to_next_day: true, pushed_from_date: eff.scheduledDateOnly || eff.date || null, pushed_to_date: targetDay } : {}),
      };
      setPatchedTasksLocally(prev => ({ ...prev, [Number(targetTask.id)]: { ...(prev[Number(targetTask.id)] || {}), ...patch } }));
      if (clearTimes) {
        setScheduledLocally(prev => {
          const next = { ...prev };
          delete next[Number(targetTask.id)];
          return next;
        });
      } else if (targetDay) {
        setScheduledLocally(prev => ({
          ...prev,
          [Number(targetTask.id)]: { date: targetDay, start: eff.start || '', end: eff.end || '' },
        }));
      }
      if (detailTask && Number(detailTask.id) === Number(targetTask.id)) {
        setDetailTask(prev => (prev ? { ...prev, ...patch } : null));
      }
      onTaskPatched?.(Number(targetTask.id), patch);
      setPushingTask(null);
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('task:created'));
        window.dispatchEvent(new CustomEvent('cos:changed'));
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to push task.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleConfirmCompletion = async (extVal: string, completionDate: string) => {
    const task = completingTask;
    if (!task) return;
    setActionError(null);
    const ext = parseFloat(extVal);
    try {
      const realIssueId = (task as any).issue_id ?? (task.id < 0 ? Math.abs(task.id) : null);
      if (task.id > 0) {
        await workcenterService.updateTask(task.id, {
          status: 'completed',
          extended_time: isNaN(ext) ? undefined : ext,
          actual_completion_date: completionDate,
        });
      }

      let issueId: number | null = realIssueId;
      const src = (task as any).source;
      if (!issueId && typeof src === 'string' && src.startsWith('issue:')) {
        issueId = parseInt(src.split(':')[1], 10);
      }
      if (!issueId && ((task as any).is_issue || task.title?.startsWith('[Issue]'))) {
        const cleanTitle = task.title.replace(/^\[Issue\]\s*/i, '').trim().toLowerCase();
        const allIssues = (await issuesService.getIssues().catch(() => ({ issues: [] }))).issues || [];
        const matched = allIssues.find((i: any) => i.title.trim().toLowerCase() === cleanTitle);
        if (matched) issueId = parseInt(matched.id, 10);
      }
      if (issueId && !isNaN(issueId)) {
        await issuesService.updateStatus(issueId, 'resolved').catch(() => {});
      }

      setCompletedLocally(prev => new Set(prev).add(Number(task.id)));
      setCreatedTasksLocally(prev => prev.filter(x => Number(x.id) !== Number(task.id)));
      onTaskPatched?.(Number(task.id), {
        status: 'completed',
        actual_completion_date: completionDate,
        ...(isNaN(ext) ? {} : { extended_time: ext }),
      });
      if (schedulingTask && Number(schedulingTask.id) === Number(task.id)) {
        setSchedulingTask(null);
      }
      setCompletingTask(null);
      setExtendedTime('');
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('issue:updated'));
        window.dispatchEvent(new CustomEvent('task:created'));
        window.dispatchEvent(new CustomEvent('cos:changed'));
      }
    } catch (err: any) {
      setCompletingTask(null);
      setExtendedTime('');
      setActionError(err?.message || 'Could not mark task completed. Please try again.');
    }
  };

  const handleCompletePriorityObjective = async (pi: PriorityItem) => {
    setActionError(null);
    setBusyTaskId(-pi.objective_id);
    try {
      await departmentTargetsService.updateObjective(pi.objective_id, { status: 'done' });
      setCompletedObjIdsLocally(prev => new Set(prev).add(pi.objective_id));
      if (schedulingObjective && schedulingObjective.objective_id === pi.objective_id) {
        setSchedulingObjective(null);
      }
      onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('objective:updated'));
        window.dispatchEvent(new CustomEvent('cos:changed'));
      }
    } catch (err: any) {
      setActionError(err?.message || 'Could not mark priority objective complete. Please try again.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const totalUnscheduledPriorities = unplannedPriorityTasks.length + unlinkedPriorityObjectives.length;
  const totalPriorityItems = priorityTasks.length + unlinkedPriorityObjectives.length;

  const handleDoneClick = () => {
    if (totalUnscheduledPriorities > 0 && !confirmCloseWarning) {
      setConfirmCloseWarning(true);
      return;
    }
    setConfirmCloseWarning(false);
    setSchedulingTask(null);
    setSchedulingObjective(null);
    setDoneBanner(true);
    setActiveTab('all');
    onRefresh();
    onDonePlanning?.();
  };

  const activePickerId = schedulingTask ? schedulingTask.id : schedulingObjective ? -schedulingObjective.objective_id : undefined;
  const localOverlap = (schedulingTask || schedulingObjective)
    ? checkOverlap(slotStart, slotEnd, schedulingTask?.id, slotDate)
    : { conflict: false, title: '', kind: 'task' as const };
  const dbConflictFirst = slotDbAvailability?.is_busy ? slotDbAvailability.conflicts?.[0] : null;
  const currentOverlap = localOverlap.conflict
    ? localOverlap
    : (schedulingTask || schedulingObjective) && slotDbAvailability?.is_busy
      ? {
          conflict: true,
          title: dbConflictFirst?.title || slotDbAvailability.reasons?.[0] || 'Busy slot',
          kind: (dbConflictFirst?.type === 'meeting' || dbConflictFirst?.type === 'google_event' ? 'meeting' : 'task') as 'task' | 'meeting',
        }
      : localOverlap;

  const plannedTodayCount = myPlanningPool.filter(t => {
    const eff = effectiveScheduleOf(t, scheduledLocally);
    return eff.date === now || Boolean(scheduledLocally[Number(t.id)]?.date === now);
  }).length;

  const formatDateBadge = (iso: string) => {
    if (!iso) return 'Unscheduled';
    if (iso === now) return 'Today';
    if (iso === tomorrow) return 'Tomorrow';
    return iso;
  };

  const renderTaskRow = (t: WCTask, meta: ReturnType<typeof getTaskPriorityMeta>, showChronologicalTimeProminent = false) => {
    const eff = effectiveScheduleOf(t, scheduledLocally);
    const isScheduled = Boolean(eff.start);
    const isPlannedToday = eff.date === now;
    const timeRange = formatTimeRange(eff.start, eff.end);
    const isReminded = remindedIds.has(t.id);
    const link = taskLinksMap[String(t.id)];
    const deptLabel = link?.department?.short_code || link?.department?.name || null;
    const objLabel = link?.title || meta.objectiveTitle || null;
    const objCode = link?.full_code || (t as any).full_code || null;
    const projLabel = t.project_name || link?.project_name || null;
    const pushedFrom = (t as any).pushed_from_date ? String((t as any).pushed_from_date).slice(0, 10) : null;
    const dlDate = t.deadline ? String(t.deadline).slice(0, 10) : null;
    const isYesterdaysUnfinished = Boolean(
      (!isScheduled && t.pushed_to_next_day) ||
      (pushedFrom && pushedFrom < now) ||
      (!isScheduled && dlDate && dlDate < now)
    );

    return (
      <div
        key={t.id}
        onClick={() => openTaskDetail(t)}
        role="button"
        tabIndex={0}
        onKeyDown={e => { if (e.key === 'Enter') openTaskDetail(t); }}
        title="Click to view full details, department, objective & edit"
        className={cn(
          'flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer group',
          isScheduled
            ? 'bg-accent-blue/5 border-accent-blue/30 hover:border-accent-blue/60'
            : isYesterdaysUnfinished
              ? 'bg-amber-500/[0.06] border-amber-500/35 hover:border-amber-500/60'
              : isReminded
                ? 'bg-background-primary/40 border-border-subtle opacity-75'
                : 'bg-background-primary border-border-subtle hover:border-accent-blue/40'
        )}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {showChronologicalTimeProminent && (
            <div className="shrink-0 w-28 sm:w-32 pt-0.5">
              <div className={cn(
                'text-[11px] font-bold px-2 py-0.5 rounded-md border text-center font-mono',
                timeRange
                  ? 'bg-accent-blue/15 text-accent-blue border-accent-blue/30'
                  : 'bg-background-secondary text-text-secondary border-border-subtle'
              )}>
                {timeRange || 'Flexible / Unscheduled'}
              </div>
              <div className={cn(
                'text-[10px] text-center mt-0.5 font-semibold',
                eff.date && eff.date < now ? 'text-accent-red' : isPlannedToday ? 'text-accent-blue' : 'text-text-secondary'
              )}>
                {formatDateBadge(eff.date)}
              </div>
            </div>
          )}

          {meta.isPrioritySection && (
            <span className={cn('mt-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 font-mono', meta.cls)}>
              {meta.label}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {objCode && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  {formatDeptTaskCode(objCode)}
                </span>
              )}
              {(isYesterdaysUnfinished || isPushedUnplanned(t, scheduledLocally)) && (
                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  {pushedFrom
                    ? `${formatPushedRange(pushedFrom, (t as any).pushed_to_date || eff.scheduledDateOnly || now)}${isPushedUnplanned(t, scheduledLocally) ? ' — not planned yet' : ''}`
                    : "Yesterday's Task (Unscheduled)"}
                </span>
              )}
              <span className="text-[12.5px] font-semibold text-text-primary whitespace-normal break-words leading-snug group-hover:text-accent-blue transition-colors">
                {stripTaskCodePrefix(t.title, objCode)}
              </span>
            </div>
            <div className="text-[10.5px] text-text-secondary flex flex-wrap items-center gap-2 mt-1">
              {deptLabel && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300 font-semibold">
                  <Building2 size={9} /> {deptLabel}
                </span>
              )}
              {objLabel && (
                <span className="inline-flex items-center gap-1 text-accent-blue font-medium whitespace-normal break-words">
                  <Target size={9} /> {objLabel}
                </span>
              )}
              {projLabel && (
                <span className="inline-flex items-center gap-1 text-text-secondary font-medium">
                  <FolderKanban size={9} /> #{projLabel}
                </span>
              )}
              {!showChronologicalTimeProminent && (eff.scheduledDateOnly || t.deadline) && (
                <span className="inline-flex items-center gap-0.5">
                  <Calendar size={10} /> {formatDateBadge(eff.scheduledDateOnly || String(t.deadline).slice(0, 10))}
                </span>
              )}
              {!showChronologicalTimeProminent && timeRange && (
                <span className={cn('font-semibold inline-flex items-center gap-0.5', isPlannedToday ? 'text-accent-blue' : 'text-text-secondary')}>
                  <Clock size={10} /> {timeRange}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => openTimePicker(t)}
            className={cn(
              'px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1',
              isScheduled && timeRange
                ? 'bg-accent-blue/15 text-accent-blue border border-accent-blue/30'
                : 'bg-accent-blue hover:bg-accent-blue-hover text-white'
            )}
          >
            <Sun size={11} /> {isScheduled && timeRange ? 'Change Slot' : 'Schedule Time'}
          </button>
          <button
            type="button"
            onClick={() => openPushBar(t)}
            className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 transition-colors"
            title="Push this task to another day or Flexible"
          >
            <ArrowRight size={11} /> Push
          </button>
          <button
            type="button"
            onClick={() => openTaskDetail(t, true)}
            className="px-2 py-1 rounded-lg bg-background-secondary border border-border-subtle hover:border-accent-blue text-text-secondary hover:text-text-primary text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
            title="Edit or reassign this task"
          >
            <Pencil size={10} /> Edit
          </button>
          <button
            type="button"
            onClick={() => {
              setExtendedTime('');
              setCompletingTask(t);
            }}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 transition-colors"
            title="Mark this task complete"
          >
            <Check size={11} />
            <span>Complete</span>
          </button>
          {activeTab === 'plan' && (
            <button
              type="button"
              onClick={() => handleRemindLater(t)}
              className={cn(
                'px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer inline-flex items-center gap-1',
                isReminded
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400'
                  : 'bg-background-secondary border-border-subtle text-text-secondary hover:text-text-primary'
              )}
            >
              <Bell size={11} /> {isReminded ? 'Snoozed' : 'Snooze'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs normal-case" onClick={onClose}>
      <div
        ref={dialogRef}
        style={{
          transform: `translate(${dragPos.x}px, ${dragPos.y}px)`,
          width: isExpanded ? '95vw' : boxSize.w ? `${boxSize.w}px` : undefined,
          height: isExpanded ? '92vh' : boxSize.h ? `${boxSize.h}px` : undefined,
          maxWidth: isExpanded || boxSize.w ? '96vw' : undefined,
          maxHeight: isExpanded || boxSize.h ? '94vh' : undefined,
        }}
        className={cn(
          'relative bg-background-secondary border border-border-subtle rounded-2xl shadow-2xl flex flex-col overflow-hidden',
          !boxSize.w && !isExpanded && 'w-full max-w-4xl',
          !boxSize.h && !isExpanded && 'max-h-[88vh]'
        )}
        onClick={e => e.stopPropagation()}
      >
        {/* Fixed Draggable Header */}
        <div
          onMouseDown={startDrag}
          title="Drag header to move dialog"
          className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-border-subtle bg-background-primary/50 cursor-move select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-accent-blue/15 text-accent-blue flex items-center justify-center shrink-0">
              <Sun size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-text-primary flex items-center gap-2">
                <span>Plan My Day</span>
                <GripHorizontal size={13} className="text-text-secondary/70" />
              </h2>
              <p className="text-[11px] text-text-secondary">
                {totalPriorityItems > 0 ? `${totalPriorityItems} priority · ` : ''}
                {myPlanningPool.length} assigned · {scheduledChronological.length} scheduled · {plannedTodayCount} today · {todayMeetings.length} meeting{todayMeetings.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsExpanded(e => !e);
                setBoxSize({ w: null, h: null });
                setDragPos({ x: 0, y: 0 });
              }}
              title={isExpanded ? 'Restore dialog size' : 'Expand dialog to view full tasks'}
              className="p-1.5 rounded-lg hover:bg-background-primary text-text-secondary hover:text-text-primary cursor-pointer"
            >
              {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Plan My Day"
              className="p-1.5 rounded-lg hover:bg-background-primary text-text-secondary hover:text-text-primary cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* View Switcher Bar */}
        <div className="shrink-0 px-5 py-2 border-b border-border-subtle bg-background-primary/30 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-background-primary p-1 rounded-xl border border-border-subtle">
            <button
              type="button"
              onClick={() => { setActiveTab('plan'); setDoneBanner(false); }}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                activeTab === 'plan' ? 'bg-accent-blue text-white shadow-2xs' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <Sun size={12} />
              <span>Plan Tasks ({myPlanningPool.length + unlinkedPriorityObjectives.length})</span>
            </button>
            <button
              type="button"
              onClick={() => { setActiveTab('scheduled'); setDoneBanner(false); }}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                activeTab === 'scheduled' ? 'bg-accent-blue text-white shadow-2xs' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <CalendarClock size={12} />
              <span>Scheduled Tasks ({scheduledChronological.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                activeTab === 'all' ? 'bg-accent-blue text-white shadow-2xs' : 'text-text-secondary hover:text-text-primary'
              )}
            >
              <ListTodo size={12} />
              <span>All Assigned Chronological ({allAssignedChronological.length})</span>
            </button>
          </div>
        </div>

        {/* Confirmation Banner shown right after clicking Done */}
        {doneBanner && activeTab === 'all' && (
          <div className="shrink-0 mx-5 mt-3 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
            <span>
              <b>Day plan saved.</b> Showing all tasks assigned to you in chronological order with time ranges.
            </span>
            <button type="button" onClick={() => setDoneBanner(false)} className="cursor-pointer"><X size={13} /></button>
          </div>
        )}

        {/* Prominent CEO Priority Scheduling Message whenever the user has unscheduled priorities */}
        {totalUnscheduledPriorities > 0 ? (
          <div className={cn(
            'shrink-0 mx-5 mt-3 p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs',
            confirmCloseWarning
              ? 'bg-accent-red/10 border-accent-red/40 text-accent-red'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
          )}>
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <div>
                <b>
                  {confirmCloseWarning
                    ? 'Priority Still Needs Scheduling!'
                    : 'This is a Priority — You Can Schedule This Priority:'}
                </b>{' '}
                <span>
                  You have {totalUnscheduledPriorities} CEO-assigned priority {totalUnscheduledPriorities === 1 ? 'item' : 'items'} (
                  {[
                    ...unplannedPriorityTasks.map(p => p.meta.label),
                    ...unlinkedPriorityObjectives.map(o => o.priority),
                  ].slice(0, 3).join(', ')}
                  ) waiting to be scheduled for a time slot.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {unplannedPriorityTasks.length > 0 ? (
                <button
                  type="button"
                  onClick={() => openTimePicker(unplannedPriorityTasks[0].task, true)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer"
                >
                  Schedule {unplannedPriorityTasks[0].meta.label}
                </button>
              ) : unlinkedPriorityObjectives.length > 0 ? (
                <button
                  type="button"
                  onClick={() => openObjectiveTimePicker(unlinkedPriorityObjectives[0])}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer"
                >
                  Schedule {unlinkedPriorityObjectives[0].priority}
                </button>
              ) : null}
              {confirmCloseWarning && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmCloseWarning(false);
                    setDoneBanner(true);
                    setActiveTab('all');
                    onRefresh();
                    onDonePlanning?.();
                  }}
                  className="px-2.5 py-1 rounded-lg border border-border-subtle bg-background-primary text-text-primary font-semibold cursor-pointer"
                >
                  Continue to View All
                </button>
              )}
            </div>
          </div>
        ) : totalPriorityItems > 0 ? (
          <div className="shrink-0 mx-5 mt-3 p-2.5 rounded-xl bg-accent-blue/10 border border-accent-blue/30 text-xs text-accent-blue flex items-center gap-2">
            <Flag size={13} className="shrink-0" />
            <span>
              <b>Priority Active ({totalPriorityItems}):</b> Your CEO-assigned priority items are scheduled with time slots.
            </span>
          </div>
        ) : null}

        {/* Error Feedback Banner */}
        {actionError && (
          <div className="shrink-0 mx-5 mt-3 p-2.5 rounded-xl bg-accent-red/10 border border-accent-red/30 text-xs text-accent-red flex items-center justify-between gap-2">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} className="cursor-pointer"><X size={13} /></button>
          </div>
        )}

        {/* P1 Guardrail Warning Banner */}
        {p1Warning && pendingDoTodayTask && (
          <div className="shrink-0 mx-5 mt-3 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span><b>Priority Reminder:</b> {p1Warning}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const p1 = unplannedPriorityTasks.find(p => p.meta.rank === 1);
                  if (p1) openTimePicker(p1.task, true);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-semibold cursor-pointer"
              >
                Plan P1 First
              </button>
              <button
                type="button"
                onClick={() => openTimePicker(pendingDoTodayTask, true)}
                className="px-2.5 py-1 rounded-lg border border-border-subtle bg-background-primary text-text-primary font-semibold cursor-pointer"
              >
                Continue Anyway
              </button>
            </div>
          </div>
        )}

        {/* Inline Planned Date & Time-Slot Picker with Overlap Detection */}
        {(schedulingTask || schedulingObjective) && (
          <div className="shrink-0 mx-5 mt-3 p-3.5 rounded-xl bg-background-primary border border-accent-blue/40 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-text-primary whitespace-normal break-words">
                Schedule Day &amp; Time:{' '}
                <span className="text-accent-blue">
                  {schedulingTask ? schedulingTask.title : `${schedulingObjective?.full_code || ''} ${schedulingObjective?.title || ''}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { setSchedulingTask(null); setSchedulingObjective(null); }}
                className="text-text-secondary hover:text-text-primary cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            </div>

            {/* Planned Day Selector */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-text-secondary font-semibold mr-1">Planned Day:</span>
              <button
                type="button"
                onClick={() => setSlotDate(now)}
                className={cn(
                  'px-2 py-0.5 rounded-md font-semibold border cursor-pointer',
                  slotDate === now ? 'bg-accent-blue text-white border-accent-blue' : 'bg-background-secondary border-border-subtle text-text-primary'
                )}
              >
                Today ({now})
              </button>
              <button
                type="button"
                onClick={() => setSlotDate(tomorrow)}
                className={cn(
                  'px-2 py-0.5 rounded-md font-semibold border cursor-pointer',
                  slotDate === tomorrow ? 'bg-accent-blue text-white border-accent-blue' : 'bg-background-secondary border-border-subtle text-text-primary'
                )}
              >
                Tomorrow ({tomorrow})
              </button>
              <input
                type="date"
                value={slotDate}
                onChange={e => setSlotDate(e.target.value || now)}
                className="rounded-md border border-border-subtle bg-background-secondary px-2 py-0.5 text-[11px] text-text-primary"
              />
            </div>

            {targetScheduleUserId && String(targetScheduleUserId) !== String(currentUserId) && (
              <div className="p-2 rounded-lg bg-background-secondary border border-border-subtle text-[11px] space-y-1">
                <div className="font-bold text-text-primary">
                  {targetScheduleUserName}&apos;s planned schedule on {slotDate || now}:
                </div>
                {assigneeDayEvents.length === 0 ? (
                  <div className="text-emerald-600 dark:text-emerald-400 font-medium">Completely free all day (09:00 – 18:00)</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {assigneeDayEvents.map((ev, i) => {
                      const st = ev.start_time || (ev.start && ev.start.includes('T') ? ev.start.slice(11, 16) : '');
                      const et = ev.end_time || (ev.end && ev.end.includes('T') ? ev.end.slice(11, 16) : '');
                      return (
                        <span key={i} className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-medium">
                          {st ? `${st}${et ? `–${et}` : ''}` : 'All day'} · {ev.title}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {SLOTS.map(s => {
                const ov = checkOverlap(s.start, s.end, schedulingTask?.id, slotDate);
                const selected = slotStart === s.start && slotEnd === s.end;
                return (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => { setSlotStart(s.start); setSlotEnd(s.end); }}
                    className={cn(
                      'px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors',
                      selected
                        ? 'bg-accent-blue text-white border-accent-blue'
                        : ov.conflict
                          ? 'bg-accent-red/5 border-accent-red/30 text-accent-red'
                          : 'bg-background-secondary border-border-subtle text-text-primary hover:border-accent-blue'
                    )}
                    title={ov.conflict ? `Overlaps with ${ov.title}` : 'Free slot'}
                  >
                    {s.label} {ov.conflict ? '⚠️' : ''}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-text-secondary font-semibold">Custom time:</span>
              <input
                type="time"
                value={slotStart}
                onChange={e => setSlotStart(e.target.value)}
                className="rounded-lg border border-border-subtle bg-background-secondary px-2 py-1 text-xs text-text-primary"
              />
              <span>to</span>
              <input
                type="time"
                value={slotEnd}
                onChange={e => setSlotEnd(e.target.value)}
                className="rounded-lg border border-border-subtle bg-background-secondary px-2 py-1 text-xs text-text-primary"
              />
            </div>

            {currentOverlap.conflict && (
              <div className="p-2 rounded-lg bg-accent-red/10 border border-accent-red/25 text-[11.5px] text-accent-red space-y-1">
                <div>
                  <b>Overlap detected:</b> Conflicts with {currentOverlap.kind === 'meeting' ? 'meeting' : 'task'} &ldquo;{currentOverlap.title}&rdquo;.
                </div>
                {freeSlots.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-text-primary">
                    <span className="font-semibold">Recommended free slots:</span>
                    {freeSlots.slice(0, 3).map(fs => (
                      <button
                        key={fs.label}
                        type="button"
                        onClick={() => { setSlotStart(fs.start); setSlotEnd(fs.end); }}
                        className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                      >
                        {fs.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              {currentOverlap.conflict && (
                <button
                  type="button"
                  disabled={busyTaskId !== null && busyTaskId === activePickerId}
                  onClick={confirmSchedule}
                  className="px-3.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-semibold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Schedule at This Time Anyway</span>
                </button>
              )}
              <button
                type="button"
                disabled={(busyTaskId !== null && busyTaskId === activePickerId) || currentOverlap.conflict}
                onClick={confirmSchedule}
                className="px-3.5 py-1.5 rounded-lg bg-accent-blue hover:bg-accent-blue-hover text-white text-xs font-semibold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1"
              >
                {busyTaskId !== null && busyTaskId === activePickerId && <Loader2 size={12} className="animate-spin" />}
                <span>{busyTaskId !== null && busyTaskId === activePickerId ? 'Saving…' : 'Confirm Day & Time Slot'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Push Bar (Push to Tomorrow, Specific Date, Flexible, or Not Scheduled) */}
        {pushingTask && (
          <div className="shrink-0 mx-5 mt-3 p-3.5 rounded-xl bg-background-primary border border-amber-500/40 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-bold text-text-primary whitespace-normal break-words">
                Push Task:{' '}
                <span className="text-amber-600 dark:text-amber-400">{pushingTask.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setPushingTask(null)}
                className="text-text-secondary hover:text-text-primary cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => confirmPushTask('date', tomorrow)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
              >
                <ArrowRight size={11} /> Push to Tomorrow ({tomorrow})
              </button>
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="date"
                  value={pushDate}
                  onChange={e => setPushDate(e.target.value)}
                  className="rounded-lg border border-border-subtle bg-background-secondary px-2 py-1 text-[11px] text-text-primary"
                />
                <button
                  type="button"
                  disabled={pushBusy || !pushDate}
                  onClick={() => confirmPushTask('date', pushDate)}
                  className="px-2.5 py-1 rounded-lg bg-accent-blue hover:bg-accent-blue-hover text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  Push to Selected Day
                </button>
              </div>
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => confirmPushTask('flexible')}
                className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                title="Keep the day but clear fixed hours so it sits in Flexible"
              >
                <Clock size={11} /> Move to Flexible (Clear Time)
              </button>
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => confirmPushTask('unscheduled')}
                className="px-2.5 py-1 rounded-lg border border-border-subtle bg-background-secondary hover:bg-surface-hover text-text-secondary hover:text-text-primary font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                title="Remove scheduled date and time slot"
              >
                <CalendarOff size={11} /> Move to Not Scheduled
              </button>
            </div>
          </div>
        )}

        {/* Main Scrollable Content (or Full Task Detail + Edit Panel) */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3 space-y-3">
          {detailTask ? (
            (() => {
              const dtLink = taskLinksMap[String(detailTask.id)];
              const dtEff = effectiveScheduleOf(detailTask, scheduledLocally);
              const dtMeta = getTaskPriorityMeta(detailTask, priorityRanks, priorityTasksById);
              const oldDl = detailTask.deadline ? String(detailTask.deadline).slice(0, 10) : '';
              const dlMoved = Boolean(oldDl && editDeadline && oldDl !== editDeadline);
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border-subtle">
                    <button
                      type="button"
                      onClick={() => { setDetailTask(null); setDetailEditing(false); setDetailError(null); }}
                      className="px-2.5 py-1 rounded-lg border border-border-subtle bg-background-primary hover:border-accent-blue text-xs font-semibold text-text-primary inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowLeft size={13} /> Back to Plan My Day
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPushBar(detailTask)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowRight size={12} /> Push
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailEditing(v => !v)}
                        className={cn(
                          'px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer',
                          detailEditing
                            ? 'bg-background-primary border border-border-subtle text-text-secondary'
                            : 'bg-accent-blue text-white hover:bg-accent-blue-hover'
                        )}
                      >
                        <Pencil size={12} /> {detailEditing ? 'Cancel Edit' : 'Edit / Assign Task'}
                      </button>
                    </div>
                  </div>

                  {detailError && (
                    <div className="p-2.5 rounded-xl bg-accent-red/10 border border-accent-red/30 text-xs text-accent-red">
                      {detailError}
                    </div>
                  )}

                  {detailEditing ? (
                    <form onSubmit={saveTaskDetailEdit} className="space-y-3 p-4 rounded-xl bg-background-primary border border-border-subtle">
                      <div>
                        <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Task Name</label>
                        <input
                          type="text"
                          required
                          value={editTitle}
                          onChange={e => setEditTitle(e.target.value)}
                          className="w-full rounded-lg border border-border-subtle bg-background-secondary px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-blue"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Description</label>
                        <textarea
                          rows={3}
                          value={editDesc}
                          onChange={e => setEditDesc(e.target.value)}
                          placeholder="Add or edit task details..."
                          className="w-full rounded-lg border border-border-subtle bg-background-secondary px-3 py-2 text-xs text-text-primary outline-none focus:border-accent-blue"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Assigned Person</label>
                          <select
                            value={editAssigneeId}
                            onChange={e => setEditAssigneeId(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-2 text-xs text-text-primary"
                          >
                            <option value="">Unassigned</option>
                            {teammatesList.map(u => (
                              <option key={u.id} value={String(u.id)}>{u.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Status</label>
                          <select
                            value={editStatus}
                            onChange={e => setEditStatus(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-2 text-xs text-text-primary"
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="review">Review</option>
                            <option value="blocked">On Hold / Blocked</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Project</label>
                          <select
                            value={editProjectId}
                            onChange={e => setEditProjectId(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-2 text-xs text-text-primary"
                          >
                            <option value="">General (No Project)</option>
                            {projectsList.map(p => (
                              <option key={p.id} value={String(p.id)}>{p.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Priority</label>
                          <select
                            value={editPriority}
                            onChange={e => setEditPriority(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-2 text-xs text-text-primary"
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                            <option value="critical">Critical</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">CEO Priority</label>
                          <select
                            value={editCeoPriority}
                            onChange={e => setEditCeoPriority(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-2 text-xs text-text-primary"
                          >
                            <option value="">None</option>
                            <option value="P1">P1</option>
                            <option value="P2">P2</option>
                            <option value="P3">P3</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Deadline</label>
                          <input
                            type="date"
                            value={editDeadline}
                            onChange={e => setEditDeadline(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-1.5 text-xs text-text-primary"
                          />
                        </div>
                      </div>

                      {dlMoved && (
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-amber-600 mb-1">
                            Reason for Moving Deadline ({oldDl} → {editDeadline})
                          </label>
                          <input
                            type="text"
                            required
                            value={editDeadlineReason}
                            onChange={e => setEditDeadlineReason(e.target.value)}
                            placeholder="Why is the deadline moving?"
                            className="w-full rounded-lg border border-amber-500/40 bg-background-secondary px-3 py-1.5 text-xs text-text-primary outline-none"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Scheduled Date</label>
                          <input
                            type="date"
                            value={editScheduledDate}
                            onChange={e => setEditScheduledDate(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-1.5 text-xs text-text-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">Start Time</label>
                          <input
                            type="time"
                            value={editStartTime}
                            onChange={e => setEditStartTime(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-1.5 text-xs text-text-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mb-1">End Time</label>
                          <input
                            type="time"
                            value={editEndTime}
                            onChange={e => setEditEndTime(e.target.value)}
                            className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-1.5 text-xs text-text-primary"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle">
                        <button
                          type="button"
                          onClick={() => { setEditStartTime(''); setEditEndTime(''); }}
                          className="px-2.5 py-1.5 rounded-lg border border-border-subtle text-[11px] font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
                        >
                          Clear Timing (Flexible)
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailEditing(false)}
                            className="px-3 py-1.5 rounded-lg border border-border-subtle text-xs font-semibold text-text-secondary cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingDetail}
                            className="px-4 py-1.5 rounded-lg bg-accent-blue hover:bg-accent-blue-hover text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {savingDetail ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                            <span>{savingDetail ? 'Saving…' : 'Save Changes'}</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-background-primary border border-border-subtle space-y-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {dtMeta.isPrioritySection && (
                            <span className={cn('text-[10px] font-extrabold px-1.5 py-0.5 rounded border font-mono', dtMeta.cls)}>
                              {dtMeta.label}
                            </span>
                          )}
                          {dtLink?.full_code && (
                            <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                              {formatDeptTaskCode(dtLink.full_code)}
                            </span>
                          )}
                          <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded bg-accent-blue/10 text-accent-blue">
                            {String(detailTask.status || 'todo').replace('_', ' ')}
                          </span>
                          <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded bg-background-secondary border border-border-subtle text-text-secondary">
                            {detailTask.priority || 'medium'}
                          </span>
                        </div>

                        <h3 className="text-sm font-extrabold text-text-primary leading-snug break-words">
                          {detailTask.title}
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded-lg bg-background-secondary border border-border-subtle">
                            <div className="text-[10px] font-bold uppercase text-text-secondary">Department</div>
                            <div className="font-semibold text-text-primary mt-0.5 flex items-center gap-1.5">
                              <Building2 size={12} className="text-purple-500 shrink-0" />
                              <span>{dtLink?.department?.name || 'General (Not linked to a department)'}</span>
                            </div>
                          </div>
                          <div className="p-2.5 rounded-lg bg-background-secondary border border-border-subtle">
                            <div className="text-[10px] font-bold uppercase text-text-secondary">Objective</div>
                            <div className="font-semibold text-text-primary mt-0.5 flex items-center gap-1.5">
                              <Target size={12} className="text-accent-blue shrink-0" />
                              <span>{dtLink ? `${dtLink.objective_full_code || ''} ${dtLink.title}`.trim() : (dtMeta.objectiveTitle || 'Not linked to an objective')}</span>
                            </div>
                          </div>
                          <div className="p-2.5 rounded-lg bg-background-secondary border border-border-subtle">
                            <div className="text-[10px] font-bold uppercase text-text-secondary">Assigned To / By</div>
                            <div className="font-semibold text-text-primary mt-0.5 flex items-center gap-1.5">
                              <User size={12} className="text-accent-blue shrink-0" />
                              <span>
                                {detailTask.assigned_to_name || 'Unassigned'}
                                {detailTask.assigned_by_name ? ` (by ${detailTask.assigned_by_name})` : ''}
                              </span>
                            </div>
                          </div>
                          <div className="p-2.5 rounded-lg bg-background-secondary border border-border-subtle">
                            <div className="text-[10px] font-bold uppercase text-text-secondary">Project &amp; Timing</div>
                            <div className="font-semibold text-text-primary mt-0.5">
                              {detailTask.project_name || dtLink?.project_name || 'General'} ·{' '}
                              {dtEff.start ? `${formatDateBadge(dtEff.date)} ${dtEff.start}–${dtEff.end || ''}` : `${formatDateBadge(dtEff.date)} (Flexible)`}
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="text-[10px] font-bold uppercase text-text-secondary mb-1">Description</div>
                          <div className="text-xs text-text-primary whitespace-pre-line bg-background-secondary/70 p-2.5 rounded-lg border border-border-subtle">
                            {detailTask.description || 'No description provided.'}
                          </div>
                        </div>
                      </div>

                      {detailTask.id > 0 && (
                        <div className="p-4 rounded-xl bg-background-primary border border-border-subtle space-y-2.5">
                          <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                            <MessageSquare size={13} className="text-accent-blue" />
                            <span>Updates &amp; Follow-ups ({detailComments.length})</span>
                          </div>
                          {loadingDetailComments ? (
                            <div className="text-xs text-text-secondary flex items-center gap-1.5 py-2">
                              <Loader2 size={12} className="animate-spin" /> Loading updates…
                            </div>
                          ) : detailComments.length === 0 ? (
                            <div className="text-xs text-text-secondary italic">No updates recorded yet.</div>
                          ) : (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                              {detailComments.map(c => (
                                <div key={c.id} className="p-2.5 rounded-lg bg-background-secondary border border-border-subtle text-xs space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10.5px] text-text-secondary">
                                      <b className="text-text-primary">{c.user_name}</b>
                                      {c.created_at ? ` · ${c.created_at.slice(0, 16).replace('T', ' ')}` : ''}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => toggleDetailFollowup(c)}
                                      className={cn(
                                        'px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer inline-flex items-center gap-1',
                                        c.is_followup_completed
                                          ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                                          : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                                      )}
                                    >
                                      {c.is_followup_completed ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                                      {c.is_followup_completed ? 'Done' : 'Pending'}
                                    </button>
                                  </div>
                                  <div className="text-text-primary whitespace-pre-line">{c.content}</div>
                                </div>
                              ))}
                            </div>
                          )}
                          <form onSubmit={postDetailFollowup} className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={newFollowup}
                              onChange={e => setNewFollowup(e.target.value)}
                              placeholder="Add a follow-up update on this task..."
                              className="flex-1 rounded-lg border border-border-subtle bg-background-secondary px-3 py-1.5 text-xs text-text-primary outline-none focus:border-accent-blue"
                            />
                            <button
                              type="submit"
                              disabled={postingFollowup || !newFollowup.trim()}
                              className="px-3 py-1.5 rounded-lg bg-accent-blue text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                            >
                              {postingFollowup ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} Post
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <>
          {activeTab === 'plan' && (
            <>
              {myPlanningPool.length === 0 && unlinkedPriorityObjectives.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Sparkles size={28} className="mx-auto text-emerald-500" />
                  <div className="text-sm font-bold text-text-primary">All caught up!</div>
                  <p className="text-xs text-text-secondary">You have no pending tasks to plan right now.</p>
                </div>
              ) : (
                <>
                  {(priorityTasks.length > 0 || unlinkedPriorityObjectives.length > 0) && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-accent-red px-1">
                        <Flag size={11} />
                        <span>Priority Tasks (P1, P2, P3) — {priorityTasks.length + unlinkedPriorityObjectives.length}</span>
                      </div>
                      <div className="space-y-1.5">
                        {unlinkedPriorityObjectives.map(pi => (
                          <div
                            key={`prio-obj-${pi.objective_id}`}
                            className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border border-amber-500/35 bg-amber-500/5"
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span className={cn('mt-0.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 font-mono', CEO_PRIO_CLS[pi.priority] || CEO_PRIO_CLS.P3)}>
                                {pi.priority}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-[12.5px] font-semibold text-text-primary whitespace-normal break-words leading-snug">
                                  {pi.full_code ? `${pi.full_code} ` : ''}{pi.title}
                                </div>
                                <div className="text-[10.5px] text-text-secondary flex flex-wrap items-center gap-2 mt-0.5">
                                  <span className="text-accent-blue font-medium">{pi.department?.name || 'Priority Objective'}</span>
                                  {pi.parent_title && (
                                    <span className="text-text-secondary">
                                      under {pi.parent_code ? `${pi.parent_code} ` : ''}{pi.parent_title}
                                    </span>
                                  )}
                                  {pi.deadline && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <Calendar size={10} /> {String(pi.deadline).slice(0, 10)}
                                    </span>
                                  )}
                                  <span className="text-amber-700 dark:text-amber-300 font-medium">Priority sub-objective — schedule your time slot</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyTaskId === -pi.objective_id}
                                onClick={() => openObjectiveTimePicker(pi)}
                                className="px-2.5 py-1 rounded-lg bg-accent-blue hover:bg-accent-blue-hover text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <Sun size={11} /> Schedule Priority
                              </button>
                              {(canManageObjective(pi.department?.id) || (pi.owner?.id != null && String(pi.owner.id) === String(currentUserId))) && (
                                <button
                                  type="button"
                                  disabled={busyTaskId === -pi.objective_id}
                                  onClick={() => handleCompletePriorityObjective(pi)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                                  title="Mark this priority objective complete"
                                >
                                  <Check size={11} /> Mark Complete
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {priorityTasks.map(({ task, meta }) => renderTaskRow(task, meta, false))}
                      </div>
                    </div>
                  )}

                  {pushedTasks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 px-1 pt-1">
                        <CalendarClock size={11} />
                        <span>Pushed from earlier days — not planned yet — {pushedTasks.length}</span>
                      </div>
                      <p className="text-[10.5px] text-text-secondary px-1 normal-case">
                        These are hidden from the Operations Calendar. Give one a time slot to put it back on your day.
                      </p>
                      <div className="space-y-1.5">
                        {pushedTasks.map(({ task, meta }) => renderTaskRow(task, meta, false))}
                      </div>
                    </div>
                  )}

                  {otherTasks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-text-secondary px-1 pt-1">
                        <Clock size={11} />
                        <span>{totalPriorityItems > 0 ? `Other Incomplete Tasks — ${otherTasks.length}` : `Your Incomplete Tasks — ${otherTasks.length}`}</span>
                      </div>
                      <div className="space-y-1.5">
                        {otherTasks.map(({ task, meta }) => renderTaskRow(task, meta, false))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {activeTab === 'scheduled' && (
            <>
              {scheduledChronological.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <CalendarClock size={28} className="mx-auto text-text-secondary opacity-70" />
                  <div className="text-sm font-bold text-text-primary">No scheduled tasks yet</div>
                  <p className="text-xs text-text-secondary">Switch to &ldquo;Plan Tasks&rdquo; and pick a day and time range for any task.</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-accent-blue px-1">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarClock size={12} />
                      <span>Your Scheduled Tasks (Chronological) — {scheduledChronological.length}</span>
                    </span>
                    <span className="text-[10px] font-normal normal-case text-text-secondary">Sorted by planned day &amp; time range</span>
                  </div>
                  <div className="space-y-1.5">
                    {scheduledChronological.map(({ task, meta }) => renderTaskRow(task, meta, true))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'all' && (
            <>
              {allAssignedChronological.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Sparkles size={28} className="mx-auto text-emerald-500" />
                  <div className="text-sm font-bold text-text-primary">All assigned tasks completed!</div>
                  <p className="text-xs text-text-secondary">You have no remaining incomplete tasks assigned to you.</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-text-primary px-1">
                    <span className="inline-flex items-center gap-1.5">
                      <ListTodo size={12} className="text-accent-blue" />
                      <span>All Assigned Tasks (Chronological) — {allAssignedChronological.length}</span>
                    </span>
                    <span className="text-[10px] font-normal normal-case text-text-secondary">Ordered by date &amp; time range</span>
                  </div>
                  <div className="space-y-1.5">
                    {allAssignedChronological.map(({ task, meta }) => renderTaskRow(task, meta, true))}
                  </div>
                </div>
              )}
            </>
          )}
            </>
          )}
        </div>

        {/* Fixed Footer */}
        <div className="shrink-0 px-5 py-3 border-t border-border-subtle bg-background-primary/50 flex items-center justify-between text-xs gap-2">
          <span className="text-text-secondary">
            {activeTab === 'all'
              ? `Showing ${allAssignedChronological.length} assigned task${allAssignedChronological.length === 1 ? '' : 's'} chronologically with time ranges.`
              : totalUnscheduledPriorities > 0
                ? `${totalUnscheduledPriorities} priority item(s) still need scheduling.`
                : `${scheduledChronological.length} scheduled · ${myPlanningPool.length} total assigned. Drag border/corner to resize.`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'all' ? (
              <>
                <button
                  type="button"
                  onClick={() => { setActiveTab('plan'); setDoneBanner(false); }}
                  className="px-3 py-1.5 rounded-xl border border-border-subtle bg-background-secondary hover:bg-surface-hover text-text-primary font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <ArrowLeft size={12} />
                  <span>Back to Plan</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-xl bg-accent-blue hover:bg-accent-blue-hover text-white font-semibold cursor-pointer"
                >
                  Close
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-xl border border-border-subtle bg-background-secondary hover:bg-surface-hover text-text-secondary hover:text-text-primary font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleDoneClick}
                  className="px-4 py-1.5 rounded-xl bg-accent-blue hover:bg-accent-blue-hover text-white font-semibold cursor-pointer"
                >
                  Done
                </button>
              </>
            )}
          </div>
        </div>

        {/* Edge & Corner Resize Handles */}
        <div
          onMouseDown={startResize('x')}
          title="Drag to resize width"
          className="hidden sm:block absolute top-3 bottom-3 right-0 w-1.5 cursor-ew-resize hover:bg-accent-blue/30 transition-colors"
        />
        <div
          onMouseDown={startResize('y')}
          title="Drag to resize height"
          className="hidden sm:block absolute left-3 right-3 bottom-0 h-1.5 cursor-ns-resize hover:bg-accent-blue/30 transition-colors"
        />
        <div
          onMouseDown={startResize('xy')}
          title="Drag corner to resize dialog"
          className="hidden sm:flex absolute right-0.5 bottom-0.5 w-4 h-4 cursor-nwse-resize items-end justify-end p-0.5 text-text-secondary/60 hover:text-accent-blue"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
            <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      {completingTask && (
        <CompleteTaskModal
          isOpen={true}
          onClose={() => setCompletingTask(null)}
          onSubmit={handleConfirmCompletion}
          taskExtendedTime={extendedTime}
          setTaskExtendedTime={setExtendedTime}
          isIssue={Boolean(
            completingTask.title?.startsWith('[Issue]') ||
            (completingTask as any)?.source === 'issue' ||
            (completingTask as any)?.is_issue
          )}
        />
      )}
    </div>
  );
}

'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  Plus, 
  Hash, 
  CornerDownRight, 
  AtSign, 
  Calendar, 
  Clock,
  X, 
  Check, 
  CheckSquare,
  Video, 
  UserCheck,
  AlertCircle,
  Building2,
  Target,
  ChevronRight,
  Search,
  Loader2,
  MessageSquare
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { workcenterService, WCTask } from '@/services/workcenter';
import { departmentTargetsService, BoardDepartment, ObjectiveNode, LinkedTask, QuarterInfo } from '@/services/departmentTargets';
import { issuesService } from '@/services/issues';
import { projectsService } from '@/services/projects';
import { usersService } from '@/services/users';
import { Project, Task, Meeting } from '@/types';
import { today, isoDay } from './Widgets';
import { useRouter, usePathname } from 'next/navigation';
import { useStore } from '@/lib/store';
import { canSetPriority } from '@/components/timeline/PriorityChip';
import { ResolvedCode } from '@/services/timeline';
import { parseCodePrefix, parseCommand, hintsFor, completeRest, ParsedCommand } from '@/components/quickbar/parseCommand';
import { useCodeResolve } from '@/components/quickbar/useCodeResolve';
import { runCommand, announceChange } from '@/components/quickbar/runCommand';
import { CodePreview, CodeNotFound, QuickToast } from '@/components/quickbar/CodePreview';

export interface TeammateUser {
  id: number;
  name: string;
  avatar?: string | null;
  role?: string | null;
  department?: string | null;
}

interface QuickAddTaskInputProps {
  projects?: Project[];
  allTasks?: (WCTask | Task | any)[];
  meetings?: Meeting[];
  teammates?: TeammateUser[];
  currentUserId?: string;
  currentUserName?: string;
  onTaskCreated?: () => void;
  onOpenMeetingModal?: () => void;
  prefillAssignee?: TeammateUser | null;
  isDocked?: boolean;
  dropUp?: boolean;
}

export function QuickAddTaskInput({
  projects = [],
  allTasks = [],
  meetings = [],
  teammates = [],
  currentUserId = '',
  currentUserName = '',
  onTaskCreated,
  onOpenMeetingModal,
  prefillAssignee,
  isDocked = false,
  dropUp = false
}: QuickAddTaskInputProps) {
  const [text, setText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [selectedParentTaskId, setSelectedParentTaskId] = useState<number | null>(null);
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<number | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<number | null>(null);
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<number | null>(null);
  const [selectedObjectiveCode, setSelectedObjectiveCode] = useState<string>('');
  const [selectedCeoPriority, setSelectedCeoPriority] = useState<'P1' | 'P2' | 'P3' | ''>('');
  const [deptItemKind, setDeptItemKind] = useState<'auto' | 'objective' | 'task'>('auto');

  useEffect(() => {
    const onSubtask = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (!d?.parentId) return;
      if (d.kind === 'objective') {
        setSelectedObjectiveId(Number(d.parentId));
      } else {
        setSelectedParentTaskId(Number(d.parentId));
      }
      setTimeout(() => document.getElementById('global-quick-add-input')?.focus(), 50);
    };
    const onClearSubtask = () => {
      setSelectedParentTaskId(null);
      setSelectedObjectiveId(null);
    };
    const onQuickAddPrefill = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      if (d.date) setDeadline(String(d.date).slice(0, 10));
      if (d.start_time && d.end_time) {
        setSelectedTimeSlot(`${String(d.start_time).slice(0, 5)} - ${String(d.end_time).slice(0, 5)}`);
      }
      if (d.assigneeId) setSelectedAssigneeId(Number(d.assigneeId));
      setTimeout(() => document.getElementById('global-quick-add-input')?.focus(), 50);
    };
    window.addEventListener('cos:create-subtask', onSubtask);
    window.addEventListener('cos:clear-subtask', onClearSubtask);
    window.addEventListener('cos:quick-add', onQuickAddPrefill);
    return () => {
      window.removeEventListener('cos:create-subtask', onSubtask);
      window.removeEventListener('cos:clear-subtask', onClearSubtask);
      window.removeEventListener('cos:quick-add', onQuickAddPrefill);
    };
  }, []);
  const [nextAutoCode, setNextAutoCode] = useState<string>('');
  const [deadline, setDeadline] = useState<string>(today());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>('');
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [liveBusyBlocks, setLiveBusyBlocks] = useState<Array<{ type: string; title: string; start_time: string; end_time: string }>>([]);

  useEffect(() => {
    if (!showTimePicker) return;
    const targetDate = (deadline || today()).slice(0, 10);
    const uid = selectedAssigneeId || (currentUserId ? parseInt(currentUserId, 10) : undefined);
    if (!uid) { setLiveBusyBlocks([]); return; }
    const ctrl = new AbortController();
    usersService.checkAvailability(uid, targetDate, '09:00', '00:00', undefined, ctrl.signal)
      .then(res => setLiveBusyBlocks(res.busy_blocks || []))
      .catch(() => {});
    return () => ctrl.abort();
  }, [showTimePicker, deadline, selectedAssigneeId, currentUserId]);

  // Department (##) state
  const [boardDepts, setBoardDepts] = useState<BoardDepartment[]>([]);
  const [boardQuarter, setBoardQuarter] = useState<QuarterInfo | null>(null);
  const [deptSearch, setDeptSearch] = useState('');
  const [creatingTargetFor, setCreatingTargetFor] = useState<{ parentId: number | null; nextNum: string } | null>(null);
  const [newTargetTitle, setNewTargetTitle] = useState('');
  const [creatingTargetBusy, setCreatingTargetBusy] = useState(false);
  const [creatingTargetErr, setCreatingTargetErr] = useState('');

  // Time slot conflict detection prompt (used for both task creation & task schedule updates)
  const [conflictPrompt, setConflictPrompt] = useState<{
    cleanTitle: string;
    targetDate: string;
    finalAssigneeId?: number;
    existingTitle: string;
    conflictingType: 'task' | 'meeting' | 'google_event';
    currentSlot: string;
    currentStart: string;
    currentEnd: string;
    nextSlot: string;
    nextStart: string;
    nextEnd: string;
    pendingUpdate?: {
      resolved: ResolvedCode;
      date: string;
    };
  } | null>(null);

  // Active autocomplete trigger popup: null | 'department' | 'project' | 'subtask' | 'assignee'
  const [activeTrigger, setActiveTrigger] = useState<'department' | 'project' | 'subtask' | 'assignee' | null>(null);
  const [triggerQuery, setTriggerQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  // Issue mode toggle (!)
  const [isIssue, setIsIssue] = useState(false);
  const [autoAssignNotice, setAutoAssignNotice] = useState<string | null>(null);

  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Fallback internal data fetching if parent props are empty
  const [fetchedProjects, setFetchedProjects] = useState<Project[]>([]);
  const [fetchedTasks, setFetchedTasks] = useState<any[]>([]);
  const [fetchedTeammates, setFetchedTeammates] = useState<TeammateUser[]>([]);

  const loadDepartmentBoard = React.useCallback(() => {
    departmentTargetsService.board()
      .then(b => {
        setBoardDepts(b.departments || []);
        setBoardQuarter(b.quarter || null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isMounted) return;
    loadDepartmentBoard();
    const onRefresh = () => loadDepartmentBoard();
    window.addEventListener('task:created', onRefresh);
    return () => window.removeEventListener('task:created', onRefresh);
  }, [isMounted, loadDepartmentBoard]);

  useEffect(() => {
    if (!isMounted) return;
    if (projects.length === 0) {
      projectsService.getProjects().then(p => { if (p && p.length > 0) setFetchedProjects(p); }).catch(() => {});
    }
    if (allTasks.length === 0) {
      workcenterService.getTasks({ page_size: 300 }).then(res => { if (res?.tasks && res.tasks.length > 0) setFetchedTasks(res.tasks); }).catch(() => {});
    }
    if (teammates.length === 0) {
      usersService.getUsers().then(users => {
        if (users && users.length > 0) {
          setFetchedTeammates(users.map(u => ({
            id: Number(u.id),
            name: u.name,
            avatar: u.avatar,
            role: u.role,
            department: u.department
          })));
        }
      }).catch(() => {});
    }
  }, [isMounted, projects.length, allTasks.length, teammates.length]);

  const effectiveProjects = useMemo(() => projects.length > 0 ? projects : fetchedProjects, [projects, fetchedProjects]);
  const effectiveTasks = useMemo(() => allTasks.length > 0 ? allTasks : fetchedTasks, [allTasks, fetchedTasks]);
  const effectiveTeammates = useMemo(() => teammates.length > 0 ? teammates : fetchedTeammates, [teammates, fetchedTeammates]);

  // ---- Update mode: text that STARTS with a universal code (PROD-1.2.3 done, prod 1.2 +15d why ...)
  const router = useRouter();
  const pathname = usePathname();
  const { userProfile: me } = useStore();
  const canPrio = canSetPriority(me);
  const knownDeptCodes = useMemo(() => {
    const set = new Set<string>();
    boardDepts.forEach(d => {
      if (d.short_code) set.add(d.short_code.toUpperCase());
      const initials = d.name.split(/\s+/).map(w => w[0] || '').join('').toUpperCase();
      if (initials) set.add(initials);
    });
    return set;
  }, [boardDepts]);
  // The ## explorer (picking a dept/objective from the list) keeps its own flow: no update mode while it is in use.
  const explorerInUse = !!(selectedDeptId || selectedObjectiveId || nextAutoCode);
  const codePrefix = useMemo(() => (explorerInUse ? null : parseCodePrefix(text, knownDeptCodes)), [text, knownDeptCodes, explorerInUse]);
  const codeState = useCodeResolve(codePrefix?.code ?? null, 200);
  const resolvedItem = codePrefix ? codeState.resolved : null;
  const updateMode = !!resolvedItem;
  const [updBusy, setUpdBusy] = useState(false);
  const [updError, setUpdError] = useState('');
  const [needReason, setNeedReason] = useState(false);
  const [reasonText, setReasonText] = useState('');
  const [toast, setToast] = useState<{ message: string; undo?: () => Promise<void> } | null>(null);

  const cmdOpts = (r: ResolvedCode) => ({
    kind: r.kind,
    teammates: effectiveTeammates.map(u => ({ id: Number(u.id), name: u.name })),
    currentDeadline: r.deadline,
    canPrioritise: canPrio,
  });
  const computeCmd = (r: ResolvedCode, rest: string): ParsedCommand => {
    const c = parseCommand(rest, cmdOpts(r));
    if (r.kind === 'department' && c.type !== 'open') {
      return { type: 'unknown', text: rest, label: '', error: 'A department can only be opened. Type an objective or task code to change it.' };
    }
    return c;
  };
  const currentCmd = useMemo(
    () => (resolvedItem && codePrefix ? computeCmd(resolvedItem, codePrefix.rest) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resolvedItem, codePrefix?.rest, effectiveTeammates, canPrio],
  );
  const hintList = useMemo(() => (resolvedItem ? hintsFor(resolvedItem.kind, canPrio) : []), [resolvedItem, canPrio]);

  // any edit to the text drops stale errors / the reason box
  useEffect(() => { setUpdError(''); setNeedReason(false); }, [text]);

  // If prefilled assignee is provided (e.g. from CEO Team Pulse "+ Assign Task")
  useEffect(() => {
    if (prefillAssignee) {
      setSelectedAssigneeId(prefillAssignee.id);
      inputRef.current?.focus();
    }
  }, [prefillAssignee]);

  const parseHour = (timeStr: string): number => {
    if (!timeStr) return 0;
    const str = String(timeStr).trim().toLowerCase();
    const isPM = str.includes('pm');
    const isAM = str.includes('am');
    const match = str.match(/(\d{1,2})/);
    if (!match) return 0;
    let h = parseInt(match[1], 10);
    if (isPM && h < 12) h += 12;
    if (isAM && h === 12) h = 0;
    return h;
  };

  // Robust check for whether a slot is occupied across all tasks & meetings (across all projects)
  const checkOccupantSlot = (sH: number, eH: number, dateStr?: string, assigneeId?: number) => {
    const targetDate = (dateStr || deadline || today()).slice(0, 10);
    const finalAssignee = assigneeId || selectedAssigneeId || (currentUserId ? parseInt(currentUserId, 10) : undefined);

    // 1. Task check (across all projects for this user)
    const tConf = allTasks.find(t => {
      if (t.status === 'completed' || t.status === 'done') return false;
      const tAssignee = t.assigned_to_id || t.assignedTo?.id || t.assigneeId;
      if (finalAssignee && tAssignee && String(tAssignee) !== String(finalAssignee)) return false;

      const tDate = (t.scheduled_date || t.scheduledDate || t.deadline || t.dueDate || '')?.slice(0, 10);
      if (!tDate || tDate !== targetDate) return false;

      const tStart = t.scheduled_start_time || t.scheduledStartTime || t.start_time || t.time;
      const tEnd = t.scheduled_end_time || t.scheduledEndTime || t.end_time;
      if (!tStart) return false;

      const tStartH = parseHour(String(tStart));
      const tEndH = tEnd ? parseHour(String(tEnd)) : (tStartH + 1);

      return sH < tEndH && eH > tStartH;
    });

    if (tConf) return { occupied: true, title: tConf.title, type: 'task' as const };

    // 2. Meeting check (across all projects for this user)
    if (meetings && meetings.length > 0) {
      const mConf = meetings.find(m => {
        if (m.status === 'completed' || m.status === 'cancelled') return false;
        const isUserIn = !finalAssignee || 
          String(m.owner_id) === String(finalAssignee) ||
          m.participants?.some(p => String(p.user_id) === String(finalAssignee) && p.status !== 'declined') ||
          (m.attendees && m.attendees.includes(currentUserName));
        if (!isUserIn) return false;

        const mDate = m.date?.slice(0, 10);
        if (!mDate || mDate !== targetDate) return false;
        if (!m.time) return false;

        const mStartH = parseHour(String(m.time));
        const mEndH = m.end_time ? parseHour(String(m.end_time)) : (mStartH + 1);

        return sH < mEndH && eH > mStartH;
      });

      if (mConf) return { occupied: true, title: mConf.title, type: 'meeting' as const };
    }

    return { occupied: false, title: '', type: 'task' as const };
  };

  const isSlotOccupied = (startH: number) => {
    return checkOccupantSlot(startH, startH + 1).occupied;
  };

  // Find who is free at target date and hour slot (for auto-assigning issues; strictly excludes CEO)
  const findFreeTeammate = (targetDate: string, sH: number, eH: number): TeammateUser | null => {
    if (!teammates || teammates.length === 0) return null;

    // Filter out CEO accounts for auto-assigning
    const eligibleTeammates = teammates.filter(u => {
      const role = String(u.role || '').toLowerCase();
      const name = String(u.name || '').toLowerCase();
      const isCeo = role === 'ceo' || role === 'super_admin' || role === 'admin' || Number(u.id) === 1 || name.includes('ceo') || name.includes('vincent');
      return !isCeo;
    });

    if (eligibleTeammates.length === 0) return null;

    const scored = eligibleTeammates.map(u => {
      const occ = checkOccupantSlot(sH, eH, targetDate, u.id);
      const isFree = !occ.occupied;
      const activeCount = (allTasks || []).filter(t => {
        if (t.status === 'completed' || t.status === 'done' || t.status === 'closed' || t.status === 'resolved') return false;
        const uid = t.assigned_to_id || t.assigneeId || t.assignedTo?.id;
        return String(uid) === String(u.id);
      }).length;
      return { teammate: u, isFree, activeCount };
    });

    // 1. Prefer teammates who are free at this hour, with the lowest active task count
    const freeCandidates = scored.filter(s => s.isFree).sort((a, b) => a.activeCount - b.activeCount);
    if (freeCandidates.length > 0) {
      return freeCandidates[0].teammate;
    }

    // 2. If nobody is free at this hour, pick the teammate with the lowest total active tasks
    const sorted = scored.sort((a, b) => a.activeCount - b.activeCount);
    return sorted[0]?.teammate || null;
  };

  const computeLocalNextFreeSlot = (fromEndH: number, targetDate?: string, assigneeId?: number, excludeTaskId?: number) => {
    for (let i = 0; i < 24; i++) {
      const testStart = (fromEndH + i) % 24;
      const testEnd = (testStart + 1) % 24;
      if (testEnd <= testStart) continue;
      // Ignore excludeTaskId when scanning local tasks
      const d = (targetDate || deadline || today()).slice(0, 10);
      const uid = assigneeId || selectedAssigneeId || (currentUserId ? parseInt(currentUserId, 10) : undefined);
      const tHit = (allTasks || []).some(t => {
        if (excludeTaskId && Number(t.id) === Number(excludeTaskId)) return false;
        if (t.status === 'completed' || t.status === 'done') return false;
        const tA = t.assigned_to_id || t.assignedTo?.id || t.assigneeId;
        if (uid && tA && String(tA) !== String(uid)) return false;
        const tD = (t.scheduled_date || t.scheduledDate || t.deadline || t.dueDate || '')?.slice(0, 10);
        if (tD !== d) return false;
        const ts = t.scheduled_start_time || t.scheduledStartTime || t.start_time || t.time;
        if (!ts) return false;
        const tsh = parseHour(String(ts));
        const te = t.scheduled_end_time || t.scheduledEndTime || t.end_time;
        const teh = te ? parseHour(String(te)) : tsh + 1;
        return testStart < teh && testEnd > tsh;
      });
      if (tHit) continue;
      const occ = checkOccupantSlot(testStart, testEnd, d, uid);
      if (!occ.occupied) {
        const ns = `${testStart.toString().padStart(2, '0')}:00`;
        const ne = `${testEnd.toString().padStart(2, '0')}:00`;
        return { start: ns, end: ne, slot: `${ns} - ${ne}` };
      }
    }
    return { start: '11:00', end: '12:00', slot: '11:00 - 12:00' };
  };

  /** Check full backend DB (tasks across all projects, meetings as owner/participant, Google Calendar) + local cache. */
  const checkSlotWithBackend = async (
    targetDate: string,
    startT: string,
    endT: string,
    assigneeId?: number,
    excludeTaskId?: number,
  ) => {
    const uid = assigneeId || selectedAssigneeId || (currentUserId ? parseInt(currentUserId, 10) : undefined);
    const startH = parseHour(startT);
    const endH = parseHour(endT) || startH + 1;

    if (uid) {
      try {
        const av = await usersService.checkAvailability(uid, targetDate, startT, endT, excludeTaskId);
        if (av.is_busy) {
          const firstConflict = av.conflicts?.[0];
          const sameDayAlt = (av.alternative_times || []).find(a => a.date === targetDate && a.start_time && a.end_time)
            || av.alternative_times?.[0];
          const fallback = computeLocalNextFreeSlot(endH, targetDate, uid, excludeTaskId);
          const nextStart = sameDayAlt?.start_time?.slice(0, 5) || fallback.start;
          const nextEnd = sameDayAlt?.end_time?.slice(0, 5) || fallback.end;
          return {
            occupied: true,
            title: firstConflict?.title || av.reasons?.[0] || 'Busy slot',
            type: (firstConflict?.type || 'meeting') as 'task' | 'meeting' | 'google_event',
            nextStart,
            nextEnd,
            nextSlot: `${nextStart} - ${nextEnd}`,
          };
        }
      } catch {
        // Fall through to local check if offline/transient error
      }
    }

    const localOcc = checkOccupantSlot(startH, endH, targetDate, uid);
    if (localOcc.occupied) {
      const fb = computeLocalNextFreeSlot(endH, targetDate, uid, excludeTaskId);
      return {
        occupied: true,
        title: localOcc.title,
        type: localOcc.type as 'task' | 'meeting' | 'google_event',
        nextStart: fb.start,
        nextEnd: fb.end,
        nextSlot: fb.slot,
      };
    }
    return { occupied: false as const };
  };

  // If user chose an explicit time slot, check conflicts against DB and suggest alternatives
  useEffect(() => {
    if (!selectedTimeSlot || !selectedTimeSlot.includes(' - ')) return;
    let alive = true;
    const targetDate = (deadline || today()).slice(0, 10);
    const uid = selectedAssigneeId || (currentUserId ? parseInt(currentUserId, 10) : undefined);
    const [rawS, rawE] = selectedTimeSlot.split(' - ');
    const curStartH = parseHour(rawS || '10:00');
    const curEndH = parseHour(rawE || '') || curStartH + 1;
    const sStr = `${String(curStartH).padStart(2, '0')}:00`;
    const eStr = `${String(curEndH).padStart(2, '0')}:00`;

    if (isSlotOccupied(curStartH)) {
      for (let h = 9; h < 22; h++) {
        if (!isSlotOccupied(h)) {
          const s = `${h.toString().padStart(2, '0')}:00`;
          const e = `${((h + 1) % 24).toString().padStart(2, '0')}:00`;
          setSelectedTimeSlot(`${s} - ${e}`);
          break;
        }
      }
    }

    if (uid) {
      const ctrl = new AbortController();
      usersService.checkAvailability(uid, targetDate, sStr, eStr, undefined, ctrl.signal)
        .then(av => {
          if (!alive || !av?.is_busy) return;
          const sameDayAlt = (av.alternative_times || []).find(a => a.date === targetDate && a.start_time && a.end_time)
            || av.alternative_times?.[0];
          if (sameDayAlt?.start_time && sameDayAlt?.end_time) {
            setSelectedTimeSlot(`${sameDayAlt.start_time.slice(0, 5)} - ${sameDayAlt.end_time.slice(0, 5)}`);
          }
        })
        .catch(() => {});
      return () => { alive = false; ctrl.abort(); };
    }
    return () => { alive = false; };
  }, [selectedTimeSlot, allTasks, meetings, currentUserId, currentUserName, selectedAssigneeId, deadline]);

  // Selected object lookups
  const selectedProject = useMemo(() => {
    if (!selectedProjectId) return null;
    return effectiveProjects.find(p => Number(p.id) === selectedProjectId) || null;
  }, [selectedProjectId, effectiveProjects]);

  const selectedParentTask = useMemo(() => {
    if (!selectedParentTaskId) return null;
    return effectiveTasks.find(t => Number(t.id) === selectedParentTaskId) || null;
  }, [selectedParentTaskId, effectiveTasks]);

  const selectedAssignee = useMemo(() => {
    if (!selectedAssigneeId) return null;
    return effectiveTeammates.find(u => Number(u.id) === selectedAssigneeId) || null;
  }, [selectedAssigneeId, effectiveTeammates]);

  const selectedDept = useMemo(() => {
    if (!selectedDeptId) return null;
    return boardDepts.find(d => d.id === selectedDeptId) || null;
  }, [selectedDeptId, boardDepts]);

  const selectedObjective = useMemo(() => {
    if (!selectedObjectiveId) return null;
    for (const d of boardDepts) {
      for (const o of d.objectives_tree || []) {
        if (o.id === selectedObjectiveId) return { obj: o, dept: d };
        for (const c of o.children || []) {
          if (c.id === selectedObjectiveId) return { obj: c, dept: d };
        }
      }
    }
    return null;
  }, [selectedObjectiveId, boardDepts]);

  // Hierarchical Subtask Tree Parser (Matching Operations Calendar exactly!)
  const hierarchicalTasks = useMemo(() => {
    // 1. Filter tasks by selected project if specified, with full ancestor project inheritance
    const scopedTasks = effectiveTasks.filter(t => {
      if (!selectedProjectId) return true;
      const tProjId = t.projectId || t.project_id;
      if (tProjId && String(tProjId) === String(selectedProjectId)) return true;

      // Inherit project from parent/ancestor if not explicitly set
      let curr = t;
      while (curr && (curr.parentId || curr.parent_id)) {
        const pid = curr.parentId || curr.parent_id;
        const parent = effectiveTasks.find(p => String(p.id) === String(pid));
        const parentProjId = parent?.projectId || parent?.project_id;
        if (parent && parentProjId && String(parentProjId) === String(selectedProjectId)) return true;
        curr = parent;
      }
      return false;
    });

    const taskMap = new Map<string, any>();
    scopedTasks.forEach(t => taskMap.set(String(t.id), t));

    const childrenByParent = new Map<string, any[]>();
    const rootTasks: any[] = [];

    scopedTasks.forEach(t => {
      const pid = t.parentId || t.parent_id ? String(t.parentId || t.parent_id) : null;
      if (pid && taskMap.has(pid)) {
        if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
        childrenByParent.get(pid)!.push(t);
      } else {
        rootTasks.push(t);
      }
    });

    // Sort recent first
    const getSortWeight = (t: any): number => {
      if (t.createdAt || t.created_at) {
        const ts = new Date(t.createdAt || t.created_at).getTime();
        if (!isNaN(ts)) return ts;
      }
      const numId = parseInt(String(t.id), 10);
      return isNaN(numId) ? 0 : numId;
    };

    rootTasks.sort((a, b) => getSortWeight(b) - getSortWeight(a));
    childrenByParent.forEach(children => {
      children.sort((a, b) => getSortWeight(b) - getSortWeight(a));
    });

    const result: Array<{ 
      id: number; 
      title: string; 
      displayTitle: string; 
      depth: number; 
      status?: string;
      projectName?: string;
      projectId?: number | null 
    }> = [];

    const traverse = (t: any, depth: number) => {
      const tid = String(t.id);
      let prefix = '';
      if (depth === 0) {
        prefix = '📌 ';
      } else if (depth === 1) {
        prefix = '    ↳ [Subtask] ';
      } else if (depth === 2) {
        prefix = '        ↳↳ [Sub-subtask] ';
      } else {
        prefix = '  '.repeat(depth * 2) + '↳ ';
      }

      const statusBadge = (t.status === 'completed' || t.status === 'done') ? ' (Completed)' : '';
      const pId = t.projectId ? Number(t.projectId) : (t.project_id ? Number(t.project_id) : null);
      const proj = pId ? effectiveProjects.find(p => Number(p.id) === pId) : null;

      result.push({
        id: Number(t.id),
        title: t.title,
        displayTitle: `${prefix}${t.title}${statusBadge}`,
        depth,
        status: t.status,
        projectName: proj?.name,
        projectId: pId
      });

      const children = childrenByParent.get(tid);
      if (children && children.length > 0) {
        children.forEach(child => traverse(child, depth + 1));
      }
    };

    rootTasks.forEach(root => traverse(root, 0));
    return result;
  }, [effectiveTasks, selectedProjectId, effectiveProjects]);

  // Autocomplete options based on active trigger
  const filteredProjects = useMemo(() => {
    if (activeTrigger !== 'project') return [];
    const q = triggerQuery.toLowerCase().trim();
    return effectiveProjects.filter(p => !q || p.name.toLowerCase().includes(q));
  }, [activeTrigger, triggerQuery, effectiveProjects]);

  const filteredSubtasks = useMemo(() => {
    if (activeTrigger !== 'subtask') return [];
    const q = triggerQuery.toLowerCase().trim();
    return hierarchicalTasks.filter(t => !q || t.title.toLowerCase().includes(q));
  }, [activeTrigger, triggerQuery, hierarchicalTasks]);

  const filteredTeammates = useMemo(() => {
    if (activeTrigger !== 'assignee') return [];
    const q = triggerQuery.toLowerCase().trim();
    return effectiveTeammates.filter(u => 
      !q || 
      u.name.toLowerCase().includes(q) || 
      (u.department && u.department.toLowerCase().includes(q)) ||
      (u.role && u.role.toLowerCase().includes(q))
    );
  }, [activeTrigger, triggerQuery, effectiveTeammates]);

  const filteredDepartments = useMemo(() => {
    if (activeTrigger !== 'department') return [];
    const q = triggerQuery.toLowerCase().trim();
    return boardDepts.filter(d =>
      !q ||
      d.name.toLowerCase().includes(q) ||
      (d.short_code && d.short_code.toLowerCase().includes(q))
    );
  }, [activeTrigger, triggerQuery, boardDepts]);

  // Check cursor position for '##', '#', '~', or '@'
  const checkTriggerAtCursor = (val: string, cursorPos: number) => {
    const textBeforeCursor = val.slice(0, cursorPos);
    const words = textBeforeCursor.split(/\s+/);
    const currentWord = words[words.length - 1] || '';

    // Update mode (text starts with a code like PROD-1.2): the ##/#/~ pickers stay out of the way,
    // while @ mentions work anywhere in the line so users can tag teammates cleanly.
    if (!explorerInUse && parseCodePrefix(val, knownDeptCodes)) {
      const at = currentWord.lastIndexOf('@');
      if (at !== -1) {
        setActiveTrigger('assignee');
        setTriggerQuery(currentWord.slice(at + 1));
        setHighlightedIndex(0);
        setShowDatePicker(false);
        setShowTimePicker(false);
      } else {
        setActiveTrigger(null);
      }
      return;
    }

    const doubleHashIdx = currentWord.lastIndexOf('##');
    const singleHashIdx = currentWord.lastIndexOf('#');
    const hashIdx = doubleHashIdx !== -1 ? -1 : singleHashIdx;
    const tildeIdx = currentWord.lastIndexOf('~');
    const atIdx = currentWord.lastIndexOf('@');

    const maxIdx = Math.max(doubleHashIdx, hashIdx, tildeIdx, atIdx);
    if (maxIdx !== -1) {
      if (maxIdx === doubleHashIdx) {
        const q = currentWord.slice(doubleHashIdx + 2);
        setActiveTrigger('department');
        setTriggerQuery(q);
        setHighlightedIndex(0);
        setShowDatePicker(false);
        setShowTimePicker(false);
        // If user typed ##CODE and space hasn't been pressed yet, keep dept picker unless exact match locked
        if (q.length === 0) {
          setSelectedDeptId(null);
        }
      } else if (maxIdx === hashIdx) {
        setActiveTrigger('project');
        setTriggerQuery(currentWord.slice(hashIdx + 1));
        setHighlightedIndex(0);
        setShowDatePicker(false);
        setShowTimePicker(false);
      } else if (maxIdx === tildeIdx) {
        setActiveTrigger('subtask');
        setTriggerQuery(currentWord.slice(tildeIdx + 1));
        setHighlightedIndex(0);
        setShowDatePicker(false);
        setShowTimePicker(false);
      } else if (maxIdx === atIdx) {
        setActiveTrigger('assignee');
        setTriggerQuery(currentWord.slice(atIdx + 1));
        setHighlightedIndex(0);
        setShowDatePicker(false);
        setShowTimePicker(false);
      }
    } else if (currentWord.startsWith('!')) {
      setIsIssue(true);
      setActiveTrigger(null);
    } else {
      setActiveTrigger(null);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setText(val);
    const cursorPos = e.target.selectionStart || val.length;
    checkTriggerAtCursor(val, cursorPos);

    if (val.includes('!') && !isIssue && !(!explorerInUse && parseCodePrefix(val, knownDeptCodes))) {
      setIsIssue(true);
    }
  };

  // Keyboard navigation inside autocomplete
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (activeTrigger) {
      let count = 0;
      if (activeTrigger === 'department' && !selectedDeptId) count = filteredDepartments.length;
      if (activeTrigger === 'project') count = filteredProjects.length;
      if (activeTrigger === 'subtask') count = filteredSubtasks.length;
      if (activeTrigger === 'assignee') count = filteredTeammates.length;

      if (e.key === 'ArrowDown' && count > 0) {
        e.preventDefault();
        setHighlightedIndex(prev => (prev + 1) % Math.max(1, count));
        return;
      } else if (e.key === 'ArrowUp' && count > 0) {
        e.preventDefault();
        setHighlightedIndex(prev => (prev - 1 + count) % Math.max(1, count));
        return;
      } else if ((e.key === 'Enter' || e.key === 'Tab') && count > 0) {
        e.preventDefault();
        if (activeTrigger === 'department' && !selectedDeptId && filteredDepartments[highlightedIndex]) {
          selectDepartment(filteredDepartments[highlightedIndex]);
        } else if (activeTrigger === 'project' && filteredProjects[highlightedIndex]) {
          selectProject(filteredProjects[highlightedIndex]);
        } else if (activeTrigger === 'subtask' && filteredSubtasks[highlightedIndex]) {
          selectSubtask(filteredSubtasks[highlightedIndex]);
        } else if (activeTrigger === 'assignee' && filteredTeammates[highlightedIndex]) {
          selectAssignee(filteredTeammates[highlightedIndex]);
        }
        return;
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setActiveTrigger(null);
        return;
      }
    }

    if (codePrefix && updateMode) {
      if (e.key === 'Escape') {
        e.preventDefault();
        clearUpdateMode();
        return;
      }
      if (e.key === 'Tab' && resolvedItem) {
        const next = completeRest(codePrefix.rest, cmdOpts(resolvedItem));
        if (next) {
          e.preventDefault();
          setText(`${codePrefix.typed} ${next}`);
        }
        return;
      }
    } else if (codePrefix && !explorerInUse && e.key === 'Tab' && codeState.loading) {
      // Tab pressed before the code finished resolving: wait for it, then complete.
      e.preventDefault();
      const prefix = codePrefix;
      codeState.ensure().then(r => {
        if (!r) return;
        const next = completeRest(prefix.rest, cmdOpts(r));
        if (next) setText(`${prefix.typed} ${next}`);
      });
      return;
    }

    if (e.key === 'Enter' && !activeTrigger) {
      e.preventDefault();
      handleEnter();
    }
  };

  const clearUpdateMode = () => {
    setText('');
    setActiveTrigger(null);
    setUpdError('');
    setNeedReason(false);
    setReasonText('');
    setSelectedAssigneeId(null);
  };

  const openItem = (r: ResolvedCode) => {
    if (r.kind === 'task' && r.task_id && pathname?.startsWith('/workcenter')) {
      // Already in the Task Center: open the task panel without reloading the page.
      window.dispatchEvent(new CustomEvent('cos:open-task', { detail: { id: r.task_id } }));
      try {
        window.history.pushState({}, '', r.link);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch { /* ignore */ }
    } else {
      router.push(r.link);
    }
    clearUpdateMode();
  };

  const submitUpdate = async (r: ResolvedCode, cmd: ParsedCommand, reasonOverride?: string, forceAllowOverlap = false) => {
    if (cmd.type === 'open') { openItem(r); return; }
    if (cmd.type === 'unknown') { setUpdError(cmd.error || 'Try one of the commands below.'); return; }
    if (cmd.error) { setUpdError(cmd.error); return; }
    if (cmd.incomplete) return;
    if (cmd.type === 'move') {
      const reason = (reasonOverride ?? cmd.reason ?? '').trim();
      if (reason.length < 3) { setNeedReason(true); setReasonText(reason); return; }
      reasonOverride = reason;
    }
    if (cmd.type === 'schedule' && !forceAllowOverlap && r.task_id) {
      const targetDate = (cmd.date || r.scheduled_date || r.deadline || today()).slice(0, 10);
      const assigneeId = r.owner?.id || (currentUserId ? parseInt(currentUserId, 10) : undefined);
      setUpdBusy(true);
      setUpdError('');
      try {
        const chk = await checkSlotWithBackend(targetDate, cmd.startTime, cmd.endTime, assigneeId, r.task_id);
        if (chk.occupied) {
          setConflictPrompt({
            cleanTitle: `${r.full_code}: ${r.title}`,
            targetDate,
            finalAssigneeId: assigneeId,
            existingTitle: chk.title,
            conflictingType: chk.type,
            currentSlot: `${cmd.startTime} - ${cmd.endTime}`,
            currentStart: cmd.startTime,
            currentEnd: cmd.endTime,
            nextSlot: chk.nextSlot,
            nextStart: chk.nextStart,
            nextEnd: chk.nextEnd,
            pendingUpdate: { resolved: r, date: targetDate },
          });
          return;
        }
      } finally {
        setUpdBusy(false);
      }
    }
    setUpdBusy(true);
    setUpdError('');
    try {
      const res = await runCommand(r, cmd, { reason: reasonOverride });
      clearUpdateMode();
      announceChange();
      setToast({
        message: res.message,
        undo: res.undo
          ? async () => {
              try {
                await res.undo!();
                announceChange();
                setToast({ message: 'Undone' });
              } catch (err: any) {
                setToast({ message: `Could not undo: ${err?.message || 'try again'}` });
              }
            }
          : undefined,
      });
    } catch (err: any) {
      setUpdError(err?.message || 'That did not work. Please try again.');
    } finally {
      setUpdBusy(false);
    }
  };

  const BARE_CODE_UPDATE_RE = /^\s*(\d+(?:\.\d+)+)\s+(?:done|complete|completed|finish|finished|start|started|in[\s-]?progress|active|block|blocked|hold|cancel|cancelled|waiting|note:|update:|comment:|\d+%|\+\d+[dwm]|to\s+\S+|→\s*\S+)/i;

  // Enter in the bar: a known code runs the command; anything else adds a task as before.
  const handleEnter = async () => {
    if (!codePrefix || explorerInUse) {
      if (!selectedDeptId && BARE_CODE_UPDATE_RE.test(text)) {
        setUpdError('Include a department prefix to run an update command (e.g. TECH-1.1.1.1 done) — task not created.');
        return;
      }
      handleSubmit();
      return;
    }
    let r = codeState.resolved;
    if (!r) r = await codeState.ensure(); // Enter pressed before the 200 ms debounce finished
    if (!r) {
      if (BARE_CODE_UPDATE_RE.test(`${codePrefix.code} ${codePrefix.rest}`) || /^(?:done|complete|completed|start|blocked|note:|update:|\d+%|\+\d+[dwm])/i.test(codePrefix.rest.trim())) {
        setUpdError(`Code "${codePrefix.code}" not found — task was not created.`);
        return;
      }
      handleSubmit();
      return;
    }
    await submitUpdate(r, computeCmd(r, codePrefix.rest));
  };

  const applyAutoCodeToText = (baseText: string, newCode: string, prevCode: string) => {
    let updated = baseText;
    if (prevCode) {
      const esc = prevCode.replace(/\./g, '\\.');
      updated = updated.replace(new RegExp(`(^|\\s)${esc}\\s*`), '$1');
    }
    const trimmed = updated.trim();
    return trimmed ? `${trimmed} ${newCode} ` : `${newCode} `;
  };

  const selectDepartment = (dept: BoardDepartment) => {
    setSelectedDeptId(dept.id);
    setDeptSearch('');
    setCreatingTargetFor(null);
    const codeTag = `##${dept.short_code || dept.name.replace(/\s+/g, '')}`;
    const cursorPos = inputRef.current?.selectionStart ?? text.length;
    const textBefore = text.slice(0, cursorPos);
    const textAfter = text.slice(cursorPos);
    const lastDoubleHash = textBefore.lastIndexOf('##');

    let newText = '';
    if (lastDoubleHash !== -1) {
      const before = textBefore.slice(0, lastDoubleHash);
      newText = `${before}${codeTag} ${textAfter}`.trimStart();
    } else {
      // Remove any prior ##CODE tag
      const stripped = text.replace(/##\S+\s*/g, '').trim();
      newText = stripped ? `${codeTag} ${stripped}` : `${codeTag} `;
    }
    setText(newText);
    setTriggerQuery('');
    // Keep popup open in department explorer mode so user sees all objectives/targets/tasks & can click or create!
    setActiveTrigger('department');
  };

  const selectDeptObjectiveTarget = (dept: BoardDepartment, obj: ObjectiveNode) => {
    const objCode = obj.code || '';
    const prevAuto = nextAutoCode;
    setSelectedDeptId(dept.id);
    setSelectedObjectiveId(obj.id);
    setSelectedObjectiveCode(objCode);
    setSelectedParentTaskId(null);
    setNextAutoCode('');

    const codeTag = `##${dept.short_code || dept.name.replace(/\s+/g, '')}`;
    setText(prev => {
      let base = prev.trim();
      if (prevAuto) {
        const esc = prevAuto.replace(/\./g, '\\.');
        base = base.replace(new RegExp(`(^|\\s)${esc}\\s*`), '$1').trim();
      }
      if (!base.toLowerCase().includes(codeTag.toLowerCase())) {
        base = base ? `${codeTag} ${base}` : codeTag;
      }
      return `${base} `;
    });
    setActiveTrigger(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const selectDeptTaskTarget = (dept: BoardDepartment, obj: ObjectiveNode, taskItem: LinkedTask) => {
    const taskCode = taskItem.code || '';
    const prevAuto = nextAutoCode;
    setSelectedDeptId(dept.id);
    setSelectedObjectiveId(obj.id);
    setSelectedObjectiveCode(taskCode);
    setSelectedParentTaskId(taskItem.id);
    setNextAutoCode('');

    const codeTag = `##${dept.short_code || dept.name.replace(/\s+/g, '')}`;
    setText(prev => {
      let base = prev.trim();
      if (prevAuto) {
        const esc = prevAuto.replace(/\./g, '\\.');
        base = base.replace(new RegExp(`(^|\\s)${esc}\\s*`), '$1').trim();
      }
      if (!base.toLowerCase().includes(codeTag.toLowerCase())) {
        base = base ? `${codeTag} ${base}` : codeTag;
      }
      return `${base} `;
    });
    setActiveTrigger(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const clearSelectedDepartment = () => {
    const prevCode = nextAutoCode;
    setText(prev => {
      let t = prev.replace(/##\S+\s*/g, '').trim();
      if (prevCode) {
        const esc = prevCode.replace(/\./g, '\\.');
        t = t.replace(new RegExp(`(^|\\s)${esc}\\s*`), '$1').trim();
      }
      return t;
    });
    setSelectedDeptId(null);
    setSelectedObjectiveId(null);
    setSelectedObjectiveCode('');
    setNextAutoCode('');
  };

  const createTargetInsideDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDept || !creatingTargetFor || !newTargetTitle.trim() || !boardQuarter) return;
    setCreatingTargetBusy(true);
    setCreatingTargetErr('');
    try {
      await departmentTargetsService.createObjective({
        department_id: selectedDept.id,
        fiscal_year: boardQuarter.fiscal_year,
        quarter_number: boardQuarter.quarter_number,
        parent_id: creatingTargetFor.parentId,
        title: newTargetTitle.trim(),
      });
      setNewTargetTitle('');
      setCreatingTargetFor(null);
      loadDepartmentBoard();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
    } catch (err: any) {
      setCreatingTargetErr(err.message || 'Could not create target');
    } finally {
      setCreatingTargetBusy(false);
    }
  };

  // Replace or insert the typed #/@/~ token with clean formatted tag and record selection
  const selectProject = (project: Project) => {
    setSelectedProjectId(Number(project.id));
    
    // Replace the # or #query with #${project.name}
    const cursorPos = inputRef.current?.selectionStart ?? text.length;
    const textBefore = text.slice(0, cursorPos);
    const textAfter = text.slice(cursorPos);
    const lastHashPos = textBefore.lastIndexOf('#');
    
    let newText = '';
    if (lastHashPos !== -1) {
      const beforeHash = textBefore.slice(0, lastHashPos);
      newText = `${beforeHash}#${project.name} ${textAfter}`.trimStart();
    } else {
      newText = text.trim() ? `${text.trim()} #${project.name} ` : `#${project.name} `;
    }
    setText(newText);
    setActiveTrigger(null);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  };

  const clearSelectedProject = () => {
    if (selectedProject) {
      const escaped = selectedProject.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`#${escaped}\\s*`, 'gi');
      setText(prev => prev.replace(regex, '').trim());
    }
    setSelectedProjectId(null);
    setSelectedParentTaskId(null);
  };

  const selectSubtask = (item: { id: number; title: string; projectId?: number | null; projectName?: string }) => {
    setSelectedParentTaskId(item.id);
    if (item.projectId && !selectedProjectId) {
      setSelectedProjectId(item.projectId);
      const proj = effectiveProjects.find(p => Number(p.id) === item.projectId);
      if (proj && !text.includes(`#${proj.name}`)) {
        setText(prev => `${prev.trim()} #${proj.name} `.trimStart());
      }
    }
    
    // Replace ~ or ~query with ~"${item.title}"
    const cursorPos = inputRef.current?.selectionStart ?? text.length;
    const textBefore = text.slice(0, cursorPos);
    const textAfter = text.slice(cursorPos);
    const lastTildePos = textBefore.lastIndexOf('~');
    
    let newText = '';
    if (lastTildePos !== -1) {
      const beforeTilde = textBefore.slice(0, lastTildePos);
      newText = `${beforeTilde}~"${item.title}" ${textAfter}`.trimStart();
    } else {
      newText = text.trim() ? `${text.trim()} ~"${item.title}" ` : `~"${item.title}" `;
    }
    setText(newText);
    setActiveTrigger(null);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  };

  const clearSelectedSubtask = () => {
    if (selectedParentTask) {
      const escaped = selectedParentTask.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`~"?${escaped}"?\\s*`, 'gi');
      setText(prev => prev.replace(regex, '').trim());
    }
    setSelectedParentTaskId(null);
  };

  const selectAssignee = (user: TeammateUser) => {
    if (!updateMode) setSelectedAssigneeId(user.id);
    
    const cursorPos = inputRef.current?.selectionStart ?? text.length;
    const textBefore = text.slice(0, cursorPos);
    const textAfter = text.slice(cursorPos);
    const lastAtPos = textBefore.lastIndexOf('@');
    
    let newText = '';
    if (lastAtPos !== -1) {
      const beforeAt = textBefore.slice(0, lastAtPos);
      newText = `${beforeAt}@${user.name} ${textAfter}`.trimStart();
    } else {
      newText = text.trim() ? `${text.trim()} @${user.name} ` : `@${user.name} `;
    }
    setText(newText);
    setActiveTrigger(null);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
  };

  const clearSelectedAssignee = () => {
    if (selectedAssignee) {
      const escaped = selectedAssignee.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`@${escaped}\\s*`, 'gi');
      setText(prev => prev.replace(regex, '').trim());
    }
    setSelectedAssigneeId(null);
  };

  // Submit task creation (handles conflict checking & next available slot prompts)
  const handleSubmit = async (overrideStart?: string, overrideEnd?: string, overrideSlot?: string) => {
    if (!overrideStart && !selectedDeptId && BARE_CODE_UPDATE_RE.test(text)) {
      setUpdError('Include a department prefix to run an update command (e.g. TECH-1.1.1.1 done) — task not created.');
      return;
    }
    const isIssueMode = isIssue || text.includes('!');

    let finalProjectId: number | null = selectedProjectId;
    let finalParentTaskId: number | null = selectedParentTaskId;
    let finalAssigneeId: number | undefined = selectedAssigneeId || undefined;

    // 1. Detect typed department tag ##Code (if not explicitly set)
    let finalDeptId: number | null = selectedDeptId;
    if (!finalDeptId) {
      const doubleHashMatch = text.match(/##([^\s~@!]+)/);
      if (doubleHashMatch) {
        const dQuery = doubleHashMatch[1].toLowerCase().trim();
        const foundDept = boardDepts.find(d =>
          (d.short_code && d.short_code.toLowerCase() === dQuery) ||
          d.name.toLowerCase() === dQuery ||
          d.name.toLowerCase().replace(/\s+/g, '') === dQuery ||
          d.name.toLowerCase().startsWith(dQuery)
        );
        if (foundDept) finalDeptId = foundDept.id;
      }
    }

    // 1b. Detect typed project tag #ProjectName (full multi-word or single word, single # only) if not explicitly set
    if (!finalProjectId) {
      const textNoDoubleHash = text.replace(/##\S+/g, '');
      const lowerNoDouble = textNoDoubleHash.toLowerCase();
      const sortedProjects = [...effectiveProjects].sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0));
      const fullProj = sortedProjects.find(
        p => p.name && (lowerNoDouble.includes(`#${p.name.toLowerCase()}`) || lowerNoDouble.includes(`#"${p.name.toLowerCase()}"`))
      );
      if (fullProj) {
        finalProjectId = Number(fullProj.id);
      } else {
        const hashMatch = textNoDoubleHash.match(/#([^\s~@!]+)/);
        if (hashMatch) {
          const pQuery = hashMatch[1].toLowerCase().replace(/['"]/g, '');
          const found = effectiveProjects.find(p =>
            p.name.toLowerCase() === pQuery ||
            p.name.toLowerCase().replace(/\s+/g, '') === pQuery ||
            p.name.toLowerCase().startsWith(pQuery)
          );
          if (found) finalProjectId = Number(found.id);
        }
      }
    }

    // 2. Detect typed subtask tag ~"Subtask Title" or ~Subtask if not explicitly set
    if (!finalParentTaskId) {
      const tildeMatch = text.match(/~"([^"]+)"/) || text.match(/~([^\s#@!]+)/);
      if (tildeMatch) {
        const sQuery = tildeMatch[1].toLowerCase().trim();
        const found = hierarchicalTasks.find(t => 
          t.title.toLowerCase() === sQuery || 
          t.title.toLowerCase().includes(sQuery)
        );
        if (found) {
          finalParentTaskId = Number(found.id);
          if (found.projectId && !finalProjectId) {
            finalProjectId = found.projectId;
          }
        }
      }
    }

    // 3. Detect typed assignee tag @TeammateName (including full names) if not explicitly set
    if (!finalAssigneeId) {
      const lowerText = text.toLowerCase();
      const sortedTeammates = [...effectiveTeammates].sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0));
      const fullMatched = sortedTeammates.find(u => u.name && lowerText.includes(`@${u.name.toLowerCase()}`));
      if (fullMatched) {
        finalAssigneeId = Number(fullMatched.id);
      } else {
        const atMatch = text.match(/@([^\s~#!]+)/);
        if (atMatch) {
          const aQuery = atMatch[1].toLowerCase().trim();
          const found = effectiveTeammates.find(u =>
            u.name.toLowerCase() === aQuery ||
            u.name.toLowerCase().replace(/\s+/g, '') === aQuery ||
            u.name.toLowerCase().startsWith(aQuery)
          );
          if (found) finalAssigneeId = Number(found.id);
        }
      }
    }

    let strippedTagsText = text;
    for (const u of [...effectiveTeammates].sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0))) {
      if (!u.name) continue;
      const esc = u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      strippedTagsText = strippedTagsText.replace(new RegExp(`@"${esc}"(?=\\s|$)|@${esc}(?=\\s|$)`, 'gi'), '');
    }
    const projectNamesToStrip = Array.from(
      new Set(
        [selectedProject?.name, ...effectiveProjects.map(p => p.name)].filter((n): n is string => Boolean(n && n.trim()))
      )
    ).sort((a, b) => b.length - a.length);
    for (const pName of projectNamesToStrip) {
      const esc = pName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      strippedTagsText = strippedTagsText.replace(new RegExp(`#"${esc}"(?=\\s|$)|#${esc}(?=\\s|$)`, 'gi'), '');
    }
    if (nextAutoCode) {
      const escAuto = nextAutoCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      strippedTagsText = strippedTagsText.replace(new RegExp(`(^|\\s)${escAuto}(?=\\s|$)`, 'g'), '$1');
    }
    if (selectedObjectiveCode) {
      const escCode = selectedObjectiveCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      strippedTagsText = strippedTagsText.replace(new RegExp(`(^|\\s)${escCode}(?=\\s|$)`, 'g'), '$1');
    }

    let cleanTitle = strippedTagsText
      .replace(/##\S+/g, '')
      .replace(/#"[^"]+"/g, '')
      .replace(/#\S+/g, '')
      .replace(/~"[^"]+"/g, '')
      .replace(/~\S+/g, '')
      .replace(/@"[^"]+"/g, '')
      .replace(/@\S+/g, '')
      .replace(/^!\s*/, '')
      .replace(/\s+!\s*/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!cleanTitle) {
      if (selectedObjective) {
        cleanTitle = selectedObjective.obj.title;
      } else if (finalDeptId) {
        const dObj = boardDepts.find(d => d.id === finalDeptId);
        cleanTitle = `${dObj?.name || 'Department'} Task`;
      } else if (selectedParentTask) {
        cleanTitle = selectedParentTask.title;
      } else if (finalProjectId) {
        const pObj = effectiveProjects.find(p => Number(p.id) === finalProjectId);
        cleanTitle = `${pObj?.name || 'Project'} Task`;
      } else {
        cleanTitle = 'New Task';
      }
    }

    const hasExplicitSlot = Boolean(overrideStart || (selectedTimeSlot && selectedTimeSlot.includes(' - ')));
    const [defaultStart, defaultEnd] = selectedTimeSlot && selectedTimeSlot.includes(' - ') ? selectedTimeSlot.split(' - ') : ['', ''];
    const startT = overrideStart || defaultStart;
    const endT = overrideEnd || defaultEnd;
    const currentSlot = overrideSlot || selectedTimeSlot || (startT && endT ? `${startT} - ${endT}` : 'Not Set');
    const targetDate = (deadline || today()).slice(0, 10);

    let autoAssignedName = '';

    // If no @ assignee was explicitly chosen, assign to the current user creating the task
    if (!finalAssigneeId) {
      finalAssigneeId = currentUserId ? parseInt(currentUserId, 10) : undefined;
    }

    // Only check slot conflicts when the user chose a time slot
    if (!overrideStart && hasExplicitSlot && startT && endT) {
      const chk = await checkSlotWithBackend(targetDate, startT, endT, finalAssigneeId);
      if (chk.occupied) {
        setConflictPrompt({
          cleanTitle,
          targetDate,
          finalAssigneeId,
          existingTitle: chk.title,
          conflictingType: chk.type,
          currentSlot,
          currentStart: startT,
          currentEnd: endT,
          nextSlot: chk.nextSlot,
          nextStart: chk.nextStart,
          nextEnd: chk.nextEnd,
        });
        return;
      }
    }

    setIsSubmitting(true);
    try {
      let createdIssueId: number | null = null;
      // Sync to Issue Center if created as an issue!
      if (isIssueMode) {
        try {
          const issueRes: any = await issuesService.createIssue({
            title: cleanTitle,
            description: `Reported issue: ${cleanTitle}`,
            priority: 'high',
            category: 'Bug',
            deadline: targetDate,
            project_id: finalProjectId || undefined,
            assigned_user_id: finalAssigneeId || undefined,
          });
          createdIssueId = issueRes?.data?.id || issueRes?.id || null;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('issue:created'));
          }
        } catch (issueErr) {
          console.error('Failed to sync to issue center:', issueErr);
        }
      }

      const finalTitle = isIssueMode && !cleanTitle.startsWith('[Issue]') 
        ? `[Issue] ${cleanTitle}` 
        : cleanTitle;

      // Determine whether ##Department / Objective should create an Objective / Sub-objective directly
      const shouldCreateObjective = Boolean(
        finalDeptId &&
        boardQuarter &&
        !finalParentTaskId &&
        !isIssueMode &&
        (deptItemKind === 'objective' || (deptItemKind === 'auto' && !selectedObjectiveId))
      );

      let targetObjectiveIdForLink: number | null = selectedObjectiveId;
      if (shouldCreateObjective && finalDeptId && boardQuarter) {
        const createdObj = await departmentTargetsService.createObjective({
          department_id: finalDeptId,
          fiscal_year: boardQuarter.fiscal_year,
          quarter_number: boardQuarter.quarter_number,
          parent_id: selectedObjectiveId || null,
          title: finalTitle,
          owner_id: finalAssigneeId || null,
          project_id: finalProjectId || null,
          deadline: targetDate,
        });
        if (createdObj?.id) {
          targetObjectiveIdForLink = createdObj.id;
          if (canPrio && selectedCeoPriority) {
            await departmentTargetsService.updateObjective(createdObj.id, { priority: selectedCeoPriority }).catch(() => {});
          }
        }
      }

      const createdTask: any = await workcenterService.createTask({
        title: finalTitle,
        deadline: targetDate,
        scheduled_date: hasExplicitSlot ? targetDate : undefined,
        scheduled_start_time: hasExplicitSlot && startT ? startT : undefined,
        scheduled_end_time: hasExplicitSlot && endT ? endT : undefined,
        project_id: finalProjectId || undefined,
        parent_id: finalParentTaskId || undefined,
        assigned_to_id: finalAssigneeId,
        priority: isIssueMode ? 'high' : 'medium',
        ...(canPrio && selectedCeoPriority ? { ceo_priority: selectedCeoPriority } : {}),
        source: isIssueMode ? (createdIssueId ? `issue:${createdIssueId}` : 'issue') : undefined,
        is_issue: isIssueMode ? true : undefined,
      } as any);

      // Link to selected or newly created department objective so timing & percentage roll up automatically
      const createdId = createdTask?.id ?? createdTask?.data?.id;
      if (createdId && targetObjectiveIdForLink && !finalParentTaskId) {
        await departmentTargetsService.linkTask(targetObjectiveIdForLink, createdId).catch(() => {});
      }

      if (autoAssignedName) {
        setAutoAssignNotice(`⚠️ Issue auto-assigned to ${autoAssignedName} (${currentSlot})`);
        setTimeout(() => setAutoAssignNotice(null), 5000);
      }

      // Default back to Not Set (Unscheduled) unless the user picks a slot for the next task
      setSelectedTimeSlot('');

      // Reset
      setText('');
      setSelectedProjectId(null);
      setSelectedParentTaskId(null);
      setSelectedAssigneeId(null);
      setSelectedDeptId(null);
      setSelectedObjectiveId(null);
      setSelectedObjectiveCode('');
      setSelectedCeoPriority('');
      setDeptItemKind('auto');
      setNextAutoCode('');
      setIsIssue(false);
      setDeadline(today());
      setActiveTrigger(null);
      setConflictPrompt(null);
      loadDepartmentBoard();
      onTaskCreated?.();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cos:clear-subtask'));
        window.dispatchEvent(new CustomEvent('task:created'));
        window.dispatchEvent(new CustomEvent('cos:changed'));
      }
    } catch (err) {
      console.error('Failed to create task:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveTrigger(null);
        setShowDatePicker(false);
        setShowTimePicker(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div 
      ref={containerRef}
      className={cn(
        "relative w-full border rounded-2xl transition-all normal-case shadow-2xl",
        isDocked 
          ? "bg-background-secondary border-border-subtle hover:border-accent-blue/50 focus-within:border-accent-blue p-2 sm:p-2.5" 
          : "bg-background-secondary border-border-subtle hover:border-accent-blue/40 focus-within:border-accent-blue p-3 sm:p-4 shadow-sm"
      )}
      style={{ backgroundColor: 'var(--bg-secondary)', opacity: 1 }}
    >
      {/* Update mode: what the typed code is and what Enter will do */}
      {updateMode && resolvedItem && currentCmd && !activeTrigger && !conflictPrompt && (
        <CodePreview
          resolved={resolvedItem}
          cmd={currentCmd}
          hints={hintList}
          busy={updBusy}
          error={updError}
          needReason={needReason}
          reason={reasonText}
          onReason={setReasonText}
          onSubmitReason={() => submitUpdate(resolvedItem, currentCmd, reasonText)}
          onCancelReason={() => { setNeedReason(false); inputRef.current?.focus(); }}
          newDate={currentCmd.type === 'move' ? currentCmd.date : null}
          dropUp={dropUp}
        />
      )}
      {!updateMode && codePrefix && codeState.notFound && !activeTrigger && (
        <CodeNotFound code={codePrefix.code} dropUp={dropUp} />
      )}
      {toast && !updateMode && !activeTrigger && (
        <QuickToast message={toast.message} onUndo={toast.undo} onClose={() => setToast(null)} dropUp={dropUp} />
      )}

      {/* Bare-command / lookup error guard banner */}
      {!updateMode && updError && !activeTrigger && (
        <div className="mb-2.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={14} className="shrink-0 text-rose-500" />
            <span className="truncate">{updError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUpdError('')}
            className="text-[10px] font-bold px-1.5 py-0.5 rounded hover:bg-rose-500/15 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Auto-assign Notification Toast */}
      {autoAssignNotice && (
        <div className="mb-2.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-1">
          <AlertCircle size={14} className="shrink-0 text-amber-500" />
          <span className="truncate">{autoAssignNotice}</span>
        </div>
      )}

      {/* Input row */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 w-full min-w-0">
        <span className={cn(
          "rounded-full bg-accent-blue/10 text-accent-blue flex items-center justify-center shrink-0",
          isDocked ? "w-5 h-5 text-xs" : "w-6 h-6 text-sm"
        )}>
          <Plus size={isDocked ? 13 : 15} />
        </span>
        
        <input
          id="global-quick-add-input"
          ref={inputRef}
          type="text"
          value={text}
          onChange={handleInputChange}
          onClick={(e) => checkTriggerAtCursor(text, e.currentTarget.selectionStart || text.length)}
          onKeyUp={(e) => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
              checkTriggerAtCursor(text, e.currentTarget.selectionStart || text.length);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={isDocked ? "Add a task, or type a code like PROD-1.2 done" : "What would you like to achieve today? Use ##dept, #project, ~subtask, @assignee, !issue..."}
          className="min-w-0 flex-1 bg-transparent border-0 outline-none text-[13px] sm:text-[14.5px] placeholder:text-text-secondary/60 text-text-primary"
          disabled={isSubmitting}
        />

        {/* Action Buttons */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {onOpenMeetingModal && (
            <button
              type="button"
              onClick={onOpenMeetingModal}
              title="Schedule a meeting for today"
              style={{ backgroundColor: 'var(--surface-card)' }}
              className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl border border-border-subtle hover:border-accent-blue hover:text-accent-blue text-[11.5px] sm:text-[12px] font-medium text-text-secondary transition-all cursor-pointer bg-surface-card hover:bg-surface-hover shrink-0"
            >
              <Video size={13} className="text-accent-blue shrink-0" />
              <span className="hidden sm:inline">+ Meeting</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleEnter()}
            disabled={!text.trim() || isSubmitting || updBusy}
            className="flex items-center gap-1 px-3 sm:px-3.5 py-1.5 bg-accent-blue hover:bg-accent-blue-hover disabled:opacity-40 disabled:cursor-not-allowed text-white text-[12px] sm:text-[12.5px] font-semibold rounded-xl shadow-sm transition-all cursor-pointer shrink-0"
          >
            {updateMode ? <CornerDownRight size={13} className="shrink-0" /> : <Plus size={13} className="shrink-0" />}
            <span>{updateMode ? (currentCmd?.type === 'open' ? 'Open' : 'Update') : 'Add'}</span>
          </button>
        </div>
      </div>

      {/* Selected Metadata Chips Row - Responsive wrapping without clipping */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 mt-2 sm:mt-2.5 pt-2 sm:pt-2.5 border-t border-border-subtle/50 text-[11px] sm:text-[11.5px] py-0.5 w-full">
        {/* Left Section: Context & Assignment Chips */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Department (##) Chip / Button */}
          {selectedDept ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 font-bold text-xs shadow-xs shrink-0">
              <Building2 size={12} className="stroke-[2.5]" />
              <button
                type="button"
                onClick={() => {
                  setActiveTrigger('department');
                  setTriggerQuery('');
                  setShowDatePicker(false);
                  setShowTimePicker(false);
                }}
                className="flex items-center gap-1 cursor-pointer hover:underline max-w-[210px] truncate"
                title="Click to pick objective, target, task, or create new target under this department"
              >
                <span className="font-mono">##{selectedDept.short_code || selectedDept.name}</span>
                {selectedObjective?.obj?.title && <span className="opacity-85 truncate">· {selectedObjective.obj.title}</span>}
              </button>
              <button
                type="button"
                onClick={() => setDeptItemKind(prev => (prev === 'objective' || (prev === 'auto' && !selectedObjectiveId)) ? 'task' : 'objective')}
                className="px-1.5 py-0.5 rounded-md bg-indigo-600/20 hover:bg-indigo-600/30 text-[10px] font-bold cursor-pointer"
                title="Switch between creating an Objective / Sub-objective vs Task"
              >
                {(deptItemKind === 'objective' || (deptItemKind === 'auto' && !selectedObjectiveId))
                  ? (selectedObjectiveId ? 'Sub-obj' : 'Objective')
                  : 'Task'}
              </button>
              <button
                type="button"
                onClick={clearSelectedDepartment}
                className="hover:text-accent-red ml-0.5 cursor-pointer text-indigo-500/70 hover:text-red-500"
                title="Remove department link"
              >
                <X size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActiveTrigger(activeTrigger === 'department' ? null : 'department');
                setTriggerQuery('');
                setShowDatePicker(false);
                setShowTimePicker(false);
                inputRef.current?.focus();
              }}
              style={activeTrigger === 'department' ? undefined : { backgroundColor: 'var(--surface-card)' }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0",
                activeTrigger === 'department'
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-indigo-500/50"
              )}
              title="Link to a Department objective, target, or task (##PROD, ##BD...)"
            >
              <Building2 size={12} className={activeTrigger === 'department' ? "text-white stroke-[2.5]" : "text-indigo-500 stroke-[2.5]"} />
              <span>Dept (##)</span>
            </button>
          )}

          {/* Project Chip / Button */}
          {selectedProject ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-accent-blue/15 text-accent-blue border border-accent-blue/30 font-bold text-xs shadow-xs shrink-0">
              <Hash size={12} className="stroke-[2.5]" />
              <span className="max-w-[120px] sm:max-w-[150px] truncate">{selectedProject.name}</span>
              <button 
                type="button" 
                onClick={clearSelectedProject} 
                className="hover:text-accent-red ml-0.5 cursor-pointer text-accent-blue/70 hover:text-red-500"
                title="Remove project filter"
              >
                <X size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActiveTrigger(activeTrigger === 'project' ? null : 'project');
                setTriggerQuery('');
                setShowDatePicker(false);
                setShowTimePicker(false);
                inputRef.current?.focus();
              }}
              style={activeTrigger === 'project' ? undefined : { backgroundColor: 'var(--surface-card)' }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0",
                activeTrigger === 'project'
                  ? "bg-accent-blue text-white shadow-xs"
                  : "bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/50"
              )}
            >
              <Hash size={12} className={activeTrigger === 'project' ? "text-white stroke-[2.5]" : "text-accent-blue stroke-[2.5]"} />
              <span>Project (#)</span>
            </button>
          )}

          {/* Parent / Subtask Chip / Button */}
          {selectedParentTask ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 font-bold text-xs shadow-xs shrink-0">
              <CornerDownRight size={12} className="stroke-[2.5]" />
              <span className="max-w-[120px] sm:max-w-[150px] truncate">{selectedParentTask.title}</span>
              <button 
                type="button" 
                onClick={clearSelectedSubtask} 
                className="hover:text-accent-red ml-0.5 cursor-pointer text-purple-500/70 hover:text-red-500"
                title="Remove subtask parent"
              >
                <X size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActiveTrigger(activeTrigger === 'subtask' ? null : 'subtask');
                setTriggerQuery('');
                setShowDatePicker(false);
                setShowTimePicker(false);
                inputRef.current?.focus();
              }}
              style={activeTrigger === 'subtask' ? undefined : { backgroundColor: 'var(--surface-card)' }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0",
                activeTrigger === 'subtask'
                  ? "bg-purple-600 text-white shadow-xs"
                  : "bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-purple-400/50"
              )}
            >
              <CornerDownRight size={12} className={activeTrigger === 'subtask' ? "text-white stroke-[2.5]" : "text-purple-400 stroke-[2.5]"} />
              <span>Subtask (~)</span>
            </button>
          )}

          {/* Assignee Chip / Button */}
          {selectedAssignee ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold text-xs shadow-xs shrink-0">
              <AtSign size={12} className="stroke-[2.5]" />
              <span className="max-w-[110px] sm:max-w-[140px] truncate">{selectedAssignee.name}</span>
              <button 
                type="button" 
                onClick={clearSelectedAssignee} 
                className="hover:text-accent-red ml-0.5 cursor-pointer text-emerald-500/70 hover:text-red-500"
                title="Remove assignee"
              >
                <X size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setActiveTrigger(activeTrigger === 'assignee' ? null : 'assignee');
                setTriggerQuery('');
                setShowDatePicker(false);
                setShowTimePicker(false);
                inputRef.current?.focus();
              }}
              style={activeTrigger === 'assignee' ? undefined : { backgroundColor: 'var(--surface-card)' }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0",
                activeTrigger === 'assignee'
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-emerald-500/50"
              )}
            >
              <UserCheck size={12} className={activeTrigger === 'assignee' ? "text-white stroke-[2.5]" : "text-emerald-500 stroke-[2.5]"} />
              <span><span className="hidden sm:inline">Assigned: </span><span className="underline decoration-dotted">Myself (@)</span></span>
            </button>
          )}

          {/* CEO-only Priority (P1 / P2 / P3) Selector */}
          {canPrio && (
            <div className="inline-flex items-center gap-0.5 rounded-xl border border-border-subtle bg-surface-card p-0.5 shrink-0" title="Set CEO Priority (CEO only)">
              {(['P1', 'P2', 'P3'] as const).map(p => {
                const active = selectedCeoPriority === p;
                const activeCls = p === 'P1'
                  ? 'bg-accent-red text-white'
                  : p === 'P2'
                    ? 'bg-amber-500 text-white'
                    : 'bg-accent-blue text-white';
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSelectedCeoPriority(active ? '' : p)}
                    className={cn(
                      'px-2 py-0.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors',
                      active ? activeCls : 'text-text-secondary hover:text-text-primary'
                    )}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          )}

          {/* Issue Mode Toggle Chip / Button */}
          {isIssue ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold text-xs shadow-xs shrink-0 animate-in fade-in">
              <AlertCircle size={12} className="stroke-[2.5] text-amber-500" />
              <span>Issue (!)</span>
              <button 
                type="button" 
                onClick={() => setIsIssue(false)} 
                className="hover:text-accent-red ml-0.5 cursor-pointer text-text-secondary hover:text-red-500"
                title="Remove Issue flag"
              >
                <X size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsIssue(true);
                inputRef.current?.focus();
              }}
              style={{ backgroundColor: 'var(--surface-card)' }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-amber-500/50 shrink-0"
              title="Flag as Issue (!) - Auto-assigns to free teammate if unassigned"
            >
              <AlertCircle size={12} className="text-amber-500 stroke-[2.5]" />
              <span>Issue (!)</span>
            </button>
          )}
        </div>

        {/* Right Section: Scheduling Chips */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
          {/* Deadline Chip (Defaults to Today) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => { 
                setShowDatePicker(!showDatePicker); 
                setShowTimePicker(false); 
                setActiveTrigger(null);
              }}
              style={showDatePicker ? undefined : { backgroundColor: 'var(--surface-card)' }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0",
                showDatePicker 
                  ? "bg-accent-blue text-white shadow-xs" 
                  : "bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/50"
              )}
            >
              <Calendar size={12} className={showDatePicker ? "text-white" : "text-accent-blue"} />
              <span>{deadline === today() ? 'Today' : deadline}</span>
            </button>

            {showDatePicker && (
              <div 
                className={cn(
                  "absolute right-0 z-[9999] p-2 bg-background-secondary text-text-primary border border-border-subtle rounded-2xl shadow-2xl flex flex-col gap-1 w-48 max-w-[calc(100vw-2rem)] animate-in fade-in duration-100",
                  dropUp ? "bottom-full mb-2 slide-in-from-bottom-2" : "top-full mt-1.5 slide-in-from-top-2"
                )}
                style={{ backgroundColor: 'var(--bg-secondary)', opacity: 1 }}
              >
                <div 
                  className="px-2.5 py-1 text-[10px] uppercase font-bold text-text-secondary border-b border-border-subtle mb-0.5 rounded-lg"
                  style={{ backgroundColor: 'var(--surface-card)' }}
                >
                  Select Due Date
                </div>
                <button
                  type="button"
                  onClick={() => { setDeadline(today()); setShowDatePicker(false); }}
                  style={deadline === today() ? undefined : { backgroundColor: 'var(--surface-card)' }}
                  className={cn(
                    'text-left px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-between',
                    deadline === today()
                      ? 'bg-accent-blue text-white shadow-xs'
                      : 'bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/40'
                  )}
                >
                  <span>☀️ Today</span>
                  {deadline === today() && <span className="text-[9px] font-bold uppercase bg-white/20 px-1.5 py-0.5 rounded">Active</span>}
                </button>
                <button
                  type="button"
                  onClick={() => { 
                    const d = new Date(Date.now() + 86400000); 
                    setDeadline(isoDay(d)); 
                    setShowDatePicker(false); 
                  }}
                  style={deadline === isoDay(new Date(Date.now() + 86400000)) ? undefined : { backgroundColor: 'var(--surface-card)' }}
                  className={cn(
                    'text-left px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-between',
                    deadline === isoDay(new Date(Date.now() + 86400000))
                      ? 'bg-accent-blue text-white shadow-xs'
                      : 'bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/40'
                  )}
                >
                  <span>⏭️ Tomorrow</span>
                </button>
                <button
                  type="button"
                  onClick={() => { 
                    const d = new Date();
                    d.setDate(d.getDate() + ((7 - d.getDay() + 1) % 7 || 7));
                    setDeadline(isoDay(d)); 
                    setShowDatePicker(false); 
                  }}
                  style={{ backgroundColor: 'var(--surface-card)' }}
                  className="text-left px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/40"
                >
                  <span>📅 Next Monday</span>
                </button>
                <div className="pt-1.5 border-t border-border-subtle">
                  <input
                    type="date"
                    value={deadline}
                    onChange={e => { if (e.target.value) { setDeadline(e.target.value); setShowDatePicker(false); } }}
                    style={{ backgroundColor: 'var(--surface-card)' }}
                    className="w-full text-xs p-1.5 bg-surface-card border border-border-subtle rounded-lg text-text-primary font-semibold"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Time Slot Chip */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => { 
                setShowTimePicker(!showTimePicker); 
                setShowDatePicker(false); 
                setActiveTrigger(null);
              }}
              style={showTimePicker ? undefined : { backgroundColor: 'var(--surface-card)' }}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0",
                showTimePicker 
                  ? "bg-accent-blue text-white shadow-xs" 
                  : selectedTimeSlot
                    ? "bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/50"
                    : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30"
              )}
              title="Select schedule time slot (defaults to Not Set / Unscheduled)"
            >
              <Clock size={12} className={showTimePicker ? "text-white" : selectedTimeSlot ? "text-accent-blue" : "text-amber-600 dark:text-amber-400"} />
              <span>{selectedTimeSlot || 'No Time (Unscheduled)'}</span>
            </button>

            {showTimePicker && (
              <div 
                className={cn(
                  "absolute right-0 z-[9999] p-2 bg-background-secondary text-text-primary border border-border-subtle rounded-2xl shadow-2xl flex flex-col gap-1 w-64 max-w-[calc(100vw-2rem)] animate-in fade-in duration-100 max-h-80 overflow-y-auto",
                  dropUp ? "bottom-full mb-2 slide-in-from-bottom-2" : "top-full mt-1.5 slide-in-from-top-2"
                )}
                style={{ backgroundColor: 'var(--bg-secondary)', opacity: 1 }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTimeSlot('');
                    setShowTimePicker(false);
                  }}
                  className={cn(
                    'flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer mb-0.5',
                    !selectedTimeSlot
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  )}
                >
                  <span>Not Set (Unscheduled)</span>
                  <span className="text-[9.5px] font-semibold opacity-90">Default</span>
                </button>
                <div 
                  className="px-2.5 py-1 text-[10px] uppercase font-bold text-text-secondary border-b border-border-subtle mb-0.5 flex items-center justify-between rounded-lg"
                  style={{ backgroundColor: 'var(--surface-card)' }}
                >
                  <span>Busy vs Free (9 AM – 12 AM)</span>
                  <span className="text-[9px] font-normal lowercase text-text-secondary/70">1 hr slots</span>
                </div>
                {[
                  '09:00 - 10:00',
                  '10:00 - 11:00',
                  '11:00 - 12:00',
                  '12:00 - 13:00',
                  '13:00 - 14:00',
                  '14:00 - 15:00',
                  '15:00 - 16:00',
                  '16:00 - 17:00',
                  '17:00 - 18:00',
                  '18:00 - 19:00',
                  '19:00 - 20:00',
                  '20:00 - 21:00',
                  '21:00 - 22:00',
                  '22:00 - 23:00',
                  '23:00 - 00:00',
                ].map(slot => {
                  const [sStr, eStr] = slot.split(' - ');
                  const sH = parseHour(sStr);
                  const eH = eStr === '00:00' ? 24 : parseHour(eStr);
                  const liveMatch = liveBusyBlocks.find(b => {
                    const bs = parseHour(b.start_time);
                    const be = b.end_time === '00:00' || b.end_time === '24:00' ? 24 : parseHour(b.end_time);
                    return sH < be && eH > bs;
                  });
                  const isOcc = Boolean(liveMatch) || isSlotOccupied(sH);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={async () => {
                        const targetDate = (deadline || today()).slice(0, 10);
                        const uid = selectedAssigneeId || (currentUserId ? parseInt(currentUserId, 10) : undefined);
                        const chk = await checkSlotWithBackend(targetDate, sStr, eStr, uid);
                        if (chk.occupied) {
                          setConflictPrompt({
                            cleanTitle: text.trim() || 'New Task',
                            targetDate,
                            finalAssigneeId: uid,
                            existingTitle: chk.title,
                            conflictingType: chk.type,
                            currentSlot: slot,
                            currentStart: sStr,
                            currentEnd: eStr,
                            nextSlot: chk.nextSlot,
                            nextStart: chk.nextStart,
                            nextEnd: chk.nextEnd,
                          });
                          setShowTimePicker(false);
                          return;
                        }
                        setSelectedTimeSlot(slot);
                        setShowTimePicker(false);
                      }}
                      style={selectedTimeSlot === slot ? undefined : { backgroundColor: 'var(--surface-card)' }}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer',
                        selectedTimeSlot === slot
                          ? 'bg-accent-blue text-white shadow-xs'
                          : isOcc
                            ? 'bg-accent-red/10 border border-accent-red/30 text-accent-red hover:bg-accent-red/20'
                            : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                      )}
                      title={liveMatch ? `Busy: ${liveMatch.title}` : isOcc ? 'Busy' : 'Free'}
                    >
                      <span className="font-bold shrink-0">{slot}</span>
                      <span className={cn(
                        "text-[9.5px] font-bold px-1.5 py-0.5 rounded truncate max-w-[110px]",
                        selectedTimeSlot === slot
                          ? "bg-white/20 text-white"
                          : isOcc
                            ? "bg-accent-red/15 text-accent-red"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      )}>
                        {isOcc ? (liveMatch?.title ? `Busy · ${liveMatch.title}` : 'Busy') : 'Free'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AUTOCOMPLETE POPUP DROPDOWN */}
      {activeTrigger && (
        <div 
          ref={dropdownRef}
          className={cn(
            "absolute left-1 right-1 sm:left-2 sm:right-2 z-[9999] bg-white dark:bg-[#121A2A] text-text-primary border border-border-subtle rounded-2xl shadow-2xl overflow-hidden max-h-[55vh] sm:max-h-80 overflow-y-auto animate-in fade-in duration-150",
            dropUp ? "bottom-full mb-2 slide-in-from-bottom-2" : "top-full mt-2 slide-in-from-top-2"
          )}
          style={{ backgroundColor: 'var(--bg-secondary, #FFFFFF)', opacity: 1 }}
        >
          {/* Header indicator */}
          <div 
            className="flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-slate-50 dark:bg-[#1A2332] border-b border-border-subtle text-[10px] sm:text-[11px] font-bold text-text-secondary uppercase tracking-wider"
            style={{ backgroundColor: 'var(--surface-card, #F9FAFB)' }}
          >
            <span className="flex items-center gap-1.5 font-bold text-text-primary truncate">
              {activeTrigger === 'department' && (
                selectedDept
                  ? <>🏢 <span>##{selectedDept.short_code || selectedDept.name} · {selectedDept.name} ({boardQuarter?.short || 'Current'})</span></>
                  : <>🏢 <span>Select Department (##)</span></>
              )}
              {activeTrigger === 'project' && <>📁 <span>Select Project (#)</span></>}
              {activeTrigger === 'subtask' && (
                <>🌳 <span>{selectedProject ? `Subtasks for #${selectedProject.name} (~)` : 'All Available Tasks (~)'}</span></>
              )}
              {activeTrigger === 'assignee' && <>👤 <span>Assign Teammate (@)</span></>}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {activeTrigger === 'department' && selectedDept && (
                <button
                  type="button"
                  onClick={() => { setSelectedDeptId(null); setDeptSearch(''); setCreatingTargetFor(null); }}
                  className="text-[10px] text-accent-blue hover:underline font-bold cursor-pointer normal-case"
                >
                  All Depts
                </button>
              )}
              <span className="text-[9px] sm:text-[10px] lowercase text-text-secondary font-normal">Esc to close</span>
            </div>
          </div>

          {/* DEPARTMENT (##) LIST & TREE EXPLORER */}
          {activeTrigger === 'department' && (
            <div className="p-2 space-y-2">
              {!selectedDept ? (
                filteredDepartments.length === 0 ? (
                  <div className="p-4 text-center text-xs font-semibold text-text-secondary">No matching departments found</div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredDepartments.map((d, idx) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => selectDepartment(d)}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        style={highlightedIndex === idx ? undefined : { backgroundColor: 'var(--surface-card)' }}
                        className={cn(
                          'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left transition-all cursor-pointer gap-2',
                          highlightedIndex === idx
                            ? 'bg-indigo-600 text-white shadow-md'
                            : 'bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-indigo-500/40'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className={cn(
                            'font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md shrink-0',
                            highlightedIndex === idx ? 'bg-white/20 text-white' : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                          )}>
                            ##{d.short_code || d.name.slice(0, 3).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className={cn('font-bold text-xs sm:text-[13px] truncate', highlightedIndex === idx ? 'text-white' : 'text-text-primary')}>
                              {d.name}
                            </div>
                            <div className={cn('text-[10.5px] truncate', highlightedIndex === idx ? 'text-white/80' : 'text-text-secondary')}>
                              {d.hod ? `${d.hod.name} · ` : ''}{d.objectives} {d.objectives === 1 ? 'objective' : 'objectives'} · {d.done}/{d.items} done
                            </div>
                          </div>
                        </div>
                        <ChevronRight size={14} className={highlightedIndex === idx ? 'text-white' : 'text-text-secondary'} />
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-2">
                  {/* Search + Create Objective bar */}
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search size={12} className="absolute left-2.5 top-2 text-text-muted" />
                      <input
                        value={deptSearch}
                        onChange={e => setDeptSearch(e.target.value)}
                        placeholder={`Filter ${selectedDept.name} objectives, targets, tasks...`}
                        className="w-full pl-7 pr-2.5 py-1.5 text-xs rounded-lg border border-border-subtle bg-background-primary text-text-primary outline-none focus:border-indigo-500"
                      />
                    </div>
                    {selectedDept.can_plan && (
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingTargetFor({
                            parentId: null,
                            nextNum: String((selectedDept.objectives_tree?.length || 0) + 1),
                          });
                          setNewTargetTitle('');
                          setCreatingTargetErr('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Plus size={12} /> Objective {(selectedDept.objectives_tree?.length || 0) + 1}
                      </button>
                    )}
                  </div>

                  {/* Inline target/objective creation form */}
                  {creatingTargetFor && (
                    <form onSubmit={createTargetInsideDept} className="p-2 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold px-2 py-1 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 shrink-0">
                          {creatingTargetFor.nextNum}
                        </span>
                        <input
                          autoFocus
                          value={newTargetTitle}
                          onChange={e => setNewTargetTitle(e.target.value)}
                          placeholder={creatingTargetFor.parentId ? `New target ${creatingTargetFor.nextNum}...` : `New objective ${creatingTargetFor.nextNum}...`}
                          className="flex-1 rounded-md border border-border-subtle bg-background-primary px-2 py-1 text-xs text-text-primary outline-none focus:border-indigo-500"
                        />
                        <button
                          type="submit"
                          disabled={creatingTargetBusy || !newTargetTitle.trim()}
                          className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {creatingTargetBusy ? <Loader2 size={11} className="animate-spin" /> : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreatingTargetFor(null)}
                          className="px-1.5 py-1 text-[11px] text-text-secondary cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      {creatingTargetErr && <div className="text-[11px] text-accent-red">{creatingTargetErr}</div>}
                    </form>
                  )}

                  {/* Full hierarchy of Objectives -> Sub-targets -> Tasks -> Subtasks */}
                  <div className="space-y-1.5">
                    {(selectedDept.objectives_tree || []).length === 0 ? (
                      <div className="p-3 text-center text-xs text-text-secondary">
                        No objectives created under {selectedDept.name} yet.
                      </div>
                    ) : (
                      (selectedDept.objectives_tree || []).map((obj, oi) => {
                        const objCode = obj.code || String(oi + 1);
                        const dq = deptSearch.toLowerCase().trim();
                        const renderLinkedTasks = (tasksList: LinkedTask[], depth: number, parentBaseCode: string) =>
                          tasksList.map((tk, ti) => {
                            const tkCode = tk.code || `${parentBaseCode}.${ti + 1}`;
                            const nextSubNum = `${tkCode}.${(tk.subtasks?.length || 0) + 1}`;
                            const matchesTk = !dq || tk.title.toLowerCase().includes(dq) || tkCode.includes(dq) || (tk.description || '').toLowerCase().includes(dq);
                            return (
                              <React.Fragment key={tk.id}>
                                {matchesTk && (
                                  <button
                                    type="button"
                                    onClick={() => selectDeptTaskTarget(selectedDept, obj, tk)}
                                    style={{ paddingLeft: `${depth * 14 + 28}px` }}
                                    className="w-full flex items-center justify-between gap-2 pr-2.5 py-1.5 rounded-lg hover:bg-purple-500/10 text-left text-xs transition-colors cursor-pointer group"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                      <CheckSquare size={12} className={tk.done ? 'text-accent-green shrink-0' : 'text-purple-500 shrink-0'} />
                                      <span className="font-mono text-[10.5px] font-bold px-1.5 py-0.2 rounded bg-purple-500/15 text-purple-600 dark:text-purple-400 shrink-0">
                                        {tkCode}
                                      </span>
                                      <span className={cn('truncate font-medium text-text-primary', tk.done && 'line-through text-text-secondary')}>
                                        {tk.title}
                                      </span>
                                      {(tk.followup_count || 0) > 0 && (
                                        <span className="text-[10px] text-amber-600 dark:text-amber-400 inline-flex items-center gap-0.5 shrink-0">
                                          <MessageSquare size={9} /> {tk.followup_count}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-400 opacity-75 group-hover:opacity-100 shrink-0">
                                      + {nextSubNum}
                                    </span>
                                  </button>
                                )}
                                {tk.subtasks && tk.subtasks.length > 0 && renderLinkedTasks(tk.subtasks, depth + 1, tkCode)}
                              </React.Fragment>
                            );
                          });

                        const objMatches = !dq || obj.title.toLowerCase().includes(dq) || objCode.includes(dq) ||
                          obj.children.some(c => c.title.toLowerCase().includes(dq) || (c.code || '').includes(dq) || c.tasks.some(t => t.title.toLowerCase().includes(dq))) ||
                          obj.tasks.some(t => t.title.toLowerCase().includes(dq));
                        if (!objMatches) return null;

                        const nextObjTaskNum = `${objCode}.${(obj.children.length || 0) + obj.tasks.length + 1}`;
                        const nextChildNum = `${objCode}.${obj.children.length + 1}`;

                        return (
                          <div key={obj.id} className="rounded-xl border border-border-subtle bg-surface-card/70 overflow-hidden">
                            {/* Objective row */}
                            <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-background-primary/60">
                              <button
                                type="button"
                                onClick={() => selectDeptObjectiveTarget(selectedDept, obj)}
                                className="flex items-center gap-2 min-w-0 flex-1 text-left hover:text-accent-blue cursor-pointer"
                              >
                                <span className="font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded bg-accent-blue/15 text-accent-blue shrink-0">
                                  {objCode}
                                </span>
                                <Target size={12} className="text-accent-blue shrink-0" />
                                <span className="font-bold text-xs text-text-primary truncate">{obj.title}</span>
                                <span className="text-[10px] font-mono text-accent-blue opacity-75 shrink-0">+ {nextObjTaskNum}</span>
                              </button>
                              {selectedDept.can_plan && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCreatingTargetFor({ parentId: obj.id, nextNum: nextChildNum });
                                    setNewTargetTitle('');
                                    setCreatingTargetErr('');
                                  }}
                                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline px-1.5 py-0.5 rounded hover:bg-indigo-500/10 shrink-0 cursor-pointer"
                                >
                                  + Target {nextChildNum}
                                </button>
                              )}
                            </div>

                            {/* Direct tasks on Objective */}
                            {obj.tasks.length > 0 && (
                              <div className="border-t border-border-subtle/50 py-1">
                                {renderLinkedTasks(obj.tasks, 0, objCode)}
                              </div>
                            )}

                            {/* Sub-objectives / Targets (1.1, 1.2 ...) */}
                            {obj.children.map((sub, si) => {
                              const subCode = sub.code || `${objCode}.${si + 1}`;
                              const nextTaskUnderSub = `${subCode}.${sub.tasks.length + 1}`;
                              const subMatches = !dq || sub.title.toLowerCase().includes(dq) || subCode.includes(dq) ||
                                obj.title.toLowerCase().includes(dq) || sub.tasks.some(t => t.title.toLowerCase().includes(dq));
                              if (!subMatches) return null;
                              return (
                                <div key={sub.id} className="border-t border-border-subtle/60">
                                  <button
                                    type="button"
                                    onClick={() => selectDeptObjectiveTarget(selectedDept, sub)}
                                    className="w-full flex items-center justify-between gap-2 px-3 py-1.5 pl-6 hover:bg-accent-blue/10 text-left text-xs transition-colors cursor-pointer group"
                                  >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <span className="font-mono text-[11px] font-bold px-1.5 py-0.2 rounded bg-accent-blue/10 text-accent-blue shrink-0">
                                        {subCode}
                                      </span>
                                      <span className="font-semibold text-text-primary truncate">{sub.title}</span>
                                    </div>
                                    <span className="text-[10.5px] font-mono font-bold text-accent-blue opacity-80 group-hover:opacity-100 shrink-0">
                                      + Task {nextTaskUnderSub}
                                    </span>
                                  </button>
                                  {sub.tasks.length > 0 && (
                                    <div className="pb-1">
                                      {renderLinkedTasks(sub.tasks, 1, subCode)}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PROJECT LIST */}
          {activeTrigger === 'project' && (
            <div className="p-2 space-y-1.5">
              {filteredProjects.length === 0 ? (
                <div className="p-4 text-center text-xs font-semibold text-text-secondary">No matching projects found</div>
              ) : (
                filteredProjects.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectProject(p)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    style={highlightedIndex === idx ? undefined : { backgroundColor: 'var(--surface-card)' }}
                    className={cn(
                      'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left transition-all cursor-pointer group gap-2',
                      highlightedIndex === idx 
                        ? 'bg-accent-blue text-white shadow-md' 
                        : 'bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/40'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                      <Hash size={14} className={highlightedIndex === idx ? 'text-white stroke-[2.5]' : 'text-accent-blue stroke-[2.5]'} />
                      <span className={cn("font-bold text-xs sm:text-[13.5px] truncate", highlightedIndex === idx ? "text-white" : "text-text-primary")}>
                        {p.name}
                      </span>
                    </span>
                    <span className={cn(
                      'text-[9px] sm:text-[10px] uppercase font-bold px-2 py-0.5 rounded border shrink-0',
                      highlightedIndex === idx 
                        ? 'bg-white/20 text-white border-transparent' 
                        : 'bg-background-primary text-text-secondary border-border-subtle'
                    )}>
                      {p.status || 'Active'}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* HIERARCHICAL SUBTASK TREE */}
          {activeTrigger === 'subtask' && (
            <div className="p-1.5 sm:p-2 space-y-1.5">
              {filteredSubtasks.length === 0 ? (
                <div className="p-4 text-center text-xs text-text-secondary space-y-1.5">
                  <p className="font-semibold text-text-primary">{selectedProjectId ? `No tasks found under #${selectedProject?.name}.` : 'No tasks available to nest under.'}</p>
                  {selectedProjectId && (
                    <button
                      type="button"
                      onClick={() => { setSelectedProjectId(null); setTriggerQuery(''); }}
                      className="text-accent-blue underline hover:text-accent-blue-hover text-xs font-bold cursor-pointer"
                    >
                      Clear project filter to view all tasks
                    </button>
                  )}
                </div>
              ) : (
                filteredSubtasks.map((t, idx) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectSubtask(t)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    style={{
                      paddingLeft: `${Math.max(8, Math.min(24, t.depth * 8 + 8))}px`,
                      backgroundColor: highlightedIndex === idx ? undefined : 'var(--surface-card)',
                    }}
                    className={cn(
                      'w-full flex flex-col sm:flex-row sm:items-center justify-between p-2.5 sm:px-3.5 sm:py-2.5 rounded-xl text-left transition-all cursor-pointer group gap-1.5',
                      highlightedIndex === idx 
                        ? 'bg-accent-blue text-white shadow-md' 
                        : 'bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/40'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {t.depth > 0 ? (
                        <span className={cn("shrink-0", highlightedIndex === idx ? "text-white" : "text-purple-500 dark:text-purple-400")}>
                          <CornerDownRight size={13} className="stroke-[2.5]" />
                        </span>
                      ) : (
                        <span className={cn("shrink-0", highlightedIndex === idx ? "text-white" : "text-accent-blue")}>
                          <CheckSquare size={14} className="stroke-[2.5]" />
                        </span>
                      )}
                      <span className={cn(
                        "font-bold text-xs sm:text-[13px] line-clamp-2 sm:line-clamp-1 break-words",
                        highlightedIndex === idx ? "text-white" : "text-text-primary"
                      )}>
                        {t.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-5 sm:pl-0 flex-wrap">
                      {t.depth > 0 && (
                        <span className={cn(
                          "text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded border",
                          highlightedIndex === idx 
                            ? "bg-white/20 text-white border-transparent" 
                            : "bg-purple-500/10 text-purple-600 dark:text-purple-300 border-purple-500/20"
                        )}>
                          Subtask
                        </span>
                      )}
                      {t.projectName && (
                        <span className={cn(
                          "text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded max-w-[85px] sm:max-w-[100px] truncate border",
                          highlightedIndex === idx 
                            ? "bg-white/20 text-white border-transparent" 
                            : "bg-accent-blue/10 text-accent-blue border-accent-blue/20"
                        )}>
                          #{t.projectName}
                        </span>
                      )}
                      {t.status && (
                        <span className={cn(
                          "text-[9px] sm:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border",
                          highlightedIndex === idx 
                            ? "bg-white/20 text-white border-transparent" 
                            : t.status === 'completed' || t.status === 'done' 
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" 
                              : "bg-background-primary text-text-secondary border-border-subtle"
                        )}>
                          {t.status}
                        </span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {/* TEAMMATES LIST */}
          {activeTrigger === 'assignee' && (
            <div className="p-2 space-y-1.5">
              {filteredTeammates.length === 0 ? (
                <div className="p-4 text-center text-xs font-semibold text-text-secondary">No teammates found</div>
              ) : (
                filteredTeammates.map((u, idx) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => selectAssignee(u)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    style={highlightedIndex === idx ? undefined : { backgroundColor: 'var(--surface-card)' }}
                    className={cn(
                      'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all cursor-pointer group',
                      highlightedIndex === idx 
                        ? 'bg-accent-blue text-white shadow-md' 
                        : 'bg-surface-card hover:bg-surface-hover text-text-primary border border-border-subtle hover:border-accent-blue/40'
                    )}
                  >
                    {u.avatar ? (
                      <img src={u.avatar} alt={u.name} className="w-6 h-6 rounded-full object-cover shrink-0 ring-1 ring-border-subtle" />
                    ) : (
                      <span className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0',
                        highlightedIndex === idx ? 'bg-white/25 text-white' : 'bg-accent-blue/15 text-accent-blue border border-accent-blue/20'
                      )}>
                        {u.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className={cn("font-bold text-[13px] block truncate", highlightedIndex === idx ? "text-white" : "text-text-primary")}>
                        {u.name}
                      </span>
                      <span className={cn('text-[11px] block truncate font-medium', highlightedIndex === idx ? 'text-white/80' : 'text-text-secondary')}>
                        {u.role || 'Member'} {u.department ? `· ${u.department}` : ''}
                      </span>
                    </div>
                    {String(u.id) === String(currentUserId) && (
                      <span className={cn(
                        'text-[10px] px-2 py-0.5 rounded font-bold uppercase',
                        highlightedIndex === idx ? 'bg-white/20 text-white' : 'bg-accent-blue/15 text-accent-blue'
                      )}>
                        You
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* TIME SLOT CONFLICT / NEXT TIME PROMPT MODAL */}
      {conflictPrompt && isMounted && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-background-secondary border border-border-subtle rounded-2xl p-5 shadow-2xl w-full max-w-md flex flex-col gap-4 animate-in zoom-in-95 duration-150 relative z-[10060]">
            {/* Header with Icon */}
            <div className="flex items-start gap-3">
              <div className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                conflictPrompt.conflictingType === 'meeting'
                  ? "bg-purple-500/15 text-purple-600 dark:text-purple-400"
                  : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              )}>
                {conflictPrompt.conflictingType === 'meeting' ? <Video className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-text-primary">
                  {conflictPrompt.conflictingType === 'meeting' ? 'Meeting Already Scheduled' : 'Time Slot Already Occupied'}
                </h3>
                <p className="text-xs text-text-secondary mt-1">
                  There is already a {conflictPrompt.conflictingType} scheduled from <span className="font-semibold text-text-primary">{conflictPrompt.currentSlot}</span>:
                </p>
                <div className="mt-1.5 p-2 rounded-lg bg-background-primary border border-border-subtle text-xs font-semibold text-text-primary truncate">
                  &ldquo;{conflictPrompt.existingTitle}&rdquo;
                </div>
              </div>
            </div>

            {/* Question */}
            <div className="p-3 bg-accent-blue/10 border border-accent-blue/20 rounded-xl text-xs text-text-primary flex items-start gap-2">
              <span className="text-accent-blue font-bold">💡</span>
              <p>
                Would you like to schedule &ldquo;<span className="font-semibold">{conflictPrompt.cleanTitle}</span>&rdquo; at the next time (<span className="font-bold text-accent-blue">{conflictPrompt.nextSlot}</span>)?
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => setConflictPrompt(null)}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:bg-background-primary transition-colors cursor-pointer text-center"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={async () => {
                  const keepSlot = conflictPrompt.currentSlot;
                  const keepStart = conflictPrompt.currentStart;
                  const keepEnd = conflictPrompt.currentEnd;
                  const pending = conflictPrompt.pendingUpdate;
                  setConflictPrompt(null);
                  if (pending) {
                    await submitUpdate(
                      pending.resolved,
                      { type: 'schedule', date: pending.date, startTime: keepStart, endTime: keepEnd, label: `Schedule ${keepStart} – ${keepEnd}` },
                      undefined,
                      true,
                    );
                    return;
                  }
                  setSelectedTimeSlot(keepSlot);
                  if (text.trim()) {
                    handleSubmit(keepStart, keepEnd, keepSlot);
                  }
                }}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary border border-border-subtle hover:bg-background-primary transition-colors cursor-pointer text-center"
              >
                Keep at {conflictPrompt.currentSlot} (Overlap)
              </button>

              <button
                type="button"
                onClick={async () => {
                  const chosenNextSlot = conflictPrompt.nextSlot;
                  const chosenNextStart = conflictPrompt.nextStart;
                  const chosenNextEnd = conflictPrompt.nextEnd;
                  const pending = conflictPrompt.pendingUpdate;
                  setConflictPrompt(null);
                  if (pending) {
                    await submitUpdate(
                      pending.resolved,
                      { type: 'schedule', date: pending.date, startTime: chosenNextStart, endTime: chosenNextEnd, label: `Schedule ${chosenNextStart} – ${chosenNextEnd}` },
                      undefined,
                      true,
                    );
                    return;
                  }
                  setSelectedTimeSlot(chosenNextSlot);
                  if (text.trim()) {
                    handleSubmit(chosenNextStart, chosenNextEnd, chosenNextSlot);
                  }
                }}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-bold bg-accent-blue hover:bg-accent-blue-hover text-white transition-all shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check size={13} />
                <span>{conflictPrompt.pendingUpdate ? `Update to ${conflictPrompt.nextSlot}` : (text.trim() ? `Add at ${conflictPrompt.nextSlot}` : `Use ${conflictPrompt.nextSlot}`)}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

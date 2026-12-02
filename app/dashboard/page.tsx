'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { 
  Sun, 
  Users, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  TrendingUp, 
  Building2, 
  Target,
  LayoutDashboard,
  CheckCircle2,
  CalendarDays,
  IndianRupee,
  Layers,
  PanelRight,
  Flag,
  MessageSquare,
  Bell,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { cn } from '@/utils/cn';
import { formatISTDate, formatISTTime } from '@/utils/date';
import { DailyCheckinModal } from '@/components/DailyCheckinModal';
import { NewTargetBanners, QuarterHero } from '@/components/QuarterGoalHero';
import { Greeting } from '@/components/dashboard/Greeting';
import { Entry, EntryRow, MyWork, QuickNotes, fromObjective, fromTask, isoDay, today } from '@/components/dashboard/Widgets';
import { DeptCard, Panel, QuarterPills, stripTaskCodePrefix } from '@/components/targets/ui';
import { CompanyTargets } from '@/components/targets/CompanyTargets';
import { MonthlyTargets } from '@/components/targets/MonthlyTargets';
import { RunwayCard } from '@/components/runway/RunwayCard';
import { NextMeeting, UpcomingMeetings } from '@/components/meetings/MeetingWidgets';
import { leftToday, useMyMeetings } from '@/components/meetings/useMyMeetings';
import { ObjectivePanel, TaskPanel } from '@/components/SidePanel';
import { CompleteTaskModal } from '@/components/CompleteTaskModal';
import { workcenterService, WCTask } from '@/services/workcenter';
import { issuesService } from '@/services/issues';
import { tasksService } from '@/services/tasks';
import { meetingsService } from '@/services/meetings';
import { projectsService } from '@/services/projects';
import { usersService } from '@/services/users';
import { departmentTargetsService, QuarterOverview, TaskLinkInfo } from '@/services/departmentTargets';
import { prioritiesService, PriorityItem } from '@/services/timeline';
import { PriorityPicker, canSetPriority } from '@/components/timeline/PriorityChip';
import { CodeChip } from '@/components/timeline/CodeChip';
import { Meeting, Project, Task } from '@/types';

// Dashboard Components
import { TeammateUser } from '@/components/dashboard/QuickAddTaskInput';
import { QuickAddMeetingModal } from '@/components/dashboard/QuickAddMeetingModal';
import { MyDayView } from '@/components/dashboard/MyDayView';
import { SmartSuggestionsDrawer } from '@/components/dashboard/SmartSuggestionsDrawer';
import { CeoTeamPulse } from '@/components/dashboard/CeoTeamPulse';
import { PlanMyDayModal } from '@/components/dashboard/PlanMyDayModal';

export default function DashboardPage() {
  const { userProfile, issues, searchQuery, inspectMode, setInspectMode } = useStore();
  const isDirector = ['ceo', 'super_admin'].includes((userProfile?.role || '').toLowerCase()) || Number(userProfile?.id) === 1;
  const isCeo = canSetPriority(userProfile);
  const me = String(userProfile?.id || '');
  const myName = userProfile?.name || 'Executive';
  const [expandedPriorityKey, setExpandedPriorityKey] = useState<string | null>(null);
  const [expandedPriorityDetail, setExpandedPriorityDetail] = useState<any | null>(null);
  const [priorityScope, setPriorityScope] = useState<'mine' | 'team' | 'objectives'>('mine');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'scheduled' | 'unscheduled' | 'stale3d'>('all');
  const [priorityWeekOffset, setPriorityWeekOffset] = useState<number>(0);
  const [pinnedKeys, setPinnedKeys] = useState<string[]>([]);
  const [ceoPinnedKeys, setCeoPinnedKeys] = useState<string[]>([]);
  const [canPinForCeo, setCanPinForCeo] = useState<boolean>(false);
  const [pinDelegates, setPinDelegates] = useState<number[]>([]);
  const [showDelegateMenu, setShowDelegateMenu] = useState(false);
  const [expandedObjParents, setExpandedObjParents] = useState<Record<number, boolean>>({});
  const [remindersMap, setRemindersMap] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem('cos_reminders_map') || '{}'); } catch { return {}; }
  });
  const [openReminderKey, setOpenReminderKey] = useState<string | null>(null);
  const [customRemDays, setCustomRemDays] = useState<string>('');
  const scopeInitRef = React.useRef(false);
  useEffect(() => {
    if (isDirector && !scopeInitRef.current) {
      scopeInitRef.current = true;
      setPriorityScope('team');
    }
  }, [isDirector]);

  // State
  const [overview, setOverview] = useState<QuarterOverview | null>(null);
  const [ceoPriorities, setCeoPriorities] = useState<PriorityItem[]>([]);
  const [tasks, setTasks] = useState<WCTask[]>([]);
  const [plannerTasks, setPlannerTasks] = useState<Task[]>([]);
  const [objectives, setObjectives] = useState<Entry[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [teammates, setTeammates] = useState<TeammateUser[]>([]);
  const [taskLinksMap, setTaskLinksMap] = useState<Record<string, TaskLinkInfo>>({});
  
  // CEO View Mode: 'focus' (My Day) vs 'pulse' (Team Pulse)
  const [viewMode, setViewMode] = useState<'focus' | 'pulse'>('focus');
  const [pulsePriorityFilter, setPulsePriorityFilter] = useState<'all' | 'any_ceo' | 'P1' | 'P2' | 'P3'>('all');
  const [pulseSearchQuery, setPulseSearchQuery] = useState<string>('');

  const openInTeamPulse = useCallback((prio?: 'P1' | 'P2' | 'P3' | null, codeQuery?: string) => {
    setPulsePriorityFilter(prio || 'any_ceo');
    setPulseSearchQuery(codeQuery || '');
    setViewMode('pulse');
  }, []);

  // Modals & Panels
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);
  const [planMyDayOpen, setPlanMyDayOpen] = useState(false);
  const [planPriorityTarget, setPlanPriorityTarget] = useState<PriorityItem | null>(null);
  const [myDayAgendaFilter, setMyDayAgendaFilter] = useState<'today' | 'scheduled' | 'all'>('today');
  const [panel, setPanel] = useState<{ kind: 'task'; task: WCTask } | { kind: 'objective'; id: number } | null>(null);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [completing, setCompleting] = useState<number | null>(null);
  const [extended, setExtended] = useState('');
  const [prefillAssignee, setPrefillAssignee] = useState<TeammateUser | null>(null);

  // Strategic performance collapsible drawer & tabs
  const [strategicOpen, setStrategicOpen] = useState(false);
  const [strategicTab, setStrategicTab] = useState<'targets' | 'departments' | 'runway'>('targets');

  // Data Loading (preserve previous state on transient network errors so priorities never disappear suddenly)
  const loadOverview = useCallback(() => { 
    departmentTargetsService.overview().then(setOverview).catch(() => {}); 
  }, []);

  const loadCeoPriorities = useCallback(() => {
    prioritiesService.mine().then(r => { if (r && Array.isArray(r.items)) setCeoPriorities(r.items); }).catch(() => {});
    prioritiesService.getPins().then(p => {
      if (!p) return;
      setPinnedKeys(p.my_pins || []);
      setCeoPinnedKeys(p.ceo_pins || []);
      setCanPinForCeo(Boolean(p.can_pin_for_ceo));
      setPinDelegates(p.delegates || []);
    }).catch(() => {});
  }, []);

  const loadTasks = useCallback(() => {
    workcenterService.getTasks({ page_size: 500 })
      .then((allRes) => {
        const list = allRes?.tasks || [];
        if (me && (allRes?.total || list.length) > 500) {
          return workcenterService.getTasks({ assignee_id: Number(me), page_size: 500 }).then((myRes) => {
            const merged = new Map<number, WCTask>();
            for (const t of list) merged.set(Number(t.id), t);
            for (const t of (myRes?.tasks || [])) if (!merged.has(Number(t.id))) merged.set(Number(t.id), t);
            setTasks(Array.from(merged.values()));
          });
        }
        setTasks(list);
      })
      .catch(() => setTasks([]));
  }, [me]);

  const patchTaskInState = useCallback((taskId: number, patch: Partial<WCTask>) => {
    const patchNode = <T extends { id: number; subtasks?: any[] }>(t: T): T => {
      const updated = Number(t.id) === Number(taskId) ? ({ ...t, ...patch } as T) : t;
      if (Array.isArray(updated.subtasks) && updated.subtasks.length > 0) {
        return { ...updated, subtasks: updated.subtasks.map(patchNode) };
      }
      return updated;
    };
    setTasks(prev => prev.map(patchNode));
    setPlannerTasks(prev => prev.map(pt => {
      if (Number(pt.id) !== Number(taskId)) return pt;
      return {
        ...pt,
        ...(patch.status !== undefined ? { status: patch.status as any } : {}),
        ...(patch.deadline !== undefined ? { dueDate: patch.deadline || '' } : {}),
        ...(patch.scheduled_date !== undefined ? { scheduledDate: patch.scheduled_date || undefined } : {}),
        ...(patch.scheduled_start_time !== undefined ? { scheduledStartTime: patch.scheduled_start_time || undefined } : {}),
        ...(patch.scheduled_end_time !== undefined ? { scheduledEndTime: patch.scheduled_end_time || undefined } : {}),
        ...(patch.actual_completion_date !== undefined ? { actual_completion_date: patch.actual_completion_date || undefined } : {}),
        ...(patch.extended_time !== undefined ? { extended_time: patch.extended_time ?? undefined } : {}),
        ...(patch.ceo_priority !== undefined ? { ceo_priority: patch.ceo_priority } : {}),
      };
    }));
  }, []);

  const loadPlannerTasks = useCallback(() => {
    tasksService.getTasks().then(setPlannerTasks).catch(() => setPlannerTasks([]));
  }, []);

  const loadMeetings = useCallback(() => {
    meetingsService.getMeetings().then(m => setMeetings(m || [])).catch(() => {});
  }, []);

  const loadProjects = useCallback(() => {
    projectsService.getProjects().then(p => setProjects(p || [])).catch(() => {});
  }, []);

  const loadTeammates = useCallback(() => {
    usersService.getUsers().then(users => {
      setTeammates(users.map(u => ({
        id: Number(u.id),
        name: u.name,
        avatar: u.avatar,
        role: u.role,
        department: u.department
      })));
    }).catch(() => {});
  }, []);

  const loadObjectives = useCallback(() => {
    const start = isoDay(new Date(Date.now() - 120 * 86400000)), end = isoDay(new Date(Date.now() + 120 * 86400000));
    departmentTargetsService.deadlines(start, end, isDirector).then(items => setObjectives(items.map(fromObjective))).catch(() => setObjectives([]));
  }, [isDirector]);

  useEffect(() => {
    loadOverview(); 
    loadCeoPriorities();
    loadTasks(); 
    loadPlannerTasks();
    loadMeetings();
    loadProjects();
    loadTeammates();
  }, [me, loadOverview, loadCeoPriorities, loadTasks, loadPlannerTasks, loadMeetings, loadProjects, loadTeammates]);

  useEffect(() => { 
    loadObjectives(); 
  }, [loadObjectives]);

  const refreshTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshAll = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      loadOverview();
      loadCeoPriorities();
      loadTasks();
      loadPlannerTasks();
      loadMeetings();
      loadObjectives();
    }, 180);
  }, [loadOverview, loadCeoPriorities, loadTasks, loadPlannerTasks, loadMeetings, loadObjectives]);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleRefresh = () => {
      refreshAll();
    };
    window.addEventListener('task:created', handleRefresh);
    window.addEventListener('issue:updated', handleRefresh);
    window.addEventListener('issue:created', handleRefresh);
    window.addEventListener('objective:updated', handleRefresh);
    window.addEventListener('cos:changed', handleRefresh);
    window.addEventListener('app:refresh', handleRefresh);
    return () => {
      window.removeEventListener('task:created', handleRefresh);
      window.removeEventListener('issue:updated', handleRefresh);
      window.removeEventListener('issue:created', handleRefresh);
      window.removeEventListener('objective:updated', handleRefresh);
      window.removeEventListener('cos:changed', handleRefresh);
      window.removeEventListener('app:refresh', handleRefresh);
    };
  }, [loadOverview, loadCeoPriorities, loadTasks, loadPlannerTasks, loadMeetings, loadObjectives]);

  // Open Complete Task modal with Extended Time options
  const handleTaskComplete = (taskId: number) => {
    setExtended('');
    setCompleting(taskId);
  };

  // CEO Assign Task handler: switch to Focus mode and prefill assignee in quick add
  const handleAssignToTeammate = (user: TeammateUser) => {
    setPrefillAssignee(user);
    setViewMode('focus');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Flatten tasks and subtasks into a unified structure so subtasks created under parents reflect everywhere!
  const allFlattenedTasks = useMemo(() => {
    const map = new Map<number, WCTask>();

    const getProjectName = (projId?: number | null, fallbackName?: string | null) => {
      if (fallbackName) return fallbackName;
      if (!projId) return null;
      const found = projects.find(p => Number(p.id) === Number(projId));
      return found?.name || null;
    };

    const getAssigneeName = (uid?: number | null, fallbackName?: string | null) => {
      if (fallbackName) return fallbackName;
      if (!uid) return null;
      const found = teammates.find(u => Number(u.id) === Number(uid));
      return found?.name || null;
    };

    const traverseWCTask = (t: any, parentTitle?: string, parentProjId?: number | null, parentProjName?: string | null) => {
      if (!t || !t.id) return;
      const idNum = Number(t.id);
      const projId = t.project_id || parentProjId || null;
      const projName = getProjectName(projId, t.project_name || parentProjName);
      const assName = getAssigneeName(t.assigned_to_id, t.assigned_to_name);

      if (!map.has(idNum)) {
        map.set(idNum, {
          ...t,
          id: idNum,
          project_id: projId,
          project_name: projName,
          parent_title: t.parent_title || parentTitle || null,
          assigned_to_name: assName,
          deadline: t.deadline || t.scheduled_date || null,
          scheduled_date: t.scheduled_date || t.scheduledDate || null,
          scheduled_start_time: t.scheduled_start_time || t.scheduledStartTime || t.start_time || null,
          scheduled_end_time: t.scheduled_end_time || t.scheduledEndTime || t.end_time || null,
        });
      }
      if (t.subtasks && Array.isArray(t.subtasks)) {
        t.subtasks.forEach((st: any) => {
          traverseWCTask({
            ...st,
            project_id: st.project_id || projId,
            project_name: st.project_name || projName,
            deadline: st.deadline || t.deadline,
            scheduled_date: st.scheduled_date || t.scheduled_date,
            scheduled_start_time: st.scheduled_start_time || t.scheduled_start_time,
            scheduled_end_time: st.scheduled_end_time || t.scheduled_end_time,
          }, t.title, projId, projName);
        });
      }
    };

    tasks.forEach(root => traverseWCTask(root));

    // Also incorporate plannerTasks to guarantee 100% coverage across flat & hierarchical tasks
    // Keep standalone issues separate from Task.id map so Issue IDs never collide with Task IDs
    const existingIssueTitles = new Set<string>();
    const existingIssueIds = new Set<number>();
    map.forEach(t => {
      const src = (t as any).source;
      if (typeof src === 'string' && src.startsWith('issue:')) {
        const iid = parseInt(src.split(':')[1], 10);
        if (!isNaN(iid)) existingIssueIds.add(iid);
      }
      if (t.title) existingIssueTitles.add(t.title.replace(/^\[Issue\]\s*/i, '').trim().toLowerCase());
    });

    if (plannerTasks && Array.isArray(plannerTasks)) {
      plannerTasks.forEach((pt: any) => {
        if (!pt || !pt.id) return;
        const isStandaloneIssue = Boolean(pt.is_issue || pt.source === 'issue');
        const idNum = Number(pt.id);
        const pId = pt.projectId ? Number(pt.projectId) : (pt.project_id ? Number(pt.project_id) : null);
        const pName = getProjectName(pId, pt.project_name);
        const assId = pt.assignedTo?.id ? Number(pt.assignedTo.id) : (pt.assigneeId ? Number(pt.assigneeId) : null);
        const assName = pt.assignedTo?.name || getAssigneeName(assId, null);

        if (isStandaloneIssue) {
          const clean = String(pt.title || '').replace(/^\[Issue\]\s*/i, '').trim().toLowerCase();
          if (existingIssueIds.has(idNum) || existingIssueTitles.has(clean)) return;
          const synId = -Math.abs(idNum);
          if (!map.has(synId)) {
            map.set(synId, {
              id: synId,
              issue_id: idNum,
              is_issue: true,
              source: 'issue',
              title: pt.title || 'Untitled Issue',
              description: pt.description || null,
              status: pt.status || 'todo',
              priority: pt.priority || 'medium',
              deadline: pt.dueDate || pt.deadline || pt.scheduledDate || null,
              scheduled_date: pt.scheduledDate || pt.scheduled_date || null,
              scheduled_start_time: pt.scheduledStartTime || pt.scheduled_start_time || pt.start_time || null,
              scheduled_end_time: pt.scheduledEndTime || pt.scheduled_end_time || pt.end_time || null,
              start_date: pt.start_date || null,
              estimated_hours: pt.extended_time || null,
              progress: 0,
              assigned_to_id: assId,
              assigned_to_name: assName,
              assigned_to_avatar: pt.assignedTo?.avatar || null,
              assigned_by_id: null,
              assigned_by_name: null,
              reviewer_id: null,
              reviewer_name: null,
              project_id: pId,
              project_name: pName,
              parent_id: null,
              quarter_id: null,
              meeting_id: null,
              subtasks: [],
              created_at: pt.createdAt || null,
            } as any);
          }
          return;
        }

        if (!map.has(idNum)) {
          map.set(idNum, {
            id: idNum,
            title: pt.title || 'Untitled',
            description: pt.description || null,
            status: pt.status || 'todo',
            priority: pt.priority || 'medium',
            deadline: pt.dueDate || pt.deadline || pt.scheduledDate || null,
            scheduled_date: pt.scheduledDate || pt.scheduled_date || null,
            scheduled_start_time: pt.scheduledStartTime || pt.scheduled_start_time || pt.start_time || null,
            scheduled_end_time: pt.scheduledEndTime || pt.scheduled_end_time || pt.end_time || null,
            start_date: pt.start_date || null,
            estimated_hours: pt.extended_time || null,
            progress: 0,
            assigned_to_id: assId,
            assigned_to_name: assName,
            assigned_to_avatar: pt.assignedTo?.avatar || null,
            assigned_by_id: null,
            assigned_by_name: null,
            reviewer_id: null,
            reviewer_name: null,
            project_id: pId,
            project_name: pName,
            parent_id: pt.parentId ? Number(pt.parentId) : null,
            quarter_id: null,
            meeting_id: pt.meetingId ? Number(pt.meetingId) : null,
            subtasks: [],
            created_at: pt.createdAt || null
          });
        } else {
          const existing = map.get(idNum)!;
          if (pName && !existing.project_name) existing.project_name = pName;
          if (assName && !existing.assigned_to_name) existing.assigned_to_name = assName;
          if (pt.scheduledDate && !existing.scheduled_date) existing.scheduled_date = pt.scheduledDate;
          if (pt.dueDate && !existing.deadline) existing.deadline = pt.dueDate;
          const sTime = pt.scheduledStartTime || pt.scheduled_start_time || pt.start_time;
          const eTime = pt.scheduledEndTime || pt.scheduled_end_time || pt.end_time;
          if (sTime && !existing.scheduled_start_time) existing.scheduled_start_time = sTime;
          if (eTime && !existing.scheduled_end_time) existing.scheduled_end_time = eTime;
        }
      });
    }

    // Second pass to resolve parent_title for any subtask that didn't have it
    map.forEach(item => {
      if (item.parent_id && !item.parent_title) {
        const parent = map.get(Number(item.parent_id));
        if (parent) {
          item.parent_title = parent.title;
          if (!item.project_id && parent.project_id) {
            item.project_id = parent.project_id;
            item.project_name = parent.project_name;
          }
        }
      }
    });

    return Array.from(map.values());
  }, [tasks, plannerTasks, projects, teammates]);

  const now = today();
  const isTaskDone = (status?: string) => ['completed', 'done', 'resolved', 'closed'].includes(String(status || '').toLowerCase());
  const getTaskDueDate = (t: any): string | null => {
    const raw = t.deadline || t.scheduled_date || null;
    return raw ? raw.slice(0, 10) : null;
  };

  // Global Topbar Search Filter across Overview (department, assigned person, date, or title)
  const qLower = (searchQuery || '').trim().toLowerCase();
  const searchedTasks = useMemo(() => {
    if (!qLower) return allFlattenedTasks;
    return allFlattenedTasks.filter(t => {
      const hay = [
        t.title,
        t.description,
        t.project_name,
        t.assigned_to_name,
        t.assigned_by_name,
        t.deadline,
        t.scheduled_date,
        t.parent_title,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(qLower);
    });
  }, [allFlattenedTasks, qLower]);

  // Fast lookup map of all tasks & objective nodes for schedule/completion enrichment
  const taskByIdMap = useMemo(() => {
    const m = new Map<number, WCTask>();
    for (const t of allFlattenedTasks) m.set(Number(t.id), t);
    return m;
  }, [allFlattenedTasks]);

  const resolveScheduleInfo = useCallback(
    (kind: 'objective' | 'task', id: number, objectiveNode?: any, directTask?: WCTask) => {
      const schedules: Array<{ user: string; date: string; start?: string | null; end?: string | null }> = [];
      const seen = new Set<string>();
      const pushSched = (user: string, date?: string | null, start?: string | null, end?: string | null) => {
        if (!date && !start) return;
        const d = (date || now).slice(0, 10);
        const key = `${user}|${d}|${start || ''}|${end || ''}`;
        if (seen.has(key)) return;
        seen.add(key);
        schedules.push({ user: user || 'Unassigned', date: d, start, end });
      };

      if (kind === 'task') {
        const t = directTask || taskByIdMap.get(Number(id));
        const done = Boolean(t && isTaskDone(t.status));
        if (t && (t.scheduled_date || t.scheduled_start_time)) {
          pushSched(t.assigned_to_name || 'Unassigned', t.scheduled_date, t.scheduled_start_time, t.scheduled_end_time);
        }
        return {
          isCompleted: done,
          completedDate: t?.actual_completion_date || null,
          schedules,
        };
      }

      const objDone = Boolean(
        objectiveNode && (objectiveNode.status === 'done' || Number(objectiveNode.progress || 0) >= 100)
      );
      if (objectiveNode) {
        const collectObjTasks = (node: any) => {
          for (const ot of node.tasks || []) {
            if (!ot || !ot.id) continue;
            const wc = taskByIdMap.get(Number(ot.id));
            if (wc && (wc.scheduled_date || wc.scheduled_start_time)) {
              pushSched(
                wc.assigned_to_name || ot.assignee?.name || 'Unassigned',
                wc.scheduled_date,
                wc.scheduled_start_time,
                wc.scheduled_end_time
              );
            }
          }
          for (const child of node.children || []) collectObjTasks(child);
        };
        collectObjTasks(objectiveNode);
      }

      schedules.sort((a, b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || ''));
      return {
        isCompleted: objDone,
        completedDate: null as string | null,
        schedules,
      };
    },
    [taskByIdMap, now]
  );

  // Priorities (ONLY CEO-assigned P1, P2, P3 on objectives, sub-objectives, or tasks; never auto-generated)
  const prioritiesList = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const showAllTeam = isDirector && priorityScope === 'team';

    // Index overview objectives & tasks so we can enrich drawer/dropdown details
    const objNodeById = new Map<number, { node: any; deptName: string }>();
    const walkOv = (node: any, deptName: string) => {
      if (!node || !node.id) return;
      objNodeById.set(Number(node.id), { node, deptName });
      if (Array.isArray(node.children)) node.children.forEach((c: any) => walkOv(c, deptName));
    };
    for (const dept of overview?.departments || []) {
      for (const obj of dept.objectives_tree || []) walkOv(obj, dept.name);
    }

    const items: Array<{
      key: string;
      pLabel: 'P1' | 'P2' | 'P3';
      rank: number;
      kind: 'objective' | 'task';
      id: number;
      code?: string;
      title: string;
      departmentName: string;
      ownerName: string;
      date: string | null;
      status: string;
      updatesCount: number;
      objectiveTitle?: string;
      task?: WCTask;
      objectiveNode?: any;
      rawItem?: PriorityItem;
      isCompleted: boolean;
      schedules: Array<{ user: string; date: string; start?: string | null; end?: string | null }>;
    }> = [];
    const seenKeys = new Set<string>();

    for (const pi of ceoPriorities || []) {
      if (!PRIO_RANK[pi.priority]) continue;
      const isTask = pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0);
      const itemId = isTask ? Number(pi.task_id) : Number(pi.objective_id);
      const key = isTask ? `task-${itemId}` : `obj-${itemId}`;
      if (seenKeys.has(key)) continue;

      const ov = !isTask ? objNodeById.get(itemId) : undefined;
      const wcTask = isTask ? taskByIdMap.get(itemId) : undefined;
      const schedInfo = resolveScheduleInfo(isTask ? 'task' : 'objective', itemId, ov?.node, wcTask);

      // Show user's own priorities by default (CEO can toggle "All Priorities" to see everyone's)
      if (isDirector && !showAllTeam) {
        const ownedByMe = pi.owner?.id != null && String(pi.owner.id) === me;
        const hasMyTask = isTask
          ? Boolean(wcTask && String(wcTask.assigned_to_id) === me)
          : Boolean(
              ov?.node && (
                (ov.node.tasks || []).some((t: any) => !t.done && String(t.assignee?.id) === me) ||
                (ov.node.children || []).some((c: any) =>
                  c.status !== 'done' && (
                    String(c.owner?.id) === me || (c.tasks || []).some((t: any) => !t.done && String(t.assignee?.id) === me)
                  )
                )
              )
            );
        if (!ownedByMe && !hasMyTask) continue;
      }

      seenKeys.add(key);
      const code = pi.full_code || ov?.node?.full_code || (isTask ? taskLinksMap[String(itemId)]?.full_code : undefined);
      items.push({
        key,
        pLabel: pi.priority,
        rank: PRIO_RANK[pi.priority],
        kind: isTask ? 'task' : 'objective',
        id: itemId,
        code,
        title: isTask ? stripTaskCodePrefix(pi.title, pi.full_code) : (pi.full_code && !pi.title.startsWith(pi.full_code) ? `${pi.full_code} ${pi.title}` : pi.title),
        departmentName: pi.department?.name || ov?.deptName || 'General',
        ownerName: pi.owner?.name || 'Unassigned',
        date: pi.deadline ? String(pi.deadline).slice(0, 10) : null,
        status: pi.status,
        updatesCount: isTask ? (wcTask?.comments_count ?? 0) : (ov?.node?.update_count ?? (ov?.node?.updates?.length || 0)),
        objectiveTitle: pi.parent_title ? `Under ${pi.parent_code ? `${pi.parent_code} ` : ''}${pi.parent_title}` : undefined,
        task: wcTask,
        objectiveNode: ov?.node,
        rawItem: pi,
        isCompleted: schedInfo.isCompleted || pi.status === 'done' || pi.status === 'completed',
        schedules: schedInfo.schedules,
      });
    }

    // In CEO "All Priorities" view, keep completed P1/P2/P3 objectives & tasks visible as "Already Completed" instead of vanishing
    if (showAllTeam) {
      objNodeById.forEach(({ node, deptName }, objId) => {
        const rawP = String(node.priority || '').trim().toUpperCase();
        if (!PRIO_RANK[rawP]) return;
        const key = `obj-${objId}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        const schedInfo = resolveScheduleInfo('objective', objId, node);
        items.push({
          key,
          pLabel: rawP as 'P1' | 'P2' | 'P3',
          rank: PRIO_RANK[rawP],
          kind: 'objective',
          id: objId,
          code: node.full_code || node.code || undefined,
          title: node.full_code && !String(node.title || '').startsWith(node.full_code) ? `${node.full_code} ${node.title}` : node.title,
          departmentName: deptName || 'General',
          ownerName: node.owner?.name || 'Unassigned',
          date: node.deadline ? String(node.deadline).slice(0, 10) : null,
          status: node.status || 'done',
          updatesCount: Number(node.update_count ?? (node.updates?.length || 0)),
          objectiveNode: node,
          isCompleted: schedInfo.isCompleted || node.status === 'done' || Number(node.progress || 0) >= 100,
          schedules: schedInfo.schedules,
        });
      });

      for (const wcTask of allFlattenedTasks) {
        const rawP = String((wcTask as any).ceo_priority || '').trim().toUpperCase();
        if (!PRIO_RANK[rawP]) continue;
        const tid = Number(wcTask.id);
        const key = `task-${tid}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const schedInfo = resolveScheduleInfo('task', tid, undefined, wcTask);
        const link = taskLinksMap[String(tid)];
        items.push({
          key,
          pLabel: rawP as 'P1' | 'P2' | 'P3',
          rank: PRIO_RANK[rawP],
          kind: 'task',
          id: tid,
          code: link?.full_code,
          title: stripTaskCodePrefix(wcTask.title, link?.full_code),
          departmentName: link?.department?.name || wcTask.project_name || 'Task Center',
          ownerName: wcTask.assigned_to_name || 'Unassigned',
          date: wcTask.deadline ? String(wcTask.deadline).slice(0, 10) : (wcTask.scheduled_date ? String(wcTask.scheduled_date).slice(0, 10) : null),
          status: wcTask.status || 'completed',
          updatesCount: wcTask.comments_count ?? 0,
          objectiveTitle: link?.title ? `Under ${link.full_code ? `${link.full_code} ` : ''}${link.title}` : undefined,
          task: wcTask,
          isCompleted: schedInfo.isCompleted,
          schedules: schedInfo.schedules,
        });
      }
    }

    items.sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
      if (a.rank !== b.rank) return a.rank - b.rank;
      const da = a.date || '9999-12-31';
      const db = b.date || '9999-12-31';
      if (da !== db) return da.localeCompare(db);
      return a.kind === 'objective' && b.kind !== 'objective' ? -1 : 1;
    });

    return !qLower
      ? items
      : items.filter(it =>
          `${it.pLabel} ${it.code || ''} ${it.title} ${it.departmentName} ${it.ownerName} ${it.objectiveTitle || ''} ${it.date || ''} ${it.schedules.map(s => s.user).join(' ')}`.toLowerCase().includes(qLower)
        );
  }, [ceoPriorities, overview, allFlattenedTasks, taskByIdMap, taskLinksMap, resolveScheduleInfo, isDirector, priorityScope, me, qLower]);

  // All company objectives & sub-objectives across every department (for CEO/Director inspection & priority editing)
  const allCompanyObjectives = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const out: Array<{
      id: number;
      departmentId: number;
      departmentName: string;
      code: string;
      title: string;
      priority: 'P1' | 'P2' | 'P3' | null;
      ownerName: string;
      deadline: string | null;
      status: string;
      progress: number;
      updatesCount: number;
      isSub: boolean;
      node: any;
    }> = [];

    const walk = (node: any, deptId: number, deptName: string, isSub: boolean) => {
      if (!node || !node.id) return;
      const rawPrio = String(node.priority || '').trim().toUpperCase();
      const prio = rawPrio === 'P1' || rawPrio === 'P2' || rawPrio === 'P3' ? (rawPrio as 'P1' | 'P2' | 'P3') : null;
      out.push({
        id: Number(node.id),
        departmentId: deptId,
        departmentName: deptName,
        code: node.full_code || node.code || '',
        title: node.title || '',
        priority: prio,
        ownerName: node.owner?.name || 'Unassigned',
        deadline: node.deadline ? String(node.deadline).slice(0, 10) : null,
        status: node.status || 'not_started',
        progress: Number(node.progress || 0),
        updatesCount: Number(node.update_count ?? (node.updates?.length || 0)),
        isSub,
        node,
      });
      if (Array.isArray(node.children)) {
        for (const c of node.children) walk(c, deptId, deptName, true);
      }
    };

    for (const dept of overview?.departments || []) {
      for (const obj of dept.objectives_tree || []) {
        walk(obj, Number(dept.id), dept.name, false);
      }
    }

    const filtered = !qLower
      ? out
      : out.filter(o =>
          `${o.priority || ''} ${o.code} ${o.title} ${o.departmentName} ${o.ownerName} ${o.deadline || ''}`.toLowerCase().includes(qLower)
        );

    return filtered.sort((a, b) => {
      const ra = a.priority ? PRIO_RANK[a.priority] : 99;
      const rb = b.priority ? PRIO_RANK[b.priority] : 99;
      if (ra !== rb) return ra - rb;
      return 0;
    });
  }, [overview, qLower]);

  // Map task ID -> CEO-assigned priority label (P1, P2, P3 ONLY) for Plan My Day ordering & warnings
  const priorityTaskRanks = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const map: Record<number, { label: string; rank: number; objectiveId?: number; objectiveTitle?: string }> = {};

    const assignFromNode = (node: any, inheritedPrio?: string | null) => {
      if (!node || !node.id) return;
      const ownPrio = node.priority && PRIO_RANK[node.priority] ? node.priority : null;
      const effPrio = ownPrio || (inheritedPrio && PRIO_RANK[inheritedPrio] ? inheritedPrio : null);

      if (effPrio && node.status !== 'done') {
        const objLabel = node.full_code || (node.code ? `${node.code} ${node.title}` : node.title);
        const walkTasks = (ts: any[]) => {
          for (const t of ts || []) {
            if (!t || !t.id) continue;
            const rank = PRIO_RANK[effPrio];
            const prev = map[Number(t.id)];
            if (!t.done && (!prev || rank < prev.rank)) {
              map[Number(t.id)] = { label: effPrio, rank, objectiveId: Number(node.id), objectiveTitle: objLabel };
            }
            if (Array.isArray(t.subtasks)) walkTasks(t.subtasks);
          }
        };
        walkTasks(node.tasks || []);
      }

      if (Array.isArray(node.children)) {
        for (const sub of node.children) assignFromNode(sub, effPrio);
      }
    };

    for (const dept of overview?.departments || []) {
      for (const obj of dept.objectives_tree || []) assignFromNode(obj, null);
    }

    // Also include tasks directly marked P1/P2/P3 by the CEO (from Task Center or /priorities/mine)
    for (const t of allFlattenedTasks) {
      const cp = String((t as any).ceo_priority || '').trim().toUpperCase();
      if (PRIO_RANK[cp]) {
        const rank = PRIO_RANK[cp];
        const prev = map[Number(t.id)];
        if (!prev || rank < prev.rank) {
          map[Number(t.id)] = { label: cp, rank, objectiveTitle: prev?.objectiveTitle };
        }
      }
    }

    for (const pi of ceoPriorities || []) {
      if ((pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0)) && PRIO_RANK[pi.priority]) {
        const tid = Number(pi.task_id);
        const rank = PRIO_RANK[pi.priority];
        const prev = map[tid];
        if (!prev || rank < prev.rank) {
          map[tid] = { label: pi.priority, rank, objectiveTitle: prev?.objectiveTitle };
        }
      }
    }

    return map;
  }, [overview, allFlattenedTasks, ceoPriorities]);

  // Same priority rank lookup including completed tasks so CEO Team Pulse always shows priority labels cleanly
  const allPriorityTaskRanks = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const map: Record<number, { label: string; rank: number; objectiveId?: number; objectiveTitle?: string }> = { ...priorityTaskRanks };
    const assignNode = (node: any, inheritedPrio?: string | null) => {
      if (!node || !node.id) return;
      const ownPrio = node.priority && PRIO_RANK[node.priority] ? node.priority : null;
      const effPrio = ownPrio || (inheritedPrio && PRIO_RANK[inheritedPrio] ? inheritedPrio : null);
      if (effPrio) {
        const objLabel = node.full_code || node.title;
        const walkTasks = (ts: any[]) => {
          for (const t of ts || []) {
            if (!t || !t.id) continue;
            const rank = PRIO_RANK[effPrio];
            const prev = map[Number(t.id)];
            if (!prev || rank < prev.rank) {
              map[Number(t.id)] = { label: effPrio, rank, objectiveId: Number(node.id), objectiveTitle: objLabel };
            }
            if (Array.isArray(t.subtasks)) walkTasks(t.subtasks);
          }
        };
        walkTasks(node.tasks || []);
      }
      if (Array.isArray(node.children)) {
        for (const sub of node.children) assignNode(sub, effPrio);
      }
    };
    for (const dept of overview?.departments || []) {
      for (const obj of dept.objectives_tree || []) assignNode(obj, null);
    }
    return map;
  }, [overview, priorityTaskRanks]);

  // Batch-load objective/department links for positive Task IDs when Director views Team Pulse
  const taskIdsKey = useMemo(
    () => allFlattenedTasks.filter(t => t.id > 0).map(t => t.id).slice(0, 400).join(','),
    [allFlattenedTasks]
  );
  useEffect(() => {
    if (!isDirector || !taskIdsKey) return;
    const ids = taskIdsKey.split(',').map(Number).filter(Boolean);
    if (!ids.length) return;
    departmentTargetsService.taskLinks(ids).then(setTaskLinksMap).catch(() => {});
  }, [isDirector, taskIdsKey]);

  // Priorities relevant to the signed-in user (own + unassigned) for Plan My Day scheduling prompts
  const myPrioritiesForPlanning = useMemo(() => {
    const out: PriorityItem[] = [];
    for (const pi of ceoPriorities || []) {
      if (!pi || pi.status === 'done' || pi.status === 'completed') continue;
      if (!isDirector) {
        out.push(pi);
        continue;
      }
      const isTask = pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0);
      const isUnassigned = !pi.owner || pi.owner.id == null;
      const ownedByMe = pi.owner?.id != null && String(pi.owner.id) === me;
      if (isUnassigned || ownedByMe || (isTask && allFlattenedTasks.some(t => Number(t.id) === Number(pi.task_id) && String(t.assigned_to_id) === me))) {
        out.push(pi);
      }
    }
    return out;
  }, [ceoPriorities, isDirector, me, allFlattenedTasks]);

  // Daily once-per-day automatic "Plan Your Day Today" popup
  useEffect(() => {
    if (!me || typeof window === 'undefined') return;
    if (allFlattenedTasks.length === 0) return;
    const key = `nurofin-pmd-seen:${me}:${now}`;
    if (localStorage.getItem(key)) return;
    const hasMyOpenTasks = allFlattenedTasks.some(
      t => String(t.assigned_to_id) === me && !isTaskDone(t.status)
    );
    if (hasMyOpenTasks) {
      localStorage.setItem(key, '1');
      setPlanMyDayOpen(true);
    }
  }, [me, now, allFlattenedTasks]);

  const handleOpenPriority = async (item: (typeof prioritiesList)[number]) => {
    if (inspectMode === 'drawer') {
      if (item.kind === 'objective') setPanel({ kind: 'objective', id: item.id });
      else if (item.task) setPanel({ kind: 'task', task: item.task });
      return;
    }
    if (expandedPriorityKey === item.key) {
      setExpandedPriorityKey(null);
      setExpandedPriorityDetail(null);
      return;
    }
    setExpandedPriorityKey(item.key);
    setExpandedPriorityDetail(null);
    if (item.kind === 'objective') {
      departmentTargetsService.getObjective(item.id).then(setExpandedPriorityDetail).catch(() => {});
    } else {
      workcenterService.getTask(item.id).then(t => setPanel({ kind: 'task', task: t })).catch(() => {});
    }
  };

  const myOverdueTasks = searchedTasks.filter(t => {
    const isMine = String(t.assigned_to_id) === me;
    const dDate = getTaskDueDate(t);
    return isMine && Boolean(dDate && dDate < now) && !isTaskDone(t.status);
  });
  const overdueTasks = isDirector
    ? searchedTasks.filter(t => {
        const dDate = getTaskDueDate(t);
        return Boolean(dDate && dDate < now) && !isTaskDone(t.status);
      })
    : myOverdueTasks;
  const todayTasks = searchedTasks.filter(t => {
    const isMine = String(t.assigned_to_id) === me;
    const dDate = getTaskDueDate(t);
    return isMine && dDate === now;
  });
  const allTodayTasksForPlanning = useMemo(
    () => allFlattenedTasks.filter(t => String(t.assigned_to_id) === me && getTaskDueDate(t) === now),
    [allFlattenedTasks, me, now]
  );
  const todayMeetings = meetings.filter(m => m.date === now && (isDirector || m.attendees?.includes(myName) || String(m.owner_id) === me));

  return (
    <div className="w-full max-w-[1440px] mx-auto flex flex-col gap-5 text-text-primary normal-case">
      {/* 1. TOP EXECUTIVE HEADER */}
      <div className="bg-background-secondary/85 border border-border-subtle rounded-2xl px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Greeting name={userProfile?.name} />
          <p className="text-xs text-text-secondary mt-0.5">
            Plan your day, execute your top priorities, and stay aligned with the team.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* CEO / HOD Mode Switcher (Focus vs Team Pulse) */}
          {(isDirector || (overview?.departments || []).some(d => String(d.hod?.id) === me)) && (
            <div className="flex items-center bg-background-secondary p-1 rounded-2xl border border-border-subtle shadow-xs">
              <button
                type="button"
                onClick={() => setViewMode('focus')}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer',
                  viewMode === 'focus' 
                    ? 'bg-accent-blue text-white shadow-xs' 
                    : 'text-text-secondary hover:text-text-primary'
                )}
              >
                <Sun size={13} />
                <span>My Focus</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPulsePriorityFilter('all');
                  setPulseSearchQuery('');
                  setViewMode('pulse');
                }}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer',
                  viewMode === 'pulse' 
                    ? 'bg-accent-blue text-white shadow-xs' 
                    : 'text-text-secondary hover:text-text-primary'
                )}
              >
                <Users size={13} />
                <span>Team Pulse</span>
              </button>
            </div>
          )}

          {/* Plan My Day Morning Ritual Button */}
          <button
            type="button"
            onClick={() => setPlanMyDayOpen(true)}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-background-secondary hover:bg-background-secondary/80 border border-border-subtle hover:border-accent-blue text-text-primary text-xs font-semibold transition-all cursor-pointer shadow-xs"
          >
            <Sparkles size={13} className="text-accent-blue" />
            <span>Plan My Day</span>
            {overdueTasks.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-accent-red text-white text-[10px] font-bold flex items-center justify-center">
                {overdueTasks.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. CORE WORKSPACE: Priorities (P1, P2, P3) + My Day OR CEO/HOD Team Pulse */}
      {viewMode === 'pulse' && (isDirector || (overview?.departments || []).some(d => String(d.hod?.id) === me)) ? (() => {
        const hodDepts = (overview?.departments || []).filter(d => String(d.hod?.id) === me);
        const hodDeptIds = hodDepts.map(d => Number(d.id));
        const hodDeptNames = hodDepts.map(d => d.name);
        const memberSet = new Set<string>();
        if (!isDirector && me) {
          memberSet.add(me);
          const walkMembers = (node: any) => {
            if (!node) return;
            if (node.owner?.id != null) memberSet.add(String(node.owner.id));
            for (const ot of node.tasks || []) {
              if (ot?.assignee?.id != null) memberSet.add(String(ot.assignee.id));
            }
            for (const c of node.children || []) walkMembers(c);
          };
          for (const d of hodDepts) {
            for (const o of d.objectives_tree || []) walkMembers(o);
          }
          for (const t of allFlattenedTasks) {
            const linkDept = taskLinksMap[String(t.id)]?.department?.id;
            if (linkDept != null && hodDeptIds.includes(Number(linkDept)) && t.assigned_to_id != null) {
              memberSet.add(String(t.assigned_to_id));
            }
          }
        }
        return (
        <CeoTeamPulse
          teammates={teammates}
          tasks={searchedTasks}
          meetings={meetings}
          projects={projects}
          priorityTaskRanks={allPriorityTaskRanks}
          taskLinksMap={taskLinksMap}
          initialPriorityFilter={pulsePriorityFilter}
          initialSearchQuery={pulseSearchQuery}
          onOpenTaskPanel={t => setPanel({ kind: 'task', task: t })}
          onAssignToTeammate={handleAssignToTeammate}
          onRefresh={refreshAll}
          hodDepartmentNames={!isDirector ? hodDeptNames : undefined}
          hodMemberIds={!isDirector ? Array.from(memberSet) : undefined}
          hodDeptIds={!isDirector ? hodDeptIds : undefined}
        />
        );
      })() : (
        <div className="space-y-5">
          {/* PRIORITIES & ALL OBJECTIVES (CEO defaults to All Team Priorities and can browse All Objectives to set/change priorities) */}
          <div className="bg-background-secondary border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {priorityScope === 'objectives'
                    ? <Target size={14} className="text-accent-blue" />
                    : <Flag size={14} className="text-accent-red" />}
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-text-primary">
                    {priorityScope === 'objectives'
                      ? `All Objectives (${allCompanyObjectives.length})`
                      : `Priorities (${prioritiesList.length})`}
                  </h2>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isDirector && (
                    <div className="inline-flex items-center bg-background-primary border border-border-subtle rounded-lg p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPriorityScope('team')}
                        className={cn('px-2 py-0.5 rounded-md font-semibold cursor-pointer', priorityScope === 'team' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                      >
                        All Priorities
                      </button>
                      <button
                        type="button"
                        onClick={() => setPriorityScope('mine')}
                        className={cn('px-2 py-0.5 rounded-md font-semibold cursor-pointer', priorityScope === 'mine' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                      >
                        My Priorities
                      </button>
                      <button
                        type="button"
                        onClick={() => setPriorityScope('objectives')}
                        className={cn('px-2 py-0.5 rounded-md font-semibold cursor-pointer', priorityScope === 'objectives' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                      >
                        All Objectives ({allCompanyObjectives.length})
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {([
                      ['all', 'All'],
                      ['scheduled', 'Scheduled'],
                      ['unscheduled', 'Not Scheduled'],
                      ['stale3d', 'No Update (3+ Days)'],
                    ] as const).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPriorityFilter(mode)}
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors',
                          priorityFilter === mode ? 'bg-accent-blue text-white border-accent-blue' : 'bg-background-secondary text-text-secondary border-border-subtle hover:text-text-primary'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                    <div className="inline-flex items-center rounded-lg border border-border-subtle bg-background-secondary text-[11px] ml-1">
                      <button type="button" onClick={() => setPriorityWeekOffset(w => w - 1)} className="px-2 py-0.5 hover:text-text-primary text-text-secondary cursor-pointer">← Prev</button>
                      <button type="button" onClick={() => setPriorityWeekOffset(0)} className="px-2 py-0.5 font-semibold text-text-primary cursor-pointer">
                        {priorityWeekOffset === 0 ? 'This Week' : priorityWeekOffset < 0 ? `${Math.abs(priorityWeekOffset)}w ago` : `+${priorityWeekOffset}w`}
                      </button>
                      <button type="button" onClick={() => setPriorityWeekOffset(w => w + 1)} className="px-2 py-0.5 hover:text-text-primary text-text-secondary cursor-pointer">Next →</button>
                    </div>
                    {isDirector && (
                      <div className="relative ml-1">
                        <button
                          type="button"
                          onClick={() => setShowDelegateMenu(v => !v)}
                          className="px-2 py-0.5 rounded-lg border border-border-subtle bg-background-secondary text-[11px] font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
                        >
                          Pinning Access
                        </button>
                        {showDelegateMenu && (
                          <div className="absolute right-0 mt-1 w-56 rounded-xl border border-border-subtle bg-background-secondary shadow-xl p-2 z-50 max-h-60 overflow-y-auto">
                            <div className="text-[11px] font-bold text-text-secondary px-1.5 pb-1">Allow user to pin for CEO:</div>
                            {teammates.filter(u => String(u.id) !== me).map(u => (
                              <label key={u.id} className="flex items-center gap-2 px-1.5 py-1 text-xs hover:bg-background-primary rounded cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={pinDelegates.includes(Number(u.id))}
                                  onChange={async () => {
                                    const uid = Number(u.id);
                                    const nextAllowed = !pinDelegates.includes(uid);
                                    setPinDelegates(prev => nextAllowed ? [...prev, uid] : prev.filter(x => x !== uid));
                                    await prioritiesService.setPinDelegate(uid, nextAllowed).catch(() => {});
                                  }}
                                />
                                <span className="truncate">{u.name}</span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {priorityScope !== 'objectives' && (
                    <div className="inline-flex items-center bg-background-primary border border-border-subtle rounded-lg p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setInspectMode('drawer')}
                        className={cn('px-2 py-0.5 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer', inspectMode === 'drawer' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                      >
                        <PanelRight size={11} /> Drawer
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectMode('dropdown')}
                        className={cn('px-2 py-0.5 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer', inspectMode === 'dropdown' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                      >
                        <ChevronDown size={11} /> Dropdown
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {priorityScope === 'objectives' && isDirector ? (
                allCompanyObjectives.length === 0 ? (
                  <div className="text-xs text-text-secondary py-2">No objectives found for this quarter.</div>
                ) : (
                  <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
                    {allCompanyObjectives.map(obj => {
                      const schedInfo = resolveScheduleInfo('objective', obj.id, obj.node);
                      const isDoneObj = schedInfo.isCompleted || obj.status === 'done' || obj.progress >= 100;
                      const firstSched = schedInfo.schedules[0];
                      return (
                      <div
                        key={`all-obj-${obj.id}`}
                        className="rounded-xl border border-border-subtle bg-background-primary px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-hover transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {isCeo && (
                            <PriorityPicker
                              objectiveId={obj.id}
                              value={obj.priority}
                              canEdit={isCeo}
                              onChanged={() => {
                                loadOverview();
                                loadCeoPriorities();
                              }}
                            />
                          )}
                          {obj.code && <CodeChip code={obj.code} size="xs" />}
                          <button
                            type="button"
                            onClick={() => setPanel({ kind: 'objective', id: obj.id })}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                            title="Open objective details in department space drawer"
                          >
                            <div className="text-[13px] font-bold text-text-primary hover:text-accent-blue truncate">
                              {obj.title}
                            </div>
                            <div className="text-[11px] text-text-secondary truncate">
                              {obj.departmentName} · {obj.ownerName} · {Math.round(obj.progress)}%
                              {obj.updatesCount > 0 ? ` · ${obj.updatesCount} updates` : ''}
                            </div>
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
                          {isDoneObj ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                              <CheckCircle2 size={11} /> Already Completed
                            </span>
                          ) : firstSched ? (
                            <span
                              className="px-2 py-0.5 rounded-md bg-accent-blue/10 text-accent-blue font-semibold"
                              title={schedInfo.schedules.map(s => `${s.user}: ${formatISTDate(s.date)}${s.start ? ` ${s.start}${s.end ? `–${s.end}` : ''}` : ''}`).join('\n')}
                            >
                              Scheduled: {firstSched.user} · {formatISTDate(firstSched.date)}
                              {firstSched.start ? ` ${firstSched.start}${firstSched.end ? `–${firstSched.end}` : ''}` : ''}
                              {schedInfo.schedules.length > 1 ? ` +${schedInfo.schedules.length - 1}` : ''}
                            </span>
                          ) : null}
                          <span className={cn('font-semibold', obj.deadline && obj.deadline <= now && !isDoneObj ? 'text-accent-red' : 'text-text-secondary')}>
                            {obj.deadline ? formatISTDate(obj.deadline) : 'No deadline'}
                          </span>
                          {(obj.priority || obj.code) && (
                            <button
                              type="button"
                              onClick={() => openInTeamPulse(obj.priority, obj.code)}
                              className="text-text-secondary hover:text-accent-blue font-semibold cursor-pointer"
                              title="View assigned employees in Team Pulse"
                            >
                              Team View
                            </button>
                          )}
                          <Link
                            href={`/departments?id=${obj.departmentId}&objective=${obj.id}`}
                            className="text-accent-blue hover:underline font-semibold"
                            title="Open in Departments"
                          >
                            Dept →
                          </Link>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )
              ) : prioritiesList.length === 0 ? (
                <div className="text-xs text-text-secondary py-2">
                  {priorityScope === 'team' ? 'No active priorities across the team yet.' : 'There is no priority for you today.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {(() => {
                    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
                    const getUpdatedMs = (it: typeof prioritiesList[number]) => {
                      const u = (it.rawItem as any)?.updated_at || it.objectiveNode?.updated_at || (it.task as any)?.updated_at;
                      return u ? new Date(u).getTime() : 0;
                    };
                    const filtered = prioritiesList
                      .filter(item => {
                        if (priorityFilter === 'scheduled' && item.schedules.length === 0) return false;
                        if (priorityFilter === 'unscheduled' && item.schedules.length > 0) return false;
                        if (priorityFilter === 'stale3d') {
                          const upd = getUpdatedMs(item);
                          const isStale = upd > 0 ? upd < threeDaysAgo : item.updatesCount === 0;
                          if (!isStale || item.isCompleted) return false;
                        }
                        if (priorityWeekOffset !== 0 && item.date) {
                          const d = new Date(item.date);
                          const nowD = new Date();
                          const day = nowD.getDay();
                          const diffToMon = (day === 0 ? -6 : 1 - day) + priorityWeekOffset * 7;
                          const start = new Date(nowD); start.setDate(nowD.getDate() + diffToMon); start.setHours(0, 0, 0, 0);
                          const end = new Date(start); end.setDate(start.getDate() + 6); end.setHours(23, 59, 59, 999);
                          if (!isNaN(d.getTime()) && (d < start || d > end)) return false;
                        }
                        return true;
                      })
                      .sort((a, b) => {
                        const aPin = pinnedKeys.includes(a.key) ? 0 : 1;
                        const bPin = pinnedKeys.includes(b.key) ? 0 : 1;
                        if (aPin !== bPin) return aPin - bPin;
                        if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
                        const aToday = a.date === now ? 0 : 1;
                        const bToday = b.date === now ? 0 : 1;
                        return aToday - bToday;
                      });

                    // Group sub-objectives under their main objective when both are in the list
                    const objIdSet = new Set(filtered.filter(i => i.kind === 'objective').map(i => i.id));
                    const childrenByParent = new Map<number, typeof filtered>();
                    const topLevel: typeof filtered = [];
                    for (const it of filtered) {
                      const pid = (it.rawItem as any)?.parent_id ?? it.objectiveNode?.parent_id ?? null;
                      if (it.kind === 'objective' && pid && objIdSet.has(Number(pid)) && !pinnedKeys.includes(it.key)) {
                        const arr = childrenByParent.get(Number(pid)) || [];
                        arr.push(it);
                        childrenByParent.set(Number(pid), arr);
                      } else {
                        topLevel.push(it);
                      }
                    }

                    const renderRow = (item: typeof prioritiesList[number], isSub = false) => {
                      const isExpanded = inspectMode === 'dropdown' && expandedPriorityKey === item.key;
                      const isPinned = pinnedKeys.includes(item.key);
                      const isPinnedForCeo = ceoPinnedKeys.includes(item.key);
                      const pCls = item.pLabel === 'P1'
                        ? 'bg-accent-red/15 text-accent-red border-accent-red/30'
                        : item.pLabel === 'P2'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                          : 'bg-accent-blue/10 text-accent-blue border-accent-blue/25';

                      const origDl = (item.rawItem as any)?.original_deadline || item.objectiveNode?.original_deadline || (item.task as any)?.original_deadline || null;
                      const dlMoved = Boolean(origDl && item.date && String(origDl).slice(0, 10) !== String(item.date).slice(0, 10));
                      const overdueDays = !item.isCompleted && item.date && item.date < now
                        ? Math.max(1, Math.round((new Date(now).getTime() - new Date(item.date).getTime()) / 86400000))
                        : 0;
                      const extendedDays = dlMoved && origDl && item.date
                        ? Math.round((new Date(item.date).getTime() - new Date(String(origDl).slice(0, 10)).getTime()) / 86400000)
                        : 0;
                      const startDt = (item.task as any)?.start_date || (item.rawItem as any)?.start_date || (item.task as any)?.created_at || null;
                      const doneDt = (item.task as any)?.actual_completion_date || (item.rawItem as any)?.actual_completion_date || null;
                      const updMs = getUpdatedMs(item);
                      const isStale3d = !item.isCompleted && (updMs > 0 ? updMs < threeDaysAgo : item.updatesCount === 0);

                      const subs = item.kind === 'objective' ? (childrenByParent.get(item.id) || []) : [];
                      const distinctSubOwners = new Set(subs.map(s => s.ownerName).filter(o => o && o !== 'Unassigned'));
                      const allBranchOwners = new Set([item.ownerName, ...subs.map(s => s.ownerName)].filter(o => o && o !== 'Unassigned'));
                      const autoShowSubs = distinctSubOwners.size >= 2 || allBranchOwners.size >= 2;
                      const subsVisible = autoShowSubs || Boolean(expandedObjParents[item.id]);

                      const makeFallbackPriorityTarget = (): PriorityItem => item.rawItem || ({
                        kind: item.kind,
                        objective_id: item.kind === 'objective' ? item.id : -item.id,
                        task_id: item.kind === 'task' ? item.id : null,
                        full_code: item.code || '',
                        title: item.title,
                        priority: item.pLabel,
                        department: { id: 0, name: item.departmentName, short_code: '' },
                        deadline: item.date,
                        progress: 0,
                        status: item.status,
                        owner: item.task?.assigned_to_id ? { id: Number(item.task.assigned_to_id), name: item.ownerName } : (item.objectiveNode?.owner || null),
                        link: '',
                      } as any);

                      return (
                        <div key={item.key} className={cn('rounded-xl border border-border-subtle bg-background-primary', isPinned && 'border-accent-blue/50 bg-accent-blue/[0.03]', isSub && 'ml-6 border-l-2 border-l-accent-blue/40')}>
                          <div className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-surface-hover rounded-xl transition-colors">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {isPinned && <span className="px-1.5 py-0.5 rounded bg-accent-blue text-white text-[9.5px] font-bold shrink-0">Pinned</span>}
                              {isCeo ? (
                                <PriorityPicker
                                  objectiveId={item.kind === 'objective' ? item.id : undefined}
                                  taskId={item.kind === 'task' ? item.id : undefined}
                                  value={item.pLabel}
                                  canEdit={isCeo}
                                  onChanged={() => {
                                    loadCeoPriorities();
                                    loadOverview();
                                    loadTasks();
                                  }}
                                />
                              ) : (
                                <span className={cn('font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md border shrink-0', pCls)}>
                                  {item.pLabel}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenPriority(item)}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <div className="text-[13px] font-bold text-text-primary hover:text-accent-blue truncate">{item.title}</div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
                                  <span className="truncate">
                                    {item.departmentName}
                                    {item.objectiveTitle ? ` · ${item.objectiveTitle}` : ''}
                                    {` · ${item.ownerName}`}
                                    {item.updatesCount > 0 ? ` · ${item.updatesCount} updates` : ''}
                                  </span>
                                  {overdueDays > 0 && (
                                    <span className="px-1.5 py-0.2 rounded bg-accent-red/10 text-accent-red font-bold text-[10px]">{overdueDays}d overdue</span>
                                  )}
                                  {extendedDays > 0 && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold text-[10px]">+{extendedDays}d extended</span>
                                  )}
                                  {startDt && (
                                    <span className="px-1.5 py-0.2 rounded bg-background-secondary border border-border-subtle text-[10px]">Started {formatISTDate(String(startDt).slice(0, 10))}</span>
                                  )}
                                  {isStale3d && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold text-[10px]">Update needed (3d+)</span>
                                  )}
                                </div>
                              </button>
                            </div>
                            <div className="shrink-0 flex flex-wrap items-center justify-end gap-1.5">
                              {item.isCompleted ? (() => {
                                const schedDate = item.schedules[0]?.date || (item.task as any)?.scheduled_date || (item.rawItem as any)?.scheduled_date || null;
                                const schedStart = item.schedules[0]?.start || (item.task as any)?.scheduled_start_time || (item.rawItem as any)?.scheduled_start_time || null;
                                const schedEnd = item.schedules[0]?.end || (item.task as any)?.scheduled_end_time || (item.rawItem as any)?.scheduled_end_time || null;
                                const extHours = (item.task as any)?.extended_time ?? (item.rawItem as any)?.extended_time ?? null;
                                const effDoneDt = doneDt || (item.rawItem as any)?.updated_at || item.objectiveNode?.updated_at || null;
                                let tookLabel = '';
                                if (schedStart && schedEnd) {
                                  const [sh, sm] = String(schedStart).split(':').map(Number);
                                  const [eh, em] = String(schedEnd).split(':').map(Number);
                                  const mins = (eh * 60 + em) - (sh * 60 + sm);
                                  if (mins > 0) tookLabel = mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}` : `${mins}m`;
                                } else if (effDoneDt && startDt) {
                                  const diffDays = Math.round((new Date(String(effDoneDt).slice(0, 10)).getTime() - new Date(String(startDt).slice(0, 10)).getTime()) / 86400000);
                                  if (!isNaN(diffDays) && diffDays >= 0) tookLabel = `${Math.max(1, diffDays)}d`;
                                }
                                return (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold inline-flex items-center gap-1 flex-wrap">
                                    <CheckCircle2 size={11} /> Completed
                                    {schedDate ? ` · Sched ${formatISTDate(String(schedDate).slice(0, 10))}` : ''}
                                    {schedStart ? ` ${String(schedStart).slice(0, 5)}${schedEnd ? `–${String(schedEnd).slice(0, 5)}` : ''}` : ''}
                                    {tookLabel ? ` (took ${tookLabel})` : ''}
                                    {extHours ? ` · +${extHours}h extended` : ''}
                                    {extendedDays > 0 ? ` · +${extendedDays}d extended` : ''}
                                    {effDoneDt ? ` · Done ${formatISTDate(String(effDoneDt).slice(0, 10))}` : ''}
                                  </span>
                                );
                              })() : item.schedules.length > 0 ? (
                                <span
                                  className="px-2 py-0.5 rounded-md bg-accent-blue/10 text-accent-blue text-[11px] font-semibold"
                                  title={item.schedules.map(s => `${s.user}: ${formatISTDate(s.date)}${s.start ? ` ${s.start}${s.end ? `–${s.end}` : ''}` : ''}`).join('\n')}
                                >
                                  Scheduled: {item.schedules[0].user} · {formatISTDate(item.schedules[0].date)}
                                  {item.schedules[0].start ? ` ${item.schedules[0].start}${item.schedules[0].end ? `–${item.schedules[0].end}` : ''}` : ''}
                                  {item.schedules.length > 1 ? ` +${item.schedules.length - 1}` : ''}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    setPlanPriorityTarget(makeFallbackPriorityTarget());
                                    setPlanMyDayOpen(true);
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-accent-blue/10 hover:bg-accent-blue border border-accent-blue/30 text-accent-blue hover:text-white text-[10.5px] font-semibold cursor-pointer transition-colors"
                                  title="Click to schedule this task/priority"
                                >
                                  Schedule
                                </button>
                              )}

                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    setOpenReminderKey(prev => prev === item.key ? null : item.key);
                                    setCustomRemDays(remindersMap[item.key]?.replace(/d$/, '') || '');
                                  }}
                                  className={cn(
                                    'px-1.5 py-0.5 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors',
                                    remindersMap[item.key]
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                                      : 'bg-background-secondary hover:bg-accent-blue/10 border-border-subtle text-text-secondary hover:text-accent-blue'
                                  )}
                                  title={remindersMap[item.key] ? `Reminder every ${remindersMap[item.key]}` : 'Set custom reminder days'}
                                >
                                  <Bell size={11} />
                                  {remindersMap[item.key] && <span>{remindersMap[item.key]}</span>}
                                </button>
                                {openReminderKey === item.key && (
                                  <div
                                    onClick={e => e.stopPropagation()}
                                    className="absolute right-0 mt-1 w-44 rounded-xl border border-border-subtle bg-background-secondary shadow-xl p-2 z-50 space-y-1.5"
                                  >
                                    <div className="text-[10.5px] font-bold text-text-secondary">Remind every (days)</div>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={1}
                                        max={365}
                                        placeholder="e.g. 5"
                                        value={customRemDays}
                                        onChange={e => setCustomRemDays(e.target.value)}
                                        className="w-16 rounded-md border border-border-subtle bg-background-primary px-1.5 py-1 text-xs outline-none focus:border-accent-blue"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const d = parseInt(customRemDays, 10);
                                          setRemindersMap(prev => {
                                            const next = { ...prev };
                                            if (!isNaN(d) && d > 0) next[item.key] = `${d}d`;
                                            else delete next[item.key];
                                            localStorage.setItem('cos_reminders_map', JSON.stringify(next));
                                            return next;
                                          });
                                          setOpenReminderKey(null);
                                        }}
                                        className="px-2 py-1 rounded-md bg-accent-blue text-white text-[11px] font-semibold cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      {remindersMap[item.key] && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRemindersMap(prev => {
                                              const next = { ...prev };
                                              delete next[item.key];
                                              localStorage.setItem('cos_reminders_map', JSON.stringify(next));
                                              return next;
                                            });
                                            setOpenReminderKey(null);
                                          }}
                                          className="px-1.5 py-1 rounded-md text-accent-red text-[11px] font-semibold cursor-pointer"
                                        >
                                          Clear
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  window.dispatchEvent(new CustomEvent('cos:create-subtask', { detail: { parentId: item.id, parentTitle: item.title, kind: item.kind } }));
                                }}
                                className="px-2 py-0.5 rounded-lg bg-background-secondary hover:bg-accent-blue/10 border border-border-subtle text-text-secondary hover:text-accent-blue text-[10.5px] font-semibold cursor-pointer"
                                title="Create sub-task in Global Task Bar"
                              >
                                + Sub
                              </button>

                              <button
                                type="button"
                                onClick={async e => {
                                  e.stopPropagation();
                                  const nextPinned = !isPinned;
                                  setPinnedKeys(prev => nextPinned ? [item.key, ...prev.filter(k => k !== item.key)] : prev.filter(k => k !== item.key));
                                  await prioritiesService.setPin(item.key, nextPinned, false).catch(() => {});
                                }}
                                className={cn(
                                  'px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer transition-colors',
                                  isPinned
                                    ? 'bg-accent-blue text-white border-accent-blue'
                                    : 'bg-background-secondary hover:bg-accent-blue/10 border-border-subtle text-text-secondary hover:text-accent-blue'
                                )}
                                title={isPinned ? 'Unpin from my Overview' : 'Pin to my Overview'}
                              >
                                {isPinned ? 'Unpin' : 'Pin'}
                              </button>

                              {!isDirector && canPinForCeo && (
                                <button
                                  type="button"
                                  onClick={async e => {
                                    e.stopPropagation();
                                    const nextCeoPinned = !isPinnedForCeo;
                                    setCeoPinnedKeys(prev => nextCeoPinned ? [item.key, ...prev.filter(k => k !== item.key)] : prev.filter(k => k !== item.key));
                                    await prioritiesService.setPin(item.key, nextCeoPinned, true).catch(() => {});
                                  }}
                                  className={cn(
                                    'px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer transition-colors',
                                    isPinnedForCeo
                                      ? 'bg-purple-600 text-white border-purple-600'
                                      : 'bg-background-secondary hover:bg-purple-500/10 border-border-subtle text-text-secondary hover:text-purple-600'
                                  )}
                                  title={isPinnedForCeo ? 'Remove pin from CEO Overview' : 'Pin onto CEO Overview'}
                                >
                                  {isPinnedForCeo ? 'Pinned for CEO' : 'Pin for CEO'}
                                </button>
                              )}

                              {subs.length > 0 && !autoShowSubs && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    setExpandedObjParents(prev => ({ ...prev, [item.id]: !prev[item.id] }));
                                  }}
                                  className="px-2 py-0.5 rounded-lg bg-background-secondary border border-border-subtle text-[10.5px] font-semibold text-accent-blue cursor-pointer"
                                >
                                  {subsVisible ? `Hide ${subs.length} sub` : `+${subs.length} sub`}
                                </button>
                              )}

                              {isDirector && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    openInTeamPulse(item.pLabel, item.code || '');
                                  }}
                                  className="px-2 py-0.5 rounded-lg bg-background-secondary hover:bg-surface-hover border border-border-subtle text-text-secondary hover:text-accent-blue text-[10.5px] font-semibold transition-colors cursor-pointer"
                                  title="Inspect employees for this priority in Team Pulse"
                                >
                                  Team View
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleOpenPriority(item)}
                                className="text-right shrink-0 flex items-center gap-2 cursor-pointer"
                              >
                                <span className={cn('text-[11.5px] font-semibold', item.date && item.date <= now && !item.isCompleted ? 'text-accent-red' : 'text-text-secondary')}>
                                  {dlMoved && (
                                    <span className="line-through opacity-60 mr-1.5 text-text-secondary">{formatISTDate(String(origDl).slice(0, 10))}</span>
                                  )}
                                  {item.date ? formatISTDate(item.date) : 'No deadline'}
                                </span>
                              </button>
                            </div>
                          </div>

                          {subsVisible && subs.length > 0 && (
                            <div className="px-3 pb-2.5 space-y-1.5">
                              {subs.map(sub => renderRow(sub, true))}
                            </div>
                          )}

                          {isExpanded && (
                            <div className="px-4 py-3 border-t border-border-subtle bg-background-secondary/60 space-y-2 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-text-secondary uppercase text-[10.5px]">
                                  {item.kind === 'objective' ? 'Objectives & Updates' : 'Task Follow-ups'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => item.kind === 'objective' ? setPanel({ kind: 'objective', id: item.id }) : item.task && setPanel({ kind: 'task', task: item.task })}
                                  className="text-accent-blue font-semibold hover:underline cursor-pointer"
                                >
                                  Open Full Drawer
                                </button>
                              </div>

                              {item.kind === 'objective' && expandedPriorityDetail?.children?.length > 0 && (
                                <div className="space-y-1">
                                  {expandedPriorityDetail.children.map((sub: any) => (
                                    <div key={sub.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-background-primary border border-border-subtle">
                                      <span className="font-medium truncate">{sub.code} {sub.title}</span>
                                      <span className="text-[11px] text-text-secondary shrink-0">{sub.deadline ? formatISTDate(sub.deadline) : '—'}</span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                                {item.kind === 'objective' ? (
                                  (expandedPriorityDetail?.updates || item.objectiveNode?.updates || []).length > 0 ? (
                                    (expandedPriorityDetail?.updates || item.objectiveNode?.updates || []).map((u: any) => (
                                      <div key={u.id} className="p-2 rounded-lg bg-background-primary border border-border-subtle">
                                        <div className="text-[10.5px] text-text-secondary">
                                          <b className="text-text-primary">{formatISTDate(u.created_at)}</b> · <span className="font-mono">{formatISTTime(u.created_at, { withTimezone: false })}</span> · <b className="text-accent-blue">{u.user?.name || 'Teammate'}</b>
                                        </div>
                                        <div className="text-[12px] text-text-primary mt-0.5">{u.text}</div>
                                      </div>
                                    ))
                                  ) : (
                                    <div className="text-text-secondary italic">No updates yet.</div>
                                  )
                                ) : (
                                  (expandedPriorityDetail?.comments || []).length > 0 ? (
                                    (expandedPriorityDetail?.comments || []).map((c: any) => (
                                      <div key={c.id} className="p-2 rounded-lg bg-background-primary border border-border-subtle">
                                        <div className="text-[10.5px] text-text-secondary">
                                          <b className="text-text-primary">{formatISTDate(c.created_at)}</b> · <span className="font-mono">{formatISTTime(c.created_at, { withTimezone: false })}</span> · <b className="text-accent-blue">{c.user_name || 'Teammate'}</b>
                                        </div>
                                        <div className="text-[12px] text-text-primary mt-0.5">{c.content}</div>
                                      </div>
                                    ))
                                  ) : (
                                    <div className="text-text-secondary italic">No follow-ups yet.</div>
                                  )
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    };

                    return topLevel.map(item => renderRow(item, false));
                  })()}
                </div>
              )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: "My Day" Agenda & Smart Quick-Add */}
            <div className="lg:col-span-8 space-y-5">
              <MyDayView
                tasks={searchedTasks}
                allTasks={allFlattenedTasks}
                meetings={meetings}
                currentUserId={me}
                currentUserName={myName}
                isDirector={isDirector}
                projects={projects}
                teammates={teammates}
                onOpenTaskPanel={t => setPanel({ kind: 'task', task: t })}
                onRefresh={refreshAll}
                onOpenMeetingModal={() => setMeetingModalOpen(true)}
                onCompleteTask={handleTaskComplete}
                onTaskPatched={patchTaskInState}
                prefillAssignee={prefillAssignee}
                agendaFilter={myDayAgendaFilter}
                onAgendaFilterChange={setMyDayAgendaFilter}
              />
            </div>

            {/* RIGHT: Smart Suggestions & Overdue Drawer */}
            <div className="lg:col-span-4 space-y-4">
              <SmartSuggestionsDrawer
                tasks={searchedTasks}
                currentUserId={me}
                isDirector={isDirector}
                onOpenTaskPanel={t => setPanel({ kind: 'task', task: t })}
                onRefresh={refreshAll}
                onCompleteTask={handleTaskComplete}
              />
            </div>
          </div>
        </div>
      )}

      {/* 3. STRATEGIC OVERVIEW & QUARTERLY PERFORMANCE (Compact Drawer) */}
      <div className="mt-4 pt-3 border-t border-border-subtle/70">
        <button
          type="button"
          onClick={() => setStrategicOpen(!strategicOpen)}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-background-secondary border border-border-subtle hover:border-accent-blue/40 rounded-xl transition-all cursor-pointer group shadow-2xs"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-accent-blue/10 text-accent-blue flex items-center justify-center shrink-0">
              <TrendingUp size={13} />
            </span>
            <div className="text-left">
              <h3 className="text-xs font-bold text-text-primary group-hover:text-accent-blue transition-colors">
                Strategic Performance & Company Targets {overview ? `(${overview.quarter.short})` : ''}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold text-text-secondary group-hover:text-text-primary">
            <span>{strategicOpen ? 'Collapse' : 'Expand Strategic View'}</span>
            {strategicOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </div>
        </button>

        {strategicOpen && (
          <div className="mt-3 p-4 bg-background-secondary/40 border border-border-subtle rounded-2xl space-y-4 animate-in fade-in duration-150">
            {/* Compact Sub-Tab Switcher */}
            <div className="flex items-center justify-between gap-3 pb-2 border-b border-border-subtle/50 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStrategicTab('targets')}
                  className={cn(
                    'flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                    strategicTab === 'targets' 
                      ? 'bg-accent-blue text-white shadow-2xs' 
                      : 'hover:bg-background-primary text-text-secondary'
                  )}
                >
                  <Target size={12} />
                  <span>Targets & Objectives</span>
                </button>

                {overview && overview.departments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setStrategicTab('departments')}
                    className={cn(
                      'flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                      strategicTab === 'departments' 
                        ? 'bg-accent-blue text-white shadow-2xs' 
                        : 'hover:bg-background-primary text-text-secondary'
                    )}
                  >
                    <Building2 size={12} />
                    <span>Departments ({overview.departments.length})</span>
                  </button>
                )}

                {(userProfile?.role || '').toLowerCase() === 'ceo' && (
                  <button
                    type="button"
                    onClick={() => setStrategicTab('runway')}
                    className={cn(
                      'flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                      strategicTab === 'runway' 
                        ? 'bg-accent-blue text-white shadow-2xs' 
                        : 'hover:bg-background-primary text-text-secondary'
                    )}
                  >
                    <IndianRupee size={12} />
                    <span>Runway</span>
                  </button>
                )}
              </div>

              {overview && <QuarterPills quarter={overview.quarter} />}
            </div>

            {/* TAB 1: Targets & Objectives (Compact View) */}
            {strategicTab === 'targets' && (
              <div className="space-y-4">
                {overview && <NewTargetBanners data={overview} />}
                {overview && (
                  <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 items-stretch">
                    <div className="xl:col-span-2">
                      <QuarterHero data={overview} onChange={headline => setOverview({ ...overview, headline })} />
                    </div>
                    <MonthlyTargets data={overview} onChange={loadOverview} />
                  </div>
                )}
                {overview && <CompanyTargets data={overview} onChange={loadOverview} />}
              </div>
            )}

            {/* TAB 2: Departments Grid */}
            {strategicTab === 'departments' && overview && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                {overview.departments.map(d => <DeptCard key={d.id} d={d} quarter={overview.quarter} />)}
              </div>
            )}

            {/* TAB 3: Runway */}
            {strategicTab === 'runway' && (userProfile?.role || '').toLowerCase() === 'ceo' && (
              <div className="max-w-xl">
                <RunwayCard />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. MODALS & SLIDE PANELS */}
      <QuickAddMeetingModal
        isOpen={meetingModalOpen}
        onClose={() => setMeetingModalOpen(false)}
        onCreated={refreshAll}
        teammates={teammates}
        currentUserId={me}
      />

      <PlanMyDayModal
        isOpen={planMyDayOpen}
        onClose={() => { setPlanMyDayOpen(false); setPlanPriorityTarget(null); }}
        overdueTasks={myOverdueTasks}
        allAssignedTasks={allFlattenedTasks}
        priorityRanks={priorityTaskRanks}
        ceoPriorities={myPrioritiesForPlanning}
        hodDeptIds={(overview?.departments || []).filter(d => String(d.hod?.id) === me).map(d => Number(d.id))}
        currentUserId={me}
        todayTasks={allTodayTasksForPlanning}
        todayMeetings={todayMeetings}
        onRefresh={refreshAll}
        onTaskPatched={patchTaskInState}
        onDonePlanning={() => setMyDayAgendaFilter('all')}
        initialPlanPriority={planPriorityTarget}
      />

      <DailyCheckinModal 
        isOpen={checkinOpen} 
        onClose={() => setCheckinOpen(false)} 
        overdueTasks={tasks.filter((t: any) => t.status === 'overdue')} 
        yesterdayMeetings={[]} 
        onTasksUpdate={() => {}} 
      />

      {panel?.kind === 'objective' && (
        <ObjectivePanel 
          id={panel.id} 
          onClose={() => setPanel(null)} 
          onChanged={refreshAll} 
          onOpen={id => setPanel({ kind: 'objective', id })} 
        />
      )}

      {panel?.kind === 'task' && (
        <TaskPanel 
          task={panel.task} 
          canChange={true} 
          onClose={() => setPanel(null)} 
          onChanged={loadTasks} 
        />
      )}

      {(() => {
        const completingTask = completing ? allFlattenedTasks.find(t => Number(t.id) === Number(completing)) : null;
        const isIssue = Boolean(completingTask && ((completingTask as any).source === 'issue' || (completingTask as any).source?.startsWith('issue:') || (completingTask as any).is_issue || completingTask.title.startsWith('[Issue]')));
        return (
          <CompleteTaskModal
            isOpen={completing !== null}
            onClose={() => setCompleting(null)}
            taskExtendedTime={extended}
            setTaskExtendedTime={setExtended}
            isIssue={isIssue}
            onSubmit={async (extendedTime, completionDate) => {
              if (completing === null) return;
              const ext = parseFloat(extendedTime);
              try { 
                const realIssueId = (completingTask as any)?.issue_id ?? (completing < 0 ? Math.abs(completing) : null);
                if (completing > 0) {
                  await workcenterService.updateTask(completing, { 
                    status: 'completed', 
                    extended_time: isNaN(ext) ? undefined : ext, 
                    actual_completion_date: completionDate 
                  });
                }

                // Two-way sync: update corresponding Issue to resolved!
                if (completingTask) {
                  let issueId: number | null = realIssueId;
                  const src = (completingTask as any).source;
                  if (!issueId && typeof src === 'string' && src.startsWith('issue:')) {
                    issueId = parseInt(src.split(':')[1], 10);
                  }
                  if (!issueId && isIssue) {
                    const cleanTitle = completingTask.title.replace(/^\[Issue\]\s*/i, '').trim().toLowerCase();
                    const allIssues = issues?.length ? issues : ((await issuesService.getIssues().catch(() => ({ issues: [] }))).issues || []);
                    const matched = allIssues.find((i: any) => i.title.trim().toLowerCase() === cleanTitle);
                    if (matched) issueId = parseInt(matched.id, 10);
                  }
                  if (issueId && !isNaN(issueId)) {
                    await issuesService.updateStatus(issueId, 'resolved').catch(err => console.error('Failed to sync resolved status to issue:', err));
                  }
                }
              } finally { 
                setCompleting(null); 
                refreshAll();
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('issue:updated'));
                  window.dispatchEvent(new CustomEvent('task:created'));
                }
              }
            }}
          />
        );
      })()}
    </div>
  );
}

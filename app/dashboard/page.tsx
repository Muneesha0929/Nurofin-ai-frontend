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
  Circle,
  AlertTriangle,
  ChevronRight,
  CalendarDays,
  IndianRupee,
  Layers,
  PanelRight,
  Flag,
  MessageSquare,
  Bell,
  GripVertical,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { cn } from '@/utils/cn';
import { formatISTDate, formatISTTime } from '@/utils/date';
import { DailyCheckinModal } from '@/components/DailyCheckinModal';
import { NewTargetBanners, QuarterHero } from '@/components/QuarterGoalHero';
import { Greeting } from '@/components/dashboard/Greeting';
import { Entry, EntryRow, MyWork, QuickNotes, fromObjective, fromTask, isoDay, today } from '@/components/dashboard/Widgets';
import { DeptCard, Panel, QuarterPills, stripTaskCodePrefix, formatDeptTaskCode } from '@/components/targets/ui';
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
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'pinned' | 'scheduled' | 'unscheduled' | 'stale3d'>('all');
  const [priorityWeekOffset, setPriorityWeekOffset] = useState<number | 'all'>('all');
  const [selectedPriorityPerson, setSelectedPriorityPerson] = useState<string>('all');
  const [showAllObjTasksForPerson, setShowAllObjTasksForPerson] = useState<Record<number, boolean>>({});
  const [expandedSubObjTasks, setExpandedSubObjTasks] = useState<Record<number, boolean>>({});
  const [overviewUnschedWarnKeys, setOverviewUnschedWarnKeys] = useState<string[]>([]);
  const [localOverviewWarned, setLocalOverviewWarned] = useState<Record<string, boolean>>({});
  const [overviewWarnBanner, setOverviewWarnBanner] = useState<string | null>(null);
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
  const [myDayAgendaFilter, setMyDayAgendaFilter] = useState<'today' | 'scheduled' | 'unscheduled' | 'all'>('today');
  const [panel, setPanel] = useState<{ kind: 'task'; task: WCTask } | { kind: 'objective'; id: number; priorityOnly?: boolean; pinnedTaskIds?: number[] } | null>(null);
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
    workcenterService.getTasks({ page_size: 1000 })
      .then((allRes) => {
        const list = allRes?.tasks || [];
        if (me && (allRes?.total || list.length) > 1000) {
          return workcenterService.getTasks({ assignee_id: Number(me), page_size: 1000 }).then((myRes) => {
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

  const applyLocalPriorityPatch = useCallback(
    (targetKind: 'objective' | 'task', targetId: number, newPrio: 'P1' | 'P2' | 'P3' | null) => {
      const patchTaskTree = (list: any[]): any[] =>
        list.map((tk: any) => ({
          ...tk,
          ...(targetKind === 'task' && Number(tk.id) === Number(targetId) ? { ceo_priority: newPrio } : {}),
          ...(Array.isArray(tk.subtasks) ? { subtasks: patchTaskTree(tk.subtasks) } : {}),
        }));
      const patchObjTree = (list: any[]): any[] =>
        list.map((node: any) => ({
          ...node,
          ...(targetKind === 'objective' && Number(node.id) === Number(targetId) ? { priority: newPrio } : {}),
          ...(Array.isArray(node.tasks) ? { tasks: patchTaskTree(node.tasks) } : {}),
          ...(Array.isArray(node.children) ? { children: patchObjTree(node.children) } : {}),
        }));

      if (targetKind === 'task') {
        patchTaskInState(targetId, { ceo_priority: newPrio } as Partial<WCTask>);
      }
      setOverview(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          departments: (prev.departments || []).map((d: any) => ({
            ...d,
            objectives_tree: Array.isArray(d.objectives_tree) ? patchObjTree(d.objectives_tree) : d.objectives_tree,
          })),
        };
      });
      setCeoPriorities(prev => {
        if (!newPrio) {
          return prev.filter(p => !(p.kind === targetKind && (targetKind === 'task' ? Number(p.task_id) === Number(targetId) : Number(p.objective_id) === Number(targetId))));
        }
        return prev.map(p =>
          p.kind === targetKind && (targetKind === 'task' ? Number(p.task_id) === Number(targetId) : Number(p.objective_id) === Number(targetId))
            ? { ...p, priority: newPrio }
            : p
        );
      });
      setExpandedPriorityDetail((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(targetKind === 'objective' && Number(prev.id) === Number(targetId) ? { priority: newPrio } : {}),
          ...(Array.isArray(prev.tasks) ? { tasks: patchTaskTree(prev.tasks) } : {}),
          ...(Array.isArray(prev.children) ? { children: patchObjTree(prev.children) } : {}),
        };
      });
    },
    [patchTaskInState]
  );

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

  const expandedPriorityKeyRef = React.useRef<string | null>(null);
  expandedPriorityKeyRef.current = expandedPriorityKey;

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
      const openKey = expandedPriorityKeyRef.current;
      if (openKey && openKey.startsWith('obj-')) {
        const oid = Number(openKey.replace('obj-', ''));
        if (oid) departmentTargetsService.getObjective(oid).then(setExpandedPriorityDetail).catch(() => {});
      }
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

  // Priorities (ONLY CEO-assigned P1, P2, P3; objectives collapse to Main Objectives like PROD 3, PROD 4)
  const prioritiesList = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const showAllTeam = (isDirector || canPinForCeo) && priorityScope === 'team';

    // Index overview objectives & tasks so sub-objectives always roll up to their Main Objective
    const objNodeById = new Map<number, { node: any; deptName: string; rootId: number }>();
    const rootObjIdByTaskId = new Map<number, number>();
    const participantsByRootId = new Map<number, Map<string, string>>();
    const addParticipant = (rootId: number, uid?: any, uname?: string | null) => {
      const idStr = uid != null && String(uid) !== '' ? String(uid) : null;
      const cleanName = (uname || '').trim();
      if (!idStr && (!cleanName || cleanName === 'Unassigned')) return;
      const pKey = idStr ? `id:${idStr}` : `name:${cleanName.toLowerCase()}`;
      const m = participantsByRootId.get(rootId) || new Map<string, string>();
      if (!m.has(pKey)) m.set(pKey, cleanName || 'Teammate');
      participantsByRootId.set(rootId, m);
    };
    const walkTaskParticipants = (tList: any[], rootId: number) => {
      for (const t of tList || []) {
        if (!t || !t.id) continue;
        const tid = Number(t.id);
        if (!rootObjIdByTaskId.has(tid)) rootObjIdByTaskId.set(tid, rootId);
        const liveT = taskByIdMap.get(tid);
        addParticipant(rootId, liveT?.assigned_to_id ?? t.assignee?.id, liveT?.assigned_to_name ?? t.assignee?.name);
        if (Array.isArray(t.subtasks)) walkTaskParticipants(t.subtasks, rootId);
      }
    };
    const walkOv = (node: any, deptName: string, rootId?: number) => {
      if (!node || !node.id) return;
      const nid = Number(node.id);
      const rId = rootId ?? nid;
      objNodeById.set(nid, { node, deptName, rootId: rId });
      addParticipant(rId, node.owner?.id, node.owner?.name);
      walkTaskParticipants(node.tasks || [], rId);
      if (Array.isArray(node.children)) node.children.forEach((c: any) => walkOv(c, deptName, rId));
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
      ownerId: string | null;
      ownerName: string;
      ownerKey: string;
      participants: Array<{ key: string; name: string }>;
      date: string | null;
      completedDate: string | null;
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
    const promotedRootPrio = new Map<number, 'P1' | 'P2' | 'P3'>();

    const recordBestRootPrio = (rootId: number, prio?: string | null) => {
      const p = String(prio || '').trim().toUpperCase();
      if (!PRIO_RANK[p]) return;
      const cur = promotedRootPrio.get(rootId);
      if (!cur || PRIO_RANK[p] < PRIO_RANK[cur]) promotedRootPrio.set(rootId, p as 'P1' | 'P2' | 'P3');
    };

    const objHasUserWork = (rootId: number, uid: string): boolean => {
      const pMap = participantsByRootId.get(rootId);
      if (pMap && pMap.has(`id:${uid}`)) return true;
      return false;
    };

    const pushMainObjective = (
      mainId: number,
      prio: 'P1' | 'P2' | 'P3',
      fallbackPi?: PriorityItem
    ) => {
      const key = `obj-${mainId}`;
      if (seenKeys.has(key)) return;
      const ov = objNodeById.get(mainId);
      const node = ov?.node;
      if (!node && !fallbackPi) return;

      const resolvedOwnerId = node?.owner?.id != null
        ? String(node.owner.id)
        : (fallbackPi?.owner?.id != null ? String(fallbackPi.owner.id) : null);
      const resolvedOwnerName = node?.owner?.name || fallbackPi?.owner?.name || 'Unassigned';
      const ownerKey = resolvedOwnerId ? `id:${resolvedOwnerId}` : `name:${resolvedOwnerName.toLowerCase()}`;

      if (!showAllTeam && isDirector) {
        const ownedByMe = resolvedOwnerId === me;
        const hasMyWork = objHasUserWork(mainId, me);
        if (!ownedByMe && !hasMyWork) return;
      }

      seenKeys.add(key);
      const schedInfo = resolveScheduleInfo('objective', mainId, node);
      const rawCode = node?.full_code || node?.code || fallbackPi?.full_code;
      const oDone = schedInfo.isCompleted || node?.status === 'done' || fallbackPi?.status === 'done' || Number(node?.progress || 0) >= 100;
      const oDoneDt = oDone && (node?.updated_at || fallbackPi?.updated_at)
        ? String(node?.updated_at || fallbackPi?.updated_at).slice(0, 10)
        : null;
      const pMap = participantsByRootId.get(mainId);
      const participants: Array<{ key: string; name: string }> = pMap
        ? Array.from(pMap.entries()).map(([k, n]) => ({ key: k, name: n }))
        : [{ key: ownerKey, name: resolvedOwnerName }];
      if (ownerKey && !participants.some(p => p.key === ownerKey)) {
        participants.unshift({ key: ownerKey, name: resolvedOwnerName });
      }

      items.push({
        key,
        pLabel: prio,
        rank: PRIO_RANK[prio],
        kind: 'objective',
        id: mainId,
        code: rawCode ? formatDeptTaskCode(rawCode) : undefined,
        title: stripTaskCodePrefix(node?.title || fallbackPi?.title || '', rawCode),
        departmentName: ov?.deptName || fallbackPi?.department?.name || 'General',
        ownerId: resolvedOwnerId,
        ownerName: resolvedOwnerName,
        ownerKey,
        participants,
        date: (node?.deadline || fallbackPi?.deadline) ? String(node?.deadline || fallbackPi?.deadline).slice(0, 10) : null,
        completedDate: oDoneDt,
        status: node?.status || fallbackPi?.status || 'not_started',
        updatesCount: Number(node?.update_count ?? (node?.updates?.length || 0)),
        objectiveNode: node,
        rawItem: fallbackPi,
        isCompleted: oDone,
        schedules: schedInfo.schedules,
      });
    };

    // Pass 1: Collect Main Objective priorities (rolling sub-objectives up to their Main Objective)
    for (const pi of ceoPriorities || []) {
      if (!PRIO_RANK[pi.priority]) continue;
      const isTask = pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0);
      if (isTask) continue;
      const objId = Number(pi.objective_id);
      const ov = objNodeById.get(objId);
      const rootId = ov?.rootId ?? (pi.parent_id ? Number(pi.parent_id) : objId);
      recordBestRootPrio(rootId, pi.priority);
      const rootNode = objNodeById.get(rootId)?.node;
      const rootOwnP = String(rootNode?.priority || '').trim().toUpperCase();
      const chosenPrio = (PRIO_RANK[rootOwnP] ? rootOwnP : (promotedRootPrio.get(rootId) || pi.priority)) as 'P1' | 'P2' | 'P3';
      pushMainObjective(rootId, chosenPrio, rootId === objId ? pi : undefined);
    }

    if (showAllTeam) {
      objNodeById.forEach(({ node, rootId }, objId) => {
        const rawP = String(node.priority || '').trim().toUpperCase();
        if (!PRIO_RANK[rawP]) return;
        recordBestRootPrio(rootId, rawP);
        const rootNode = objNodeById.get(rootId)?.node;
        const rootOwnP = String(rootNode?.priority || '').trim().toUpperCase();
        const chosenPrio = (PRIO_RANK[rootOwnP] ? rootOwnP : (promotedRootPrio.get(rootId) || rawP)) as 'P1' | 'P2' | 'P3';
        pushMainObjective(rootId, chosenPrio);
      });
    }

    // Also include tasks from /priorities/mine (or allFlattenedTasks in CEO Team view) ONLY if not already nested under a prioritized Main Objective
    const mainObjIdsShown = new Set(items.filter(i => i.kind === 'objective').map(i => i.id));

    for (const pi of ceoPriorities || []) {
      if (!PRIO_RANK[pi.priority]) continue;
      const isTask = pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0);
      if (!isTask) continue;
      const itemId = Number(pi.task_id);
      const linkedRootId = rootObjIdByTaskId.get(itemId);
      if (linkedRootId && mainObjIdsShown.has(linkedRootId)) continue;

      const key = `task-${itemId}`;
      if (seenKeys.has(key)) continue;

      const wcTask = taskByIdMap.get(itemId);
      const schedInfo = resolveScheduleInfo('task', itemId, undefined, wcTask);

      if (isDirector && !showAllTeam) {
        const ownedByMe = (pi.owner?.id != null && String(pi.owner.id) === me) || Boolean(wcTask && String(wcTask.assigned_to_id) === me);
        if (!ownedByMe) continue;
      }

      seenKeys.add(key);
      const code = pi.full_code || taskLinksMap[String(itemId)]?.full_code;
      const resolvedOwnerId = pi.owner?.id != null
        ? String(pi.owner.id)
        : (wcTask?.assigned_to_id != null ? String(wcTask.assigned_to_id) : null);
      const resolvedOwnerName = pi.owner?.name || wcTask?.assigned_to_name || 'Unassigned';
      const ownerKey = resolvedOwnerId ? `id:${resolvedOwnerId}` : `name:${resolvedOwnerName.toLowerCase()}`;
      const fallbackSchedules = schedInfo.schedules.length > 0
        ? schedInfo.schedules
        : ((pi as any).scheduled_date
            ? [{
                user: resolvedOwnerName,
                date: String((pi as any).scheduled_date).slice(0, 10),
                start: (pi as any).scheduled_start_time || null,
                end: (pi as any).scheduled_end_time || null,
              }]
            : []);
      const resolvedDone = schedInfo.isCompleted || pi.status === 'done' || pi.status === 'completed';
      const rawCompletedDt = wcTask?.actual_completion_date || (pi as any).actual_completion_date || (resolvedDone ? ((pi as any).updated_at || null) : null);
      items.push({
        key,
        pLabel: pi.priority,
        rank: PRIO_RANK[pi.priority],
        kind: 'task',
        id: itemId,
        code: code ? formatDeptTaskCode(code) : undefined,
        title: stripTaskCodePrefix(pi.title, code),
        departmentName: pi.department?.name || 'General',
        ownerId: resolvedOwnerId,
        ownerName: resolvedOwnerName,
        ownerKey,
        participants: [{ key: ownerKey, name: resolvedOwnerName }],
        date: pi.deadline ? String(pi.deadline).slice(0, 10) : ((pi as any).scheduled_date ? String((pi as any).scheduled_date).slice(0, 10) : null),
        completedDate: rawCompletedDt ? String(rawCompletedDt).slice(0, 10) : null,
        status: pi.status,
        updatesCount: wcTask?.comments_count ?? 0,
        objectiveTitle: pi.parent_title ? `Under ${pi.parent_code ? `${formatDeptTaskCode(pi.parent_code)} ` : ''}${pi.parent_title}` : undefined,
        task: wcTask,
        rawItem: pi,
        isCompleted: resolvedDone,
        schedules: fallbackSchedules,
      });
    }

    if (showAllTeam) {
      for (const wcTask of allFlattenedTasks) {
        const rawP = String((wcTask as any).ceo_priority || '').trim().toUpperCase();
        if (!PRIO_RANK[rawP]) continue;
        const tid = Number(wcTask.id);
        const linkedRootId = rootObjIdByTaskId.get(tid);
        if (linkedRootId && mainObjIdsShown.has(linkedRootId)) continue;
        const key = `task-${tid}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const schedInfo = resolveScheduleInfo('task', tid, undefined, wcTask);
        const link = taskLinksMap[String(tid)];
        const tOwnerId = wcTask.assigned_to_id != null ? String(wcTask.assigned_to_id) : null;
        const tOwnerName = wcTask.assigned_to_name || 'Unassigned';
        const ownerKey = tOwnerId ? `id:${tOwnerId}` : `name:${tOwnerName.toLowerCase()}`;
        const tDoneDt = wcTask.actual_completion_date
          ? String(wcTask.actual_completion_date).slice(0, 10)
          : (schedInfo.isCompleted && (wcTask as any).updated_at ? String((wcTask as any).updated_at).slice(0, 10) : null);
        items.push({
          key,
          pLabel: rawP as 'P1' | 'P2' | 'P3',
          rank: PRIO_RANK[rawP],
          kind: 'task',
          id: tid,
          code: link?.full_code ? formatDeptTaskCode(link.full_code) : undefined,
          title: stripTaskCodePrefix(wcTask.title, link?.full_code),
          departmentName: link?.department?.name || wcTask.project_name || 'Task Center',
          ownerId: tOwnerId,
          ownerName: tOwnerName,
          ownerKey,
          participants: [{ key: ownerKey, name: tOwnerName }],
          date: wcTask.deadline ? String(wcTask.deadline).slice(0, 10) : (wcTask.scheduled_date ? String(wcTask.scheduled_date).slice(0, 10) : null),
          completedDate: tDoneDt,
          status: wcTask.status || 'completed',
          updatesCount: wcTask.comments_count ?? 0,
          objectiveTitle: link?.title ? `Under ${link.full_code ? `${formatDeptTaskCode(link.full_code)} ` : ''}${link.title}` : undefined,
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
          `${it.pLabel} ${it.code || ''} ${it.title} ${it.departmentName} ${it.ownerName} ${it.participants.map(p => p.name).join(' ')} ${it.objectiveTitle || ''} ${it.date || ''} ${it.schedules.map(s => s.user).join(' ')}`.toLowerCase().includes(qLower)
        );
  }, [ceoPriorities, overview, allFlattenedTasks, taskByIdMap, taskLinksMap, resolveScheduleInfo, isDirector, canPinForCeo, priorityScope, me, qLower]);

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
      ownerId: string | null;
      ownerName: string;
      ownerKey: string;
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
      const oId = node.owner?.id != null ? String(node.owner.id) : null;
      const oName = node.owner?.name || 'Unassigned';
      out.push({
        id: Number(node.id),
        departmentId: deptId,
        departmentName: deptName,
        code: node.full_code || node.code || '',
        title: node.title || '',
        priority: prio,
        ownerId: oId,
        ownerName: oName,
        ownerKey: oId ? `id:${oId}` : `name:${oName.toLowerCase()}`,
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

  // Map task ID -> CEO-assigned priority label (P1, P2, P3 ONLY on tasks explicitly prioritised)
  const priorityTaskRanks = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const map: Record<number, { label: string; rank: number; objectiveId?: number; objectiveTitle?: string }> = {};

    const collectDirectPrioritisedTasks = (node: any) => {
      if (!node || !node.id) return;
      const objLabel = node.full_code || (node.code ? `${node.code} ${node.title}` : node.title);
      const walkTasks = (ts: any[]) => {
        for (const t of ts || []) {
          if (!t || !t.id) continue;
          const cp = String(t.ceo_priority || '').trim().toUpperCase();
          if (!t.done && PRIO_RANK[cp]) {
            const rank = PRIO_RANK[cp];
            const prev = map[Number(t.id)];
            if (!prev || rank < prev.rank) {
              map[Number(t.id)] = { label: cp, rank, objectiveId: Number(node.id), objectiveTitle: objLabel };
            }
          }
          if (Array.isArray(t.subtasks)) walkTasks(t.subtasks);
        }
      };
      walkTasks(node.tasks || []);
      if (Array.isArray(node.children)) {
        for (const sub of node.children) collectDirectPrioritisedTasks(sub);
      }
    };

    for (const dept of overview?.departments || []) {
      for (const obj of dept.objectives_tree || []) collectDirectPrioritisedTasks(obj);
    }

    // Also include tasks directly marked P1/P2/P3 by the CEO (from Task Center or /priorities/mine)
    for (const t of allFlattenedTasks) {
      if (isTaskDone(t.status)) continue;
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
      if ((pi.kind === 'task' || (pi.task_id != null && pi.task_id > 0)) && PRIO_RANK[pi.priority] && pi.status !== 'completed' && pi.status !== 'done') {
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

  // Same priority rank lookup including completed tasks so CEO Team Pulse always shows explicit task priority labels
  const allPriorityTaskRanks = useMemo(() => {
    const PRIO_RANK: Record<string, number> = { P1: 1, P2: 2, P3: 3 };
    const map: Record<number, { label: string; rank: number; objectiveId?: number; objectiveTitle?: string }> = { ...priorityTaskRanks };
    for (const t of allFlattenedTasks) {
      const cp = String((t as any).ceo_priority || '').trim().toUpperCase();
      if (PRIO_RANK[cp] && !map[Number(t.id)]) {
        map[Number(t.id)] = { label: cp, rank: PRIO_RANK[cp] };
      }
    }
    return map;
  }, [allFlattenedTasks, priorityTaskRanks]);

  // Batch-load objective/department links for positive Task IDs (used by CEO and HOD Team Pulse)
  const taskIdsKey = useMemo(
    () => allFlattenedTasks.filter(t => t.id > 0).map(t => t.id).slice(0, 400).join(','),
    [allFlattenedTasks]
  );
  useEffect(() => {
    if (!taskIdsKey) return;
    const ids = taskIdsKey.split(',').map(Number).filter(Boolean);
    if (!ids.length) return;
    departmentTargetsService.taskLinks(ids).then(setTaskLinksMap).catch(() => {});
  }, [taskIdsKey]);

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

  // Opened from the Operations Calendar's "pushed tasks" banner (/dashboard?plan=1)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('plan') === '1') {
      setPlanMyDayOpen(true);
      params.delete('plan');
      const q = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : ''));
    }
  }, []);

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
    if (item.kind === 'task') {
      if (item.task) setPanel({ kind: 'task', task: item.task });
      else workcenterService.getTask(item.id).then(t => setPanel({ kind: 'task', task: t })).catch(() => {});
      return;
    }
    if (expandedPriorityKey === item.key) {
      setExpandedPriorityKey(null);
      setExpandedPriorityDetail(null);
      return;
    }
    setExpandedPriorityKey(item.key);
    setExpandedPriorityDetail(null);
    departmentTargetsService.getObjective(item.id).then(setExpandedPriorityDetail).catch(() => {});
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
                <span>My Day</span>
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
                  {(isDirector || canPinForCeo) && (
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
                        onClick={() => {
                          setPriorityScope('mine');
                          setSelectedPriorityPerson('all');
                        }}
                        className={cn('px-2 py-0.5 rounded-md font-semibold cursor-pointer', priorityScope === 'mine' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                      >
                        My Priorities
                      </button>
                      {isDirector && (
                        <button
                          type="button"
                          onClick={() => setPriorityScope('objectives')}
                          className={cn('px-2 py-0.5 rounded-md font-semibold cursor-pointer', priorityScope === 'objectives' ? 'bg-accent-blue text-white' : 'text-text-secondary')}
                        >
                          All Objectives ({allCompanyObjectives.length})
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {([
                      ['all', 'All'],
                      ['pinned', 'Pinned'],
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
                      <button
                        type="button"
                        onClick={() => setPriorityWeekOffset(w => (w === 'all' ? -1 : w - 1))}
                        className="px-2 py-0.5 hover:text-text-primary text-text-secondary cursor-pointer"
                      >
                        ← Prev
                      </button>
                      <button
                        type="button"
                        onClick={() => setPriorityWeekOffset(0)}
                        className={cn(
                          'px-2 py-0.5 font-semibold cursor-pointer',
                          priorityWeekOffset === 0 ? 'text-accent-blue' : 'text-text-primary'
                        )}
                      >
                        {priorityWeekOffset === 'all'
                          ? 'This Week'
                          : priorityWeekOffset === 0
                            ? 'This Week'
                            : priorityWeekOffset < 0
                              ? `${Math.abs(priorityWeekOffset)}w ago`
                              : `+${priorityWeekOffset}w`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPriorityWeekOffset(w => (w === 'all' ? 1 : w + 1))}
                        className="px-2 py-0.5 hover:text-text-primary text-text-secondary cursor-pointer"
                      >
                        Next →
                      </button>
                      <button
                        type="button"
                        onClick={() => setPriorityWeekOffset(w => (w === 'all' ? 0 : 'all'))}
                        className={cn(
                          'px-2 py-0.5 border-l border-border-subtle font-semibold cursor-pointer rounded-r-lg',
                          priorityWeekOffset === 'all' ? 'bg-accent-blue text-white' : 'text-text-secondary hover:text-text-primary'
                        )}
                        title="Show priorities across all weeks (including completed and future weeks)"
                      >
                        All
                      </button>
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

              {(isDirector || canPinForCeo) && priorityScope !== 'mine' && (() => {
                const byPerson = new Map<string, { key: string; name: string; total: number }>();
                if (priorityScope === 'objectives') {
                  for (const it of allCompanyObjectives) {
                    const prev = byPerson.get(it.ownerKey);
                    if (prev) prev.total += 1;
                    else byPerson.set(it.ownerKey, { key: it.ownerKey, name: it.ownerName || 'Unassigned', total: 1 });
                  }
                } else {
                  for (const it of prioritiesList) {
                    const itemPeople = new Map<string, string>();
                    itemPeople.set(it.ownerKey, it.ownerName || 'Unassigned');
                    for (const p of it.participants || []) {
                      if (!itemPeople.has(p.key)) itemPeople.set(p.key, p.name);
                    }
                    itemPeople.forEach((pName, pKey) => {
                      const prev = byPerson.get(pKey);
                      if (prev) prev.total += 1;
                      else byPerson.set(pKey, { key: pKey, name: pName, total: 1 });
                    });
                  }
                }
                const sourceCount = priorityScope === 'objectives' ? allCompanyObjectives.length : prioritiesList.length;
                const peopleChips = Array.from(byPerson.values()).sort((a, b) => {
                  if (a.name === 'Unassigned') return 1;
                  if (b.name === 'Unassigned') return -1;
                  return a.name.localeCompare(b.name);
                });
                if (peopleChips.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-text-secondary mr-0.5">
                      Person:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedPriorityPerson('all')}
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors',
                        selectedPriorityPerson === 'all'
                          ? 'bg-accent-blue text-white border-accent-blue'
                          : 'bg-background-primary text-text-secondary border-border-subtle hover:text-text-primary'
                      )}
                    >
                      All People ({sourceCount})
                    </button>
                    {peopleChips.map(p => {
                      const active = selectedPriorityPerson === p.key;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => setSelectedPriorityPerson(active ? 'all' : p.key)}
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors',
                            active
                              ? 'bg-accent-blue text-white border-accent-blue'
                              : 'bg-background-primary text-text-secondary border-border-subtle hover:text-text-primary'
                          )}
                          title={active ? `Showing ${p.name}'s priorities only (click to show all)` : `Show only ${p.name}'s priorities`}
                        >
                          {p.name} ({p.total})
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {priorityScope === 'objectives' && isDirector ? (
                (() => {
                  const visibleObjectives = selectedPriorityPerson === 'all'
                    ? allCompanyObjectives
                    : allCompanyObjectives.filter(o => o.ownerKey === selectedPriorityPerson);
                  return visibleObjectives.length === 0 ? (
                    <div className="text-xs text-text-secondary py-2">
                      {selectedPriorityPerson !== 'all' ? 'No objectives assigned to this teammate.' : 'No objectives found for this quarter.'}
                    </div>
                  ) : (
                  <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
                    {visibleObjectives.map(obj => {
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
                              onChanged={(p) => applyLocalPriorityPatch('objective', obj.id, p)}
                            />
                          )}
                          {obj.code && <CodeChip code={obj.code} size="xs" />}
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => setPanel({ kind: 'objective', id: obj.id })}
                              className="w-full text-left cursor-pointer"
                              title="Open objective details in department space drawer"
                            >
                              <div className="text-[13px] font-bold text-text-primary hover:text-accent-blue truncate">
                                {obj.title}
                              </div>
                            </button>
                            <div className="text-[11px] text-text-secondary truncate flex items-center gap-1">
                              <span>{obj.departmentName} ·</span>
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setSelectedPriorityPerson(prev => (prev === obj.ownerKey ? 'all' : obj.ownerKey));
                                }}
                                className="hover:text-accent-blue hover:underline font-medium cursor-pointer"
                                title={`Filter to ${obj.ownerName}`}
                              >
                                {obj.ownerName}
                              </button>
                              <span>· {Math.round(obj.progress)}%{obj.updatesCount > 0 ? ` · ${obj.updatesCount} updates` : ''}</span>
                            </div>
                          </div>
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
                  );
                })()
              ) : prioritiesList.length === 0 ? (
                <div className="text-xs text-text-secondary py-2">
                  {priorityScope === 'team' ? 'No active priorities across the team yet.' : 'There is no priority for you today.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {(() => {
                    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
                    const getLastFollowupMs = (it: typeof prioritiesList[number]) => {
                      const fu = (it.rawItem as any)?.last_followup_at || it.objectiveNode?.last_followup_at || (it.task as any)?.last_followup_at || null;
                      return fu ? new Date(fu).getTime() : 0;
                    };
                    const getCreatedMs = (it: typeof prioritiesList[number]) => {
                      const c = (it.rawItem as any)?.created_at || it.objectiveNode?.created_at || (it.task as any)?.created_at || null;
                      return c ? new Date(c).getTime() : 0;
                    };
                    const nowD = new Date();
                    const day = nowD.getDay();
                    const offsetNum = priorityWeekOffset === 'all' ? 0 : priorityWeekOffset;
                    const diffToMon = (day === 0 ? -6 : 1 - day) + offsetNum * 7;
                    const weekStart = new Date(nowD);
                    weekStart.setDate(nowD.getDate() + diffToMon);
                    weekStart.setHours(0, 0, 0, 0);
                    const weekEnd = new Date(weekStart);
                    weekEnd.setDate(weekStart.getDate() + 6);
                    weekEnd.setHours(23, 59, 59, 999);
                    const inSelectedWeek = (dateStr?: string | null) => {
                      if (!dateStr) return false;
                      const d = new Date(String(dateStr).slice(0, 10) + 'T00:00:00');
                      return !isNaN(d.getTime()) && d >= weekStart && d <= weekEnd;
                    };

                    const filtered = prioritiesList
                      .filter(item => {
                        if (
                          selectedPriorityPerson !== 'all' &&
                          item.ownerKey !== selectedPriorityPerson &&
                          !(item.participants || []).some(p => p.key === selectedPriorityPerson)
                        ) {
                          return false;
                        }
                        const itemPinned = pinnedKeys.includes(item.key) || ceoPinnedKeys.includes(item.key) || Boolean((item.rawItem as any)?.is_pinned);
                        if (priorityFilter === 'pinned' && !itemPinned) return false;
                        if (priorityFilter === 'scheduled' && item.schedules.length === 0) return false;
                        if (priorityFilter === 'unscheduled' && item.schedules.length > 0) return false;
                        if (priorityFilter === 'stale3d') {
                          const fuMs = getLastFollowupMs(item);
                          const hasNoFollowupAtAll = fuMs === 0 && item.updatesCount === 0;
                          const isOldFollowup = fuMs > 0 && fuMs < threeDaysAgo;
                          const isStale = hasNoFollowupAtAll || isOldFollowup || (getCreatedMs(item) > 0 && getCreatedMs(item) < threeDaysAgo && fuMs === 0);
                          if (!isStale || item.isCompleted) return false;
                        }
                        if (priorityWeekOffset !== 'all') {
                          const anySchedInWeek = item.schedules.some(s => inSelectedWeek(s.date));
                          const completedInWeek = Boolean(item.isCompleted && inSelectedWeek(item.completedDate));
                          const deadlineInWeek = inSelectedWeek(item.date);
                          const isOpenOverdueInThisWeek = Boolean(
                            priorityWeekOffset === 0 &&
                            !item.isCompleted &&
                            item.date &&
                            new Date(item.date + 'T00:00:00') < weekStart
                          );
                          const undatedInThisWeek = !item.date && item.schedules.length === 0 && !item.completedDate && priorityWeekOffset === 0;
                          if (!deadlineInWeek && !anySchedInWeek && !completedInWeek && !isOpenOverdueInThisWeek && !undatedInThisWeek) {
                            return false;
                          }
                        }
                        return true;
                      })
                      .sort((a, b) => {
                        const aPin = (pinnedKeys.includes(a.key) || ceoPinnedKeys.includes(a.key)) ? 0 : 1;
                        const bPin = (pinnedKeys.includes(b.key) || ceoPinnedKeys.includes(b.key)) ? 0 : 1;
                        if (aPin !== bPin) return aPin - bPin;
                        if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
                        const aToday = (a.date === now || a.schedules.some(s => s.date === now)) ? 0 : 1;
                        const bToday = (b.date === now || b.schedules.some(s => s.date === now)) ? 0 : 1;
                        if (aToday !== bToday) return aToday - bToday;
                        return 0;
                      });

                    // Main Objectives only (no separate sub-objective rows; clicking a Main Objective expands all tasks underneath)
                    const topLevel: typeof filtered = filtered;

                    const hodDeptIdSet = new Set(
                      (overview?.departments || [])
                        .filter(d => String(d.hod?.id) === me)
                        .map(d => Number(d.id))
                    );
                    const objDeptIdMap = new Map<number, number>();
                    for (const dept of overview?.departments || []) {
                      const walkDept = (nd: any) => {
                        if (!nd?.id) return;
                        objDeptIdMap.set(Number(nd.id), Number(dept.id));
                        for (const ch of nd.children || []) walkDept(ch);
                      };
                      for (const o of dept.objectives_tree || []) walkDept(o);
                    }

                    const renderRow = (item: typeof prioritiesList[number], isSub = false) => {
                      const isPinned = pinnedKeys.includes(item.key) || ceoPinnedKeys.includes(item.key);
                      const isPinnedForCeo = ceoPinnedKeys.includes(item.key);
                      const isP1PinnedObj = item.kind === 'objective' && item.pLabel === 'P1' && isPinned;
                      const isExpanded = item.kind === 'objective'
                        ? expandedPriorityKey === item.key
                        : (inspectMode === 'dropdown' || isP1PinnedObj) && expandedPriorityKey === item.key;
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
                      const fuMs = getLastFollowupMs(item);
                      const crMs = getCreatedMs(item);
                      const isStale3d = !item.isCompleted && ((fuMs === 0 && item.updatesCount === 0) || (fuMs > 0 && fuMs < threeDaysAgo) || (fuMs === 0 && crMs > 0 && crMs < threeDaysAgo));

                      const itemOwnerId = item.kind === 'task'
                        ? String(item.task?.assigned_to_id || item.rawItem?.owner?.id || '')
                        : String(item.objectiveNode?.owner?.id || item.rawItem?.owner?.id || '');
                      const itemDeptId = item.rawItem?.department?.id ?? (item.kind === 'objective' ? objDeptIdMap.get(item.id) ?? null : taskLinksMap[String(item.id)]?.department?.id ?? null);
                      const canEditItemPrio = isCeo || (itemOwnerId !== '' && itemOwnerId === me) || (itemDeptId != null && hodDeptIdSet.has(Number(itemDeptId)));
                      const itemWarned = localOverviewWarned[item.key] ?? Boolean((item.task as any)?.ceo_warned || (item.rawItem as any)?.ceo_warned || item.objectiveNode?.ceo_warned);
                      const canDragTask = item.kind === 'task' && !item.isCompleted;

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
                        <div
                          key={item.key}
                          draggable={canDragTask}
                          onDragStart={canDragTask ? (e => {
                            e.dataTransfer.setData('application/cos-priority-task', JSON.stringify({ taskId: item.id, title: item.title }));
                            e.dataTransfer.setData('application/json', JSON.stringify({ id: item.id, taskId: item.id, title: item.title }));
                            e.dataTransfer.effectAllowed = 'move';
                          }) : undefined}
                          className={cn(
                            'rounded-xl border border-border-subtle bg-background-primary',
                            isPinned && 'border-accent-blue/50 bg-accent-blue/[0.03]',
                            isSub && 'ml-6 border-l-2 border-l-accent-blue/40',
                            canDragTask && 'cursor-grab active:cursor-grabbing'
                          )}
                        >
                          <div className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-surface-hover rounded-xl transition-colors">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {canDragTask && (
                                <span className="text-text-secondary/60 hover:text-accent-blue shrink-0" title="Drag down to My Day to choose a time slot">
                                  <GripVertical size={13} />
                                </span>
                              )}
                              {isCeo && !item.isCompleted && (
                                <input
                                  type="checkbox"
                                  checked={overviewUnschedWarnKeys.includes(item.key)}
                                  onClick={e => e.stopPropagation()}
                                  onChange={() =>
                                    setOverviewUnschedWarnKeys(prev =>
                                      prev.includes(item.key) ? prev.filter(x => x !== item.key) : [...prev, item.key]
                                    )
                                  }
                                  className="accent-accent-red cursor-pointer shrink-0"
                                  aria-label={`Select ${item.title}`}
                                />
                              )}
                              {isPinned && <span className="px-1.5 py-0.5 rounded bg-accent-blue text-white text-[9.5px] font-bold shrink-0">Pinned</span>}
                              {canEditItemPrio ? (
                                <PriorityPicker
                                  objectiveId={item.kind === 'objective' ? item.id : undefined}
                                  taskId={item.kind === 'task' ? item.id : undefined}
                                  value={item.pLabel}
                                  canEdit={true}
                                  onChanged={(p) => applyLocalPriorityPatch(item.kind, item.id, p)}
                                />
                              ) : (
                                <span className={cn('font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md border shrink-0', pCls)}>
                                  {item.pLabel}
                                </span>
                              )}

                              {/* Checkmark right after P1 badge ONLY for the assigned owner/assignee */}
                              {itemOwnerId !== '' && itemOwnerId === me ? (
                                <button
                                  type="button"
                                  onClick={async e => {
                                    e.stopPropagation();
                                    try {
                                      if (item.kind === 'task') {
                                        if (item.isCompleted) {
                                          await workcenterService.updateStatus(item.id, 'in_progress');
                                          refreshAll();
                                        } else {
                                          handleTaskComplete(item.id);
                                        }
                                      } else {
                                        await departmentTargetsService.updateObjective(item.id, {
                                          status: item.isCompleted ? 'in_progress' : 'done',
                                          progress: item.isCompleted ? 0 : 100,
                                        });
                                        refreshAll();
                                      }
                                    } catch { /* ignore */ }
                                  }}
                                  title={item.isCompleted ? 'Marked completed (click to reopen)' : 'Mark completed'}
                                  className={cn(
                                    'shrink-0 cursor-pointer transition-colors',
                                    item.isCompleted ? 'text-emerald-600 dark:text-emerald-400' : 'text-text-secondary hover:text-emerald-500'
                                  )}
                                >
                                  {item.isCompleted ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                                </button>
                              ) : item.isCompleted ? (
                                <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : null}

                              <div
                                onClick={() => handleOpenPriority(item)}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <div className={cn('text-[13px] font-bold text-text-primary hover:text-accent-blue flex items-center gap-1.5 flex-wrap', item.isCompleted && 'line-through text-text-secondary')}>
                                  {item.code && (
                                    <span className="font-mono text-[11px] font-extrabold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0 no-underline inline-block">
                                      {formatDeptTaskCode(item.code)}
                                    </span>
                                  )}
                                  <span className="truncate">{item.title}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
                                  <span className="truncate inline-flex items-center gap-1 flex-wrap">
                                    <span>
                                      {item.departmentName}
                                      {item.objectiveTitle ? ` · ${item.objectiveTitle}` : ''} ·
                                    </span>
                                    {(isDirector || canPinForCeo) && priorityScope !== 'mine' ? (
                                      <button
                                        type="button"
                                        onClick={e => {
                                          e.stopPropagation();
                                          setSelectedPriorityPerson(prev => (prev === item.ownerKey ? 'all' : item.ownerKey));
                                        }}
                                        className="hover:text-accent-blue hover:underline font-medium cursor-pointer"
                                        title={`Filter to ${item.ownerName}'s priorities`}
                                      >
                                        {item.ownerName}
                                      </button>
                                    ) : (
                                      <span>{item.ownerName}</span>
                                    )}
                                    {item.updatesCount > 0 && <span>· {item.updatesCount} updates</span>}
                                  </span>
                                  {item.task?.project_name && (
                                    <span className="px-1.5 py-0.2 rounded bg-accent-blue/10 text-accent-blue font-semibold text-[10px]">#{item.task.project_name}</span>
                                  )}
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
                                    <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold text-[10px]">No updates / 3d+</span>
                                  )}
                                  {itemWarned && !item.isCompleted && (
                                    <span className="px-1.5 py-0.2 rounded bg-accent-red text-white font-bold text-[10px]">CEO Warned</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 flex flex-wrap items-center justify-end gap-1.5">
                              {isCeo && !item.isCompleted && (
                                <button
                                  type="button"
                                  onClick={async e => {
                                    e.stopPropagation();
                                    const nextW = !itemWarned;
                                    setLocalOverviewWarned(prev => ({ ...prev, [item.key]: nextW }));
                                    setOverviewWarnBanner(
                                      nextW
                                        ? `Warn sent for "${item.title}". Assignee notified.`
                                        : `Warn cleared for "${item.title}".`
                                    );
                                    if (item.kind === 'task') {
                                      await workcenterService.bulkWarn([item.id], nextW, []).catch(() => {});
                                    } else {
                                      await workcenterService.bulkWarn([], nextW, [item.id]).catch(() => {});
                                    }
                                    refreshAll();
                                  }}
                                  className={cn(
                                    'px-2 py-0.5 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer',
                                    itemWarned ? 'bg-accent-red text-white' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                                  )}
                                  title={itemWarned ? 'Warn is ON — click to clear warning' : 'Warn assignee to schedule/update/complete this item'}
                                >
                                  <AlertTriangle size={10} /> {itemWarned ? 'Warned' : 'Warn'}
                                </button>
                              )}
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

                          {isExpanded && (
                            <div className="px-4 py-3 border-t border-border-subtle bg-background-secondary/60 space-y-2.5 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-text-secondary uppercase text-[10.5px]">
                                  {item.kind === 'objective' ? `All Tasks Under ${item.code || 'Objective'} (Drag any task to My Day to schedule)` : 'Task Follow-ups'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => item.kind === 'objective' ? setPanel({ kind: 'objective', id: item.id }) : item.task && setPanel({ kind: 'task', task: item.task })}
                                  className="text-accent-blue font-semibold hover:underline cursor-pointer"
                                >
                                  Open Full Drawer
                                </button>
                              </div>

                              {item.kind === 'objective' && (() => {
                                const rootDetail = expandedPriorityDetail || item.objectiveNode;
                                const flatTasks: Array<{ tk: any; subCode?: string; subTitle?: string; depth: number }> = [];
                                const seenTaskIds = new Set<number>();
                                const PRIO_ORDER: Record<string, number> = { P1: 1, P2: 2, P3: 3 };

                                const collectTasks = (tList: any[], subCode?: string, subTitle?: string, depth = 0) => {
                                  for (const rawTk of tList || []) {
                                    if (!rawTk || !rawTk.id) continue;
                                    const tid = Number(rawTk.id);
                                    if (!seenTaskIds.has(tid)) {
                                      seenTaskIds.add(tid);
                                      const live = taskByIdMap.get(tid);
                                      const mergedTk = live
                                        ? {
                                            ...rawTk,
                                            ceo_priority: rawTk.ceo_priority ?? (live as any).ceo_priority ?? null,
                                            status: live.status || rawTk.status,
                                            done: isTaskDone(live.status) || Boolean(rawTk.done),
                                            scheduled_date: live.scheduled_date ?? rawTk.scheduled_date ?? null,
                                            scheduled_start_time: live.scheduled_start_time ?? rawTk.scheduled_start_time ?? null,
                                            scheduled_end_time: live.scheduled_end_time ?? rawTk.scheduled_end_time ?? null,
                                            actual_completion_date: live.actual_completion_date ?? rawTk.actual_completion_date ?? null,
                                            assignee: rawTk.assignee || (live.assigned_to_id ? { id: Number(live.assigned_to_id), name: live.assigned_to_name } : null),
                                          }
                                        : rawTk;
                                      flatTasks.push({ tk: mergedTk, subCode, subTitle, depth });
                                    }
                                    if (Array.isArray(rawTk.subtasks) && rawTk.subtasks.length > 0) {
                                      collectTasks(rawTk.subtasks, subCode, subTitle, depth + 1);
                                    }
                                  }
                                };

                                collectTasks(rootDetail?.tasks || [], undefined, undefined, 0);
                                const walkSubTree = (nodes: any[]) => {
                                  for (const sub of nodes || []) {
                                    const sc = sub.full_code || sub.code;
                                    collectTasks(sub.tasks || [], sc ? formatDeptTaskCode(sc) : undefined, sub.title, 0);
                                    if (Array.isArray(sub.children) && sub.children.length > 0) walkSubTree(sub.children);
                                  }
                                };
                                walkSubTree(rootDetail?.children || []);

                                // Also ensure fallback tree tasks from overview node are included while expanded detail loads
                                if (!expandedPriorityDetail && item.objectiveNode) {
                                  collectTasks(item.objectiveNode.tasks || [], undefined, undefined, 0);
                                  walkSubTree(item.objectiveNode.children || []);
                                }

                                flatTasks.sort((a, b) => {
                                  const ad = isTaskDone(a.tk.status) || Boolean(a.tk.done);
                                  const bd = isTaskDone(b.tk.status) || Boolean(b.tk.done);
                                  if (ad !== bd) return ad ? 1 : -1;
                                  const aKey = `task-${Number(a.tk.id)}`;
                                  const bKey = `task-${Number(b.tk.id)}`;
                                  const aPin = (pinnedKeys.includes(aKey) || ceoPinnedKeys.includes(aKey) || Boolean(a.tk.is_pinned)) ? 0 : 1;
                                  const bPin = (pinnedKeys.includes(bKey) || ceoPinnedKeys.includes(bKey) || Boolean(b.tk.is_pinned)) ? 0 : 1;
                                  if (aPin !== bPin) return aPin - bPin;
                                  const ap = PRIO_ORDER[String(a.tk.ceo_priority || '').toUpperCase()] ?? 9;
                                  const bp = PRIO_ORDER[String(b.tk.ceo_priority || '').toUpperCase()] ?? 9;
                                  if (ap !== bp) return ap - bp;
                                  return Number(a.tk.id) - Number(b.tk.id);
                                });

                                const filterByPersonActive = selectedPriorityPerson !== 'all' && !showAllObjTasksForPerson[item.id];
                                const displayedFlatTasks = filterByPersonActive
                                  ? flatTasks.filter(({ tk }) => {
                                      const oid = tk.assignee?.id ?? tk.assigned_to_id ?? null;
                                      const oname = tk.assignee?.name || 'Unassigned';
                                      const ok = oid != null ? `id:${String(oid)}` : `name:${oname.toLowerCase()}`;
                                      return ok === selectedPriorityPerson;
                                    })
                                  : flatTasks;

                                const patchDetailPriority = (targetKind: 'objective' | 'task', targetId: number, newPrio: 'P1' | 'P2' | 'P3' | null) => {
                                  applyLocalPriorityPatch(targetKind, targetId, newPrio);
                                  departmentTargetsService.getObjective(item.id).then(setExpandedPriorityDetail).catch(() => {});
                                };

                                return (
                                  <div className="space-y-1.5">
                                    {filterByPersonActive && flatTasks.length > displayedFlatTasks.length && (
                                      <div className="flex items-center justify-between text-[11px] text-text-secondary bg-background-primary/70 border border-border-subtle rounded-lg px-2.5 py-1">
                                        <span>Showing {displayedFlatTasks.length} of {flatTasks.length} tasks for selected teammate</span>
                                        <button
                                          type="button"
                                          onClick={() => setShowAllObjTasksForPerson(prev => ({ ...prev, [item.id]: true }))}
                                          className="text-accent-blue font-semibold hover:underline cursor-pointer"
                                        >
                                          Show all ({flatTasks.length})
                                        </button>
                                      </div>
                                    )}
                                    {selectedPriorityPerson !== 'all' && showAllObjTasksForPerson[item.id] && (
                                      <div className="flex items-center justify-end text-[11px]">
                                        <button
                                          type="button"
                                          onClick={() => setShowAllObjTasksForPerson(prev => ({ ...prev, [item.id]: false }))}
                                          className="text-accent-blue font-semibold hover:underline cursor-pointer"
                                        >
                                          Filter to selected teammate
                                        </button>
                                      </div>
                                    )}
                                    {displayedFlatTasks.length === 0 ? (
                                      <div className="text-[11px] text-text-secondary italic px-2 py-2 bg-background-primary rounded-lg border border-border-subtle">
                                        {expandedPriorityDetail ? 'No tasks under this main objective yet.' : 'Loading tasks under this objective…'}
                                      </div>
                                    ) : (
                                      displayedFlatTasks.map(({ tk, subCode, subTitle, depth }) => {
                                        const tkId = Number(tk.id);
                                        const tkKey = `task-${tkId}`;
                                        const tkDone = isTaskDone(tk.status) || Boolean(tk.done);
                                        const tkOwnerId = String(tk.assignee?.id ?? tk.assigned_to_id ?? '');
                                        const tkCanPrio = isCeo || (tkOwnerId !== '' && tkOwnerId === me) || (itemDeptId != null && hodDeptIdSet.has(Number(itemDeptId)));
                                        const tkPinned = pinnedKeys.includes(tkKey) || ceoPinnedKeys.includes(tkKey) || Boolean(tk.is_pinned);
                                        const tkPinnedCeo = ceoPinnedKeys.includes(tkKey);
                                        const schedDate = tk.scheduled_date ? String(tk.scheduled_date).slice(0, 10) : null;
                                        const schedStart = tk.scheduled_start_time ? String(tk.scheduled_start_time).slice(0, 5) : null;
                                        const schedEnd = tk.scheduled_end_time ? String(tk.scheduled_end_time).slice(0, 5) : null;
                                        const hasFixedSlot = Boolean(schedStart);
                                        const canDragInline = !tkDone;
                                        return (
                                          <div
                                            key={tkId}
                                            draggable={canDragInline}
                                            onDragStart={canDragInline ? (e => {
                                              e.dataTransfer.setData('application/cos-priority-task', JSON.stringify({ taskId: tkId, title: tk.title }));
                                              e.dataTransfer.setData('application/json', JSON.stringify({ id: tkId, taskId: tkId, title: tk.title }));
                                              e.dataTransfer.effectAllowed = 'move';
                                            }) : undefined}
                                            className={cn(
                                              'flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-background-primary border border-border-subtle transition-colors',
                                              depth > 0 && 'ml-5',
                                              tkPinned && 'border-accent-blue/40 bg-accent-blue/[0.03]',
                                              Boolean(tk.ceo_priority) && !tkDone && 'ring-1 ring-accent-red/20',
                                              canDragInline && 'cursor-grab active:cursor-grabbing hover:border-accent-blue/40'
                                            )}
                                          >
                                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                              {canDragInline && (
                                                <span className="text-text-secondary/60 hover:text-accent-blue shrink-0" title="Drag down to My Day to pick time slot">
                                                  <GripVertical size={12} />
                                                </span>
                                              )}
                                              <PriorityPicker
                                                taskId={tkId}
                                                value={tk.ceo_priority ?? null}
                                                canEdit={tkCanPrio}
                                                onChanged={(p) => patchDetailPriority('task', tkId, p)}
                                              />
                                              {tkOwnerId !== '' && tkOwnerId === me ? (
                                                <button
                                                  type="button"
                                                  onClick={async () => {
                                                    if (tkDone) await workcenterService.updateStatus(tkId, 'in_progress').catch(() => {});
                                                    else handleTaskComplete(tkId);
                                                    refreshAll();
                                                  }}
                                                  className={cn('shrink-0 cursor-pointer', tkDone ? 'text-emerald-600' : 'text-text-secondary hover:text-emerald-500')}
                                                  title={tkDone ? 'Reopen task' : 'Mark complete'}
                                                >
                                                  {tkDone ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                                                </button>
                                              ) : tkDone ? (
                                                <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                                              ) : null}
                                              <div className="min-w-0 flex-1">
                                                <button
                                                  type="button"
                                                  onClick={() => workcenterService.getTask(tkId).then(t => setPanel({ kind: 'task', task: t })).catch(() => {})}
                                                  className={cn('text-left font-semibold hover:text-accent-blue cursor-pointer flex items-center gap-1.5 flex-wrap min-w-0', tkDone && 'line-through text-text-secondary')}
                                                >
                                                  {tk.full_code && (
                                                    <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                                                      {formatDeptTaskCode(tk.full_code)}
                                                    </span>
                                                  )}
                                                  <span className="truncate">{stripTaskCodePrefix(tk.title, tk.full_code)}</span>
                                                </button>
                                                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-text-secondary mt-0.5">
                                                  <span>{tk.assignee?.name || 'Unassigned'}</span>
                                                  {subTitle && (
                                                    <span className="px-1.5 py-0.2 rounded bg-background-secondary border border-border-subtle text-[10px] truncate max-w-[200px]" title={subTitle}>
                                                      {subCode ? `${subCode} · ` : ''}{subTitle}
                                                    </span>
                                                  )}
                                                  {tk.project_name && (
                                                    <span className="px-1.5 py-0.2 rounded bg-accent-blue/10 text-accent-blue font-semibold text-[10px]">#{tk.project_name}</span>
                                                  )}
                                                </div>
                                              </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                              {hasFixedSlot ? (
                                                <span className="px-2 py-0.5 rounded-md bg-accent-blue/10 text-accent-blue text-[10.5px] font-semibold">
                                                  Sched {schedDate ? formatISTDate(schedDate) : ''} {schedStart}{schedEnd ? `–${schedEnd}` : ''}
                                                </span>
                                              ) : schedDate ? (
                                                <span className="px-2 py-0.5 rounded-md bg-background-secondary border border-border-subtle text-text-secondary text-[10.5px] font-medium">
                                                  {formatISTDate(schedDate)} · Flexible
                                                </span>
                                              ) : tk.deadline ? (
                                                <span className="text-[10.5px] text-text-secondary">
                                                  Due {formatISTDate(String(tk.deadline).slice(0, 10))}
                                                </span>
                                              ) : (
                                                <span className="text-[10.5px] text-text-secondary italic">Not scheduled</span>
                                              )}

                                              <button
                                                type="button"
                                                onClick={async e => {
                                                  e.stopPropagation();
                                                  const nextPinned = !tkPinned;
                                                  setPinnedKeys(prev => nextPinned ? [tkKey, ...prev.filter(k => k !== tkKey)] : prev.filter(k => k !== tkKey));
                                                  await prioritiesService.setPin(tkKey, nextPinned, false).catch(() => {});
                                                }}
                                                className={cn(
                                                  'px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer transition-colors',
                                                  tkPinned
                                                    ? 'bg-accent-blue text-white border-accent-blue'
                                                    : 'bg-background-secondary hover:bg-accent-blue/10 border-border-subtle text-text-secondary hover:text-accent-blue'
                                                )}
                                                title={tkPinned ? 'Unpin task' : 'Pin task'}
                                              >
                                                {tkPinned ? 'Pinned' : 'Pin'}
                                              </button>

                                              {!isDirector && canPinForCeo && (
                                                <button
                                                  type="button"
                                                  onClick={async e => {
                                                    e.stopPropagation();
                                                    const nextCeoPinned = !tkPinnedCeo;
                                                    setCeoPinnedKeys(prev => nextCeoPinned ? [tkKey, ...prev.filter(k => k !== tkKey)] : prev.filter(k => k !== tkKey));
                                                    await prioritiesService.setPin(tkKey, nextCeoPinned, true).catch(() => {});
                                                  }}
                                                  className={cn(
                                                    'px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer transition-colors',
                                                    tkPinnedCeo
                                                      ? 'bg-purple-600 text-white border-purple-600'
                                                      : 'bg-background-secondary hover:bg-purple-500/10 border-border-subtle text-text-secondary hover:text-purple-600'
                                                  )}
                                                  title={tkPinnedCeo ? 'Remove CEO pin' : 'Pin for CEO'}
                                                >
                                                  {tkPinnedCeo ? 'CEO Pinned' : 'Pin CEO'}
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })
                                    )}
                                  </div>
                                );
                              })()}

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

                    return (
                      <>
                        {overviewWarnBanner && (
                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300 font-semibold">
                            <span className="inline-flex items-center gap-1.5">
                              <AlertTriangle size={13} className="text-accent-red shrink-0" />
                              {overviewWarnBanner}
                            </span>
                            <button
                              type="button"
                              onClick={() => setOverviewWarnBanner(null)}
                              className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer px-1"
                              aria-label="Dismiss warning notice"
                            >
                              ×
                            </button>
                          </div>
                        )}
                        {isCeo && (() => {
                          const warnPool = filtered.filter(i => !i.isCompleted);
                          const allKeys = warnPool.map(i => i.key);
                          const allSel = allKeys.length > 0 && allKeys.every(k => overviewUnschedWarnKeys.includes(k));
                          const selectedActiveKeys = overviewUnschedWarnKeys.filter(k => allKeys.includes(k));
                          const sendWarnForKeys = async (keys: string[], isAll = false) => {
                            const matched = warnPool.filter(i => keys.includes(i.key));
                            const taskIds = matched.filter(i => i.kind === 'task').map(i => i.id);
                            const objIds = matched.filter(i => i.kind === 'objective').map(i => i.id);
                            if (!taskIds.length && !objIds.length) return;
                            setLocalOverviewWarned(prev => {
                              const next = { ...prev };
                              keys.forEach(k => { next[k] = true; });
                              return next;
                            });
                            setOverviewWarnBanner(
                              matched.length === 1
                                ? `Warn sent for "${matched[0].title}". Assignee notified.`
                                : `Warn sent for ${isAll ? 'all ' : ''}${matched.length} items. Assignees notified.`
                            );
                            await workcenterService.bulkWarn(taskIds, true, objIds).catch(() => {});
                            setOverviewUnschedWarnKeys([]);
                            refreshAll();
                          };
                          const selectLabel =
                            priorityFilter === 'unscheduled'
                              ? `Select All Unscheduled (${allKeys.length})`
                              : priorityFilter === 'stale3d'
                                ? `Select All No-Update (${allKeys.length})`
                                : `Select All Priorities (${allKeys.length})`;
                          return allKeys.length > 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-accent-red/5 border border-accent-red/25 text-xs">
                              <label className="flex items-center gap-2 font-semibold text-text-primary cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={allSel}
                                  onChange={() => setOverviewUnschedWarnKeys(allSel ? [] : allKeys)}
                                  className="accent-accent-red cursor-pointer"
                                />
                                <span>{selectLabel}</span>
                              </label>
                              <div className="flex items-center gap-2">
                                {selectedActiveKeys.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => sendWarnForKeys(selectedActiveKeys, false)}
                                    className="px-2.5 py-1 rounded-lg bg-accent-red text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <AlertTriangle size={11} /> Warn Selected ({selectedActiveKeys.length})
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => sendWarnForKeys(allKeys, true)}
                                  className="px-2.5 py-1 rounded-lg border border-accent-red bg-background-primary text-accent-red hover:bg-accent-red hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <AlertTriangle size={11} /> Warn All ({allKeys.length})
                                </button>
                              </div>
                            </div>
                          ) : null;
                        })()}
                        {topLevel.map(item => renderRow(item, false))}
                      </>
                    );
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
        onDonePlanning={() => setMyDayAgendaFilter('today')}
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
          priorityOnly={panel.priorityOnly}
          pinnedTaskIds={panel.pinnedTaskIds}
          onClose={() => setPanel(null)} 
          onChanged={refreshAll} 
          onOpen={id => setPanel({ kind: 'objective', id, priorityOnly: panel.priorityOnly, pinnedTaskIds: panel.pinnedTaskIds })} 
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

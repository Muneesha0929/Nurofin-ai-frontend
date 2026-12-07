'use client';
import { CompleteTaskModal } from '@/components/CompleteTaskModal';
import { ObjectiveSelect, TaskObjectiveBadge, currentObjectiveOf, syncTaskObjective, useLinkableObjectives } from '@/components/targets/TaskObjectiveLink';
import { FeatureSelect, TaskFeatureChips, currentFeatureOf, refreshTaskFeatures, syncTaskFeature, useLinkableFeatures } from '@/components/features/TaskFeatureLink';
import { departmentTargetsService, BoardDepartment, ObjectiveNode, TaskLinkInfo } from '@/services/departmentTargets';
import { ObjectivesBoard } from '@/components/targets/ObjectivesBoard';
import { ObjectiveTasks } from '@/components/targets/ObjectiveTasks';
import { ObjectivePanel } from '@/components/SidePanel';
import { CodeChip } from '@/components/timeline/CodeChip';
import { stripTaskCodePrefix, formatDeptTaskCode } from '@/components/targets/ui';
import { ExtendDeadlineDialog, ExtendResult } from '@/components/timeline/ExtendDeadlineDialog';
import { TimelineList } from '@/components/timeline/TimelineList';
import { UpdateComposer } from '@/components/timeline/DeadlineBadge';
import { CODE_RE, normalizeCode, timelineService, fmtDay } from '@/services/timeline';
import { BulkBar } from '@/components/workcenter/BulkBar';
import { UndoToast, ToastData } from '@/components/workcenter/UndoToast';
import { StatusPill } from '@/components/workcenter/StatusPill';
import { RowDeadline, PanelDeadline } from '@/components/workcenter/RowDeadline';
import { TaskCalendarView } from '@/components/workcenter/TaskCalendarView';
import { useTaskSelection, TaskSelection } from '@/components/workcenter/useTaskSelection';
import { DND_ONE, startTaskDrag, endTaskDrag, isTaskDrag, readDraggedIds, draggingIds, revealTaskElement } from '@/components/workcenter/dnd';
import { flattenTasks, patchTasks, pathTo, normStatus } from '@/components/workcenter/treeUtils';

import { formatISTDateTime, formatISTDate, formatISTTime, accurateTimeAgo, formatTimestampWithAgo } from '@/utils/date';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { cn } from '@/utils/cn';
import { useStore } from '@/lib/store';
import { usersService } from '@/services/users';
import { projectsService } from '@/services/projects';
import {
  workcenterService,
  WCTask,
  WCTasksResponse,
  WCSummary,
  WCInsights,
  WCQuarter,
  WCHistoryEntry,
  WCTransfer,
  WCPerformance,
  TaskComment,
} from '@/services/workcenter';
import { MentionTextarea, MentionContent, MentionUser } from '@/components/ui/MentionTextarea';
import { PriorityBadge, PriorityPicker, canSetPriority } from '@/components/timeline/PriorityChip';
import type { Priority } from '@/services/timeline';
import { UserProfile as UserType, Project } from '@/types';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import {
  Plus,
  CheckCircle,
  CheckCircle2,
  Paperclip,
  Send,
  Reply,
  Check,
  Pencil,
  Clock,
  AlertTriangle,
  Loader2,
  Search,
  ChevronDown,
  Calendar,
  Users,
  Trash,
  Edit,
  Edit3,
  History,
  ArrowRightLeft,
  Eye,
  X,
  BarChart3,
  MessageSquare,
  List,
  LayoutGrid,
  Timer,
  TrendingUp,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Star,
  Filter,
  MoreVertical,
  Activity,
  Layers,
  Sparkles,
  ArrowRight,
  Info,
  Mail,
  Phone,
  Github,
  Linkedin,
  Target as TargetIcon,
  Building2,
  CornerDownRight,
  Link2,
  GripVertical,
  ChevronRight,
  FolderKanban,
} from 'lucide-react';

/* ─── Constants ───────────────────────────────────────────────────────────── */

const STATUS_COLS = [
  { key: 'in_progress', label: 'In Progress', color: 'text-accent-blue', bg: 'bg-accent-blue/10' },
  { key: 'completed', label: 'Done', color: 'text-accent-green', bg: 'bg-accent-green/10' },
  { key: 'blocked', label: 'On Hold', color: 'text-accent-red', bg: 'bg-accent-red/10' },
] as const;

const STATUS_OPTIONS = [
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Done' },
  { value: 'blocked', label: 'On Hold' },
];

const PRIORITY_OPTIONS = [
  { value: 'P1', label: 'P1', color: 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-500/30' },
  { value: 'P2', label: 'P2', color: 'text-amber-700 dark:text-amber-300 bg-amber-500/15 border-amber-500/30' },
  { value: 'P3', label: 'P3', color: 'text-sky-700 dark:text-sky-300 bg-sky-500/15 border-sky-500/30' },
];

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

const getPriorityColor = (p: string) =>
  PRIORITY_OPTIONS.find(o => o.value === p)?.color ?? 'text-text-muted bg-slate-100 dark:bg-slate-800 border-border-subtle';

const getStatusLabel = (s: string) =>
  STATUS_COLS.find(c => c.key === s)?.label ?? s;

const getStatusDot = (s: string) =>
  STATUS_COLS.find(c => c.key === s)?.color ?? 'text-text-muted';

function timeAgo(iso: string | null): string {
  return accurateTimeAgo(iso);
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The department prefix is whatever the API says (the department's short code). No special cases here.
function getDeptDisplayCode(dept?: { name?: string | null; short_code?: string | null } | null): string {
  if (!dept) return '';
  const sc = (dept.short_code || '').trim().replace(/^#+/, '').toUpperCase();
  if (sc) return sc;
  const words = (dept.name || '').split(/[^A-Za-z0-9]+/).filter(w => w && !['and', 'of', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length >= 2) return words.slice(0, 4).map(w => w[0].toUpperCase()).join('');
  return (words[0] || '').slice(0, 4).toUpperCase();
}

/** The full code of a task (e.g. PROD-1.2.3) or undefined when it is not linked to an objective. */
function linkCode(link?: TaskLinkInfo | null): string | undefined {
  if (!link) return undefined;
  return link.full_code || link.project_code || undefined;
}

const statusLabelOf = (s: string) => (s === 'completed' ? 'Done' : s === 'blocked' ? 'On Hold' : s === 'in_progress' ? 'In Progress' : s);


/* ─── Main Execution Hub Component ────────────────────────────────────────── */

export default function TaskCenterPage() {
  const { userProfile } = useStore();

  // Data State
  const [tasks, setTasks] = useState<WCTask[]>([]);
  const [taskFilterTab, setTaskFilterTab] = useState<'all' | 'my'>('all');
  const [totalTasks, setTotalTasks] = useState(0);
  const [summary, setSummary] = useState<WCSummary | null>(null);
  const [insights, setInsights] = useState<WCInsights | null>(null);
  const [quarters, setQuarters] = useState<WCQuarter[]>([]);
  const linkable = useLinkableObjectives();
  const loadDataRef = useRef<(() => void) | null>(null);
  // Make sure the Task Center has a tab for the quarter we are in (e.g. "FY27 - Q3"); reload if one was added.
  useEffect(() => {
    departmentTargetsService.ensureTaskQuarter().then(r => { if (r.created) loadDataRef.current?.(); }).catch(() => {});
    refreshTaskFeatures();
  }, []);
  const openFromLinkRef = useRef<((t: { id: number }) => void) | null>(null);
  // Deep links (/workcenter?task=ID, or the 'cos:open-task' event from the quick bar): open the panel,
  // scroll the row or card into view and flash it.
  const [reveal, setReveal] = useState<{ id: number; n: number } | null>(null);
  const revealSeq = useRef(0);
  const revealTask = useCallback((id: number) => { revealSeq.current += 1; setReveal({ id, n: revealSeq.current }); }, []);
  useEffect(() => {
    const onOpenTask = (e: Event) => {
      const id = Number((e as CustomEvent).detail?.id);
      if (!id) return;
      setActiveTab('workspace');
      openFromLinkRef.current?.({ id });
      revealTask(id);
    };
    window.addEventListener('cos:open-task', onOpenTask);
    return () => window.removeEventListener('cos:open-task', onOpenTask);
  }, [revealTask]);
  useEffect(() => {
    const handleUrlCheck = () => {
      const params = new URLSearchParams(window.location.search);
      const id = Number(params.get('task'));
      const tab = params.get('tab');
      if (tab === 'updates') {
        setDetailDefaultTab('updates');
      }
      if (tab === 'objectives' || tab === 'dashboard') {
        setActiveTab(tab);
      }
      if (id) {
        setTimeout(() => {
          if (tab === 'updates') setDetailDefaultTab('updates');
          openFromLinkRef.current?.({ id });
          revealTask(id);
        }, 50);
      }
    };
    handleUrlCheck();
    window.addEventListener('popstate', handleUrlCheck);
    return () => window.removeEventListener('popstate', handleUrlCheck);
  }, [revealTask]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [allUsers, setAllUsers] = useState<UserType[]>([]);

  // Department (##) Explorer & task-link badges
  const [boardDepts, setBoardDepts] = useState<BoardDepartment[]>([]);
  const [boardQuarter, setBoardQuarter] = useState<{ fiscal_year: number; quarter_number: number; short: string } | null>(null);
  const [showDeptExplorer, setShowDeptExplorer] = useState(false);
  const [activeDeptId, setActiveDeptId] = useState<number | null>(null);
  const [deptFilterId, setDeptFilterId] = useState<number | null>(null);
  const [taskLinksMap, setTaskLinksMap] = useState<Record<string, TaskLinkInfo>>({});
  const [deptObjectivePanelId, setDeptObjectivePanelId] = useState<number | null>(null);
  const [newDeptTargetForm, setNewDeptTargetForm] = useState<{ deptId: number; parentId: number | null; nextNum: string } | null>(null);
  const [newDeptTargetTitle, setNewDeptTargetTitle] = useState('');
  const [newDeptTargetOwner, setNewDeptTargetOwner] = useState('');
  const [newDeptTargetProject, setNewDeptTargetProject] = useState('');
  const [newDeptTargetDeadline, setNewDeptTargetDeadline] = useState('');
  const [savingDeptTarget, setSavingDeptTarget] = useState(false);

  // Filters State
  const globalSearchQuery = useStore((s) => s.searchQuery);
  const [selectedQuarterId, setSelectedQuarterId] = useState<number | null>(null);
  const [projectFilter, setProjectFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const effectiveSearch = (searchQuery || globalSearchQuery || '').trim();
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [viewMode, setViewMode] = useState<'kanban' | 'timeline' | 'calendar' | 'gantt' | 'table' | 'workload' | 'analytics'>('kanban');
  const [activeTab, setActiveTab] = useState<'workspace' | 'objectives' | 'dashboard'>('workspace');
  const [defaultNewTaskStatus, setDefaultNewTaskStatus] = useState<string>('todo');

  // "PROD-1.1.2" or "prod 1.1" in the search box finds that task by its code (the server can't, so we skip its title search).
  const knownDeptCodes = useMemo(() => new Set(boardDepts.map(d => getDeptDisplayCode(d))), [boardDepts]);
  const codeQuery = useMemo(() => {
    const m = CODE_RE.exec(effectiveSearch);
    return m && m[2] && knownDeptCodes.has(m[1].toUpperCase()) ? normalizeCode(effectiveSearch) : '';
  }, [effectiveSearch, knownDeptCodes]);
  const serverSearch = useMemo(() => {
    const q = searchQuery.trim();
    if (!q || q.startsWith('##') || codeQuery) return '';
    return searchQuery;
  }, [searchQuery, codeQuery]);

  const filteredTasks = useMemo(() => {
    const byTab = (() => {
      if (taskFilterTab === 'all') return tasks;
      if (!userProfile || !userProfile.id) return tasks;

      const list: any[] = [];
      const seenIds = new Set<number>();

      const collectMyTasks = (t: any, parentTitle?: string, projId?: number | null, projName?: string | null, parentDeadline?: string | null, parentPriority?: string | null) => {
        if (!t || !t.id) return;
        const tProjId = t.project_id || projId;
        const tProjName = t.project_name || projName;
        const tDeadline = t.deadline || parentDeadline;
        const tPriority = t.priority || parentPriority;
        if (t.assigned_to_id != null && String(t.assigned_to_id) === String(userProfile.id)) {
          if (!seenIds.has(Number(t.id))) {
            seenIds.add(Number(t.id));
            list.push({
              ...t,
              parent_title: t.parent_title || parentTitle,
              project_id: tProjId,
              project_name: tProjName,
              deadline: tDeadline,
              priority: tPriority,
              assigned_to_name: t.assigned_to_name || userProfile.name,
              assigned_to_avatar: t.assigned_to_avatar || userProfile.avatar,
              subtasks: [],
            });
          }
        }
        if (t.subtasks && Array.isArray(t.subtasks)) {
          t.subtasks.forEach((st: any) => collectMyTasks(st, t.title, tProjId, tProjName, tDeadline, tPriority));
        }
      };

      tasks.forEach(task => collectMyTasks(task));
      return list;
    })();

    const activeFilterDept = deptFilterId;
    const hashQuery = !codeQuery && effectiveSearch.startsWith('##') ? effectiveSearch.slice(2).toLowerCase() : '';
    const textQuery = !codeQuery && !effectiveSearch.startsWith('##') ? effectiveSearch.toLowerCase() : '';
    const activeProj = projectFilter.trim();
    if (!activeFilterDept && !hashQuery && !textQuery && !activeProj && !codeQuery) return byTab;

    const codeMatches = (code?: string) => {
      if (!code) return false;
      const c = normalizeCode(code);
      return c === codeQuery || c.startsWith(codeQuery + '.');
    };
    const matchesCodeTree = (item: any): boolean =>
      codeMatches(linkCode(taskLinksMap[String(item.id)])) || (Array.isArray(item.subtasks) && item.subtasks.some((st: any) => matchesCodeTree(st)));

    const matchesProjectTree = (item: any): boolean => {
      if (!item) return false;
      const itemLink = taskLinksMap[String(item.id)];
      if (activeProj === '__all__') {
        if (item.project_id || itemLink?.project_id) return true;
      } else if (String(item.project_id || '') === activeProj || String(itemLink?.project_id || '') === activeProj) {
        return true;
      }
      return Array.isArray(item.subtasks) && item.subtasks.some((st: any) => matchesProjectTree(st));
    };

    return byTab.filter(t => {
      const link = taskLinksMap[String(t.id)];
      if (activeProj && !matchesProjectTree(t)) return false;
      if (activeFilterDept && link?.department?.id !== activeFilterDept) return false;
      if (codeQuery && !matchesCodeTree(t)) return false;
      if (hashQuery) {
        if (!link) return false;
        const matchHash = (
          (link.department.short_code || '').toLowerCase().includes(hashQuery) ||
          link.department.name.toLowerCase().includes(hashQuery)
        );
        if (!matchHash) return false;
      }
      if (textQuery) {
        const matchesTextNode = (node: any): boolean => {
          const nLink = taskLinksMap[String(node.id)];
          const hay = [
            node.title,
            node.description,
            node.assigned_to_name,
            node.assigned_by_name,
            node.project_name,
            node.deadline,
            node.scheduled_date,
            nLink?.department?.name,
            nLink?.department?.short_code,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (hay.includes(textQuery)) return true;
          return Array.isArray(node.subtasks) && node.subtasks.some((st: any) => matchesTextNode(st));
        };
        if (!matchesTextNode(t)) return false;
      }
      return true;
    });
  }, [tasks, taskFilterTab, userProfile, deptFilterId, projectFilter, effectiveSearch, codeQuery, taskLinksMap]);



  // Multi-select (Grouped + List views) and the little messages with Undo
  const visibleOrder = useMemo(() => {
    const done = (t: WCTask) => t.status === 'completed' || t.status === 'done';
    if (viewMode === 'kanban') {
      // same order the Grouped view draws: In Progress, Done, On Hold
      return [
        ...filteredTasks.filter(t => !done(t) && t.status !== 'blocked'),
        ...filteredTasks.filter(done),
        ...filteredTasks.filter(t => t.status === 'blocked'),
      ].map(t => t.id);
    }
    return filteredTasks.map(t => t.id);
  }, [filteredTasks, viewMode]);
  const selection = useTaskSelection(visibleOrder, activeTab === 'workspace' && (viewMode === 'kanban' || viewMode === 'table'));
  const [toast, setToast] = useState<ToastData | null>(null);
  const toastSeq = useRef(0);
  const showToast = useCallback((message: string, opts: { undo?: ToastData['undo']; tone?: 'ok' | 'error' } = {}) => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, message, ...opts });
  }, []);
  const [bulkBusy, setBulkBusy] = useState(false);
  // "Move deadline" dialog: from the bulk bar, a calendar drop, the edit form, or the task panel
  const [moveDialog, setMoveDialog] = useState<{ ids: number[]; current?: string | null; presetDate?: string | null; title?: string; reopenId?: number } | null>(null);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateEdit, setShowCreateEdit] = useState(false);
  const [editingTask, setEditingTask] = useState<WCTask | null>(null);
  const [createSubtaskForParent, setCreateSubtaskForParent] = useState<WCTask | null>(null);
  const [selectedTask, setSelectedTask] = useState<WCTask | null>(null);
  const [detailDefaultTab, setDetailDefaultTab] = useState<'details' | 'updates' | 'history' | 'transfers'>('details');
  const [detailOpen, setDetailOpen] = useState(false);
  const [transferTask, setTransferTask] = useState<WCTask | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  // Quarter Create Dialog state
  const [showQuarterModal, setShowQuarterModal] = useState(false);
  const [editingQuarter, setEditingQuarter] = useState<WCQuarter | null>(null);
  const [newQuarterForm, setNewQuarterForm] = useState({
    name: '',
    fiscal_year: 2026,
    quarter_number: 2,
    start_date: '2026-07-01',
    end_date: '2026-09-30',
    goals: '',
    status: 'planning',
  });

  // Performance Detail modal state
  const [perfViewUser, setPerfViewUser] = useState<UserType | null>(null);
  const [perfData, setPerfData] = useState<WCPerformance | null>(null);
  const [perfLoading, setPerfLoading] = useState(false);

  // ─── Data Loading ───────────────────────────────────────────────────────

  const loadDeptBoard = useCallback(() => {
    departmentTargetsService.board()
      .then(b => {
        setBoardDepts(b.departments || []);
        setBoardQuarter(b.quarter || null);
      })
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [tasksRes, summaryData, insightsData, quartersData, projectsData, usersData, boardData] = await Promise.all([
        workcenterService.getTasks({
          quarter_id: selectedQuarterId ?? undefined,
          search: serverSearch || undefined,
          status: statusFilter || undefined,
          priority: priorityFilter || undefined,
          page_size: 500
        }),
        workcenterService.getSummary(selectedQuarterId ?? undefined).catch(() => null),
        workcenterService.getInsights(selectedQuarterId ?? undefined).catch(() => null),
        workcenterService.getQuarters().catch(() => []),
        projectsService.getProjects().catch(() => []),
        usersService.getUsers().catch(() => []),
        departmentTargetsService.board().catch(() => null),
      ]);

      let filtered = tasksRes.tasks || [];
        if (statusFilter === 'pending') {
          filtered = filtered.filter((t:any) => t.status !== 'completed' && t.status !== 'done');
        } else if (statusFilter === 'overdue') {
          const now = new Date().toISOString().split('T')[0];
          filtered = filtered.filter((t:any) => t.status !== 'completed' && t.status !== 'done' && t.deadline && t.deadline < now);
        }
        setTasks(filtered);
      setTotalTasks(tasksRes.total || 0);
      setSummary(summaryData);
      setInsights(insightsData);
      setQuarters(quartersData || []);
      setProjects(projectsData || []);
      setAllUsers(usersData || []);
      if (boardData) {
        setBoardDepts(boardData.departments || []);
        setBoardQuarter(boardData.quarter || null);
      }

      // Collect all task + subtask IDs for department link / hierarchical code badges
      const ids: number[] = [];
      const walkIds = (arr: any[]) => {
        for (const item of arr || []) {
          if (item?.id) ids.push(Number(item.id));
          if (item?.subtasks?.length) walkIds(item.subtasks);
        }
      };
      walkIds(filtered);
      if (ids.length > 0) {
        departmentTargetsService.taskLinks(ids.slice(0, 450))
          .then(setTaskLinksMap)
          .catch(() => {});
      } else {
        setTaskLinksMap({});
      }

      if (!selectedQuarterId && quartersData && quartersData.length > 0) {
        const active = quartersData.find(q => q.status === 'active') || quartersData[0];
        if (active) setSelectedQuarterId(active.id);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load execution data');
    } finally {
      setLoading(false);
    }
  }, [selectedQuarterId, serverSearch, statusFilter, priorityFilter]);
  loadDataRef.current = loadData;

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Scroll to and flash the task a deep link asked for, once the list has loaded.
  const revealDone = useRef(0);
  useEffect(() => {
    if (!reveal || loading || revealDone.current === reveal.n) return;
    if (activeTab !== 'workspace') { setActiveTab('workspace'); return; }
    revealDone.current = reveal.n;
    revealTaskElement(reveal.id);
  }, [reveal, loading, activeTab]);

  useEffect(() => {
    const handleGlobalTaskCreated = () => {
      loadData();
    };
    window.addEventListener('task:created', handleGlobalTaskCreated);
    window.addEventListener('app:refresh', handleGlobalTaskCreated);
    return () => {
      window.removeEventListener('task:created', handleGlobalTaskCreated);
      window.removeEventListener('app:refresh', handleGlobalTaskCreated);
    };
  }, [loadData]);

  // Load performance detail when selected
  useEffect(() => {
    if (perfViewUser) {
      setPerfLoading(true);
      workcenterService.getPerformance(Number(perfViewUser.id), selectedQuarterId ?? undefined)
        .then(setPerfData)
        .catch(() => setPerfData(null))
        .finally(() => setPerfLoading(false));
    }
  }, [perfViewUser, selectedQuarterId]);

  const handleAddTaskInStatus = (status: string) => {
    setDefaultNewTaskStatus(status);
    setEditingTask(null);
    setShowCreateEdit(true);
  };

  const handleCreateTask = async (payload: any) => {
    const mainTaskPayload = { ...payload };
    const subtasksToCreate = mainTaskPayload.subtasks || [];
    const objectiveId = mainTaskPayload.cos_objective_id || '';
    delete mainTaskPayload.subtasks;
    delete mainTaskPayload.cos_objective_id;
    delete mainTaskPayload.cos_objective_prev;
    const featureId = mainTaskPayload.cos_feature_id || '';
    delete mainTaskPayload.cos_feature_id;
    delete mainTaskPayload.cos_feature_prev;

    const mainTask = await workcenterService.createTask(mainTaskPayload);
    await syncTaskObjective(mainTask?.id, objectiveId, '').catch(console.error);
    await syncTaskFeature(mainTask?.id, featureId, '').catch(console.error);

    if (subtasksToCreate.length > 0 && mainTask && mainTask.id) {
      const subtaskPromises = subtasksToCreate.map((st: any) => {
        return workcenterService.createTask({
          ...st,
          project_id: mainTask.project_id || undefined,
          quarter_id: mainTask.quarter_id || undefined,
          parent_id: mainTask.id,
        });
      });
      await Promise.all(subtaskPromises);
    }
    await loadData();
  };

  const handleEditTask = async (payload: any) => {
    if (!editingTask) return;
    const { cos_objective_id = '', cos_objective_prev = '', cos_feature_id = '', cos_feature_prev = '', subtasks: _subtasks, ...rest } = payload;
    const task = editingTask;
    // The first deadline is set here; moving an existing one needs a reason, so it goes through the Move deadline dialog.
    const existing = (task.deadline || '').slice(0, 10);
    const wanted = (rest.deadline || '').slice(0, 10);
    const deadlineMoved = !!existing && !!wanted && wanted !== existing;
    if (existing) delete rest.deadline;
    if ((rest.status === 'completed' || rest.status === 'done') && !rest.actual_completion_date && !task.actual_completion_date) {
      rest.actual_completion_date = todayStr();
    }
    const updatedTask = await workcenterService.updateTask(task.id, {
      ...rest,
      parent_id: rest.parent_id ? Number(rest.parent_id) : 0,
    });
    if (selectedTask && selectedTask.id === task.id && updatedTask) {
      setSelectedTask(prev => (prev ? { ...prev, ...updatedTask } : updatedTask));
    }
    await syncTaskObjective(task.id, cos_objective_id, cos_objective_prev).catch(console.error);
    await syncTaskFeature(task.id, cos_feature_id, cos_feature_prev).catch(console.error);
    await loadData();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('task:created'));
      window.dispatchEvent(new CustomEvent('cos:changed'));
    }
    if (deadlineMoved) {
      const code = linkCode(taskLinksMap[String(task.id)]);
      setMoveDialog({ ids: [task.id], current: existing, presetDate: wanted, title: `${code ? code + ' ' : ''}${task.title}` });
    }
  };

  const handleMoveTaskToParent = async (taskId: number, parentId: number | null) => {
    try {
      await workcenterService.updateTask(taskId, { parent_id: parentId ?? 0 });
      await loadData();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
    } catch (err: any) {
      alert(err.message || 'Failed to move task');
    }
  };

  const handleBulkMoveParent = async (taskIds: number[], parentId: number | null) => {
    if (!taskIds.length) return;
    try {
      await workcenterService.bulkUpdateParent(taskIds, parentId);
      await loadData();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
    } catch (err: any) {
      alert(err.message || 'Failed to move selected tasks');
    }
  };

  const handleCreateDeptTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptTargetForm || !newDeptTargetTitle.trim() || !boardQuarter) return;
    setSavingDeptTarget(true);
    try {
      await departmentTargetsService.createObjective({
        department_id: newDeptTargetForm.deptId,
        fiscal_year: boardQuarter.fiscal_year,
        quarter_number: boardQuarter.quarter_number,
        parent_id: newDeptTargetForm.parentId,
        title: newDeptTargetTitle.trim(),
        owner_id: newDeptTargetOwner ? Number(newDeptTargetOwner) : null,
        project_id: newDeptTargetProject ? Number(newDeptTargetProject) : null,
        deadline: newDeptTargetDeadline || null,
      });
      setNewDeptTargetForm(null);
      setNewDeptTargetTitle('');
      setNewDeptTargetOwner('');
      setNewDeptTargetProject('');
      setNewDeptTargetDeadline('');
      await loadData();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
    } catch (err: any) {
      alert(err.message || 'Could not create target');
    } finally {
      setSavingDeptTarget(false);
    }
  };

  const handleDeleteTask = async (id: number) => {
    if (!confirm('Are you sure you want to delete this task?')) return;
    await workcenterService.deleteTask(id);
    await loadData();
    setDetailOpen(false);
    setSelectedTask(null);
  };

  const statusUndoRef = useRef<{ id: number; prev: string } | null>(null);
  const [blockingTaskInfo, setBlockingTaskInfo] = useState<{ id: number; status: string } | null>(null);
  const [completeTaskOpen, setCompleteTaskOpen] = useState(false);
  const [completingTaskId, setCompletingTaskId] = useState<number | null>(null);
  const [taskExtendedTime, setTaskExtendedTime] = useState('');
  const [blockReason, setBlockReason] = useState('');

  const handleConfirmBlock = async () => {
    if (!blockingTaskInfo) return;
    await workcenterService.updateStatus(blockingTaskInfo.id, blockingTaskInfo.status, blockReason);
    const taskId = blockingTaskInfo.id;
    setBlockingTaskInfo(null);
    setBlockReason('');
    await loadData();
    if (selectedTask && selectedTask.id === taskId) {
      await handleSelectTask({ id: taskId });
    }
    const u = statusUndoRef.current;
    if (u && u.id === taskId) showToast('Put on hold', { undo: () => undoStatuses({ [taskId]: u.prev }) });
  };

  const handleStatusChange = async (id: number, status: string) => {
    if (status === 'blocked') {
      setBlockingTaskInfo({ id, status });
      setBlockReason('');
      return;
    }
    if (status === 'completed') {
      setCompletingTaskId(id);
      setTaskExtendedTime('');
      setCompleteTaskOpen(true);
      return;
    }
    await workcenterService.updateStatus(id, status);
    await loadData();
    if (selectedTask && selectedTask.id === id) {
      await handleSelectTask({ id });
    }
  };

  const handleSelectTask = async (taskItem: { id: number }) => {
    // Open modal instantly with cached list information!
    setDetailOpen(true);
    const localTask = tasks.find(t => t.id === taskItem.id) || (taskItem as WCTask);
    setSelectedTask(localTask);
    try {
      const fullTask = await workcenterService.getTask(taskItem.id);
      setSelectedTask(fullTask);
    } catch (err) {
      console.error('Failed to load task details:', err);
    }
  };

  openFromLinkRef.current = handleSelectTask;

  // ─── Change things where you are: status, deadline, assignee (instant, with Undo) ──────────────

  const refreshOpenTask = async (ids: number[]) => {
    if (selectedTask && ids.includes(selectedTask.id)) {
      try { setSelectedTask(await workcenterService.getTask(selectedTask.id)); } catch { /* keep what we have */ }
    }
  };

  const undoStatuses = async (prevById: Record<number, string>) => {
    const groups = new Map<string, number[]>();
    Object.entries(prevById).forEach(([id, st]) => {
      const k = normStatus(st);
      groups.set(k, [...(groups.get(k) || []), Number(id)]);
    });
    for (const [st, ids] of Array.from(groups.entries())) {
      setTasks(p => patchTasks(p, new Set(ids), () => ({ status: st })));
      if (ids.length === 1) await workcenterService.updateStatus(ids[0], st);
      else await workcenterService.bulkUpdateStatus(ids, st);
    }
    await loadData();
    await refreshOpenTask(Object.keys(prevById).map(Number));
  };

  /** One or many tasks to a new status. Instant on screen; rolls back if the server says no. */
  const quickStatus = async (ids: number[], status: string) => {
    const target = normStatus(status);
    const byId = new Map<number, any>(flattenTasks(tasks).map(t => [t.id, t]));
    const changing = Array.from(new Set(ids)).filter(id => byId.has(id) && normStatus(byId.get(id).status) !== target);
    if (!changing.length) return;
    if (changing.length === 1 && (target === 'blocked' || target === 'completed')) {
      // these two ask a question first (why on hold / when it finished)
      statusUndoRef.current = { id: changing[0], prev: byId.get(changing[0]).status };
      await handleStatusChange(changing[0], target);
      return;
    }
    const prevById: Record<number, string> = {};
    changing.forEach(id => { prevById[id] = byId.get(id).status; });
    setTasks(p => patchTasks(p, new Set(changing), (t: any) => ({
      status: target,
      ...(target === 'completed' ? { progress: 100, actual_completion_date: (t.actual_completion_date || '').slice(0, 10) || todayStr() } : {}),
    })));
    try {
      if (changing.length === 1) await workcenterService.updateStatus(changing[0], target);
      else await workcenterService.bulkUpdateStatus(changing, target);
    } catch (e: any) {
      setTasks(p => patchTasks(p, new Set(changing), (t: any) => ({ status: prevById[t.id] })));
      showToast(e?.message || 'Could not change the status.', { tone: 'error' });
      return;
    }
    loadData();
    refreshOpenTask(changing);
    showToast(
      changing.length === 1 ? `Moved to ${statusLabelOf(target)}` : `${changing.length} tasks moved to ${statusLabelOf(target)}`,
      { undo: () => undoStatuses(prevById) },
    );
  };

  /** A deadline was moved through the dialog (one task, a bulk move or a calendar drop). */
  const onDeadlineMoved = (r: ExtendResult) => {
    loadData();
    refreshOpenTask(r.ids);
    const n = r.ids.length;
    const msg = n === 1
      ? (r.new_date ? `Deadline moved to ${fmtDay(r.new_date)}` : 'Deadline moved')
      : `${n} deadlines moved${r.shift_days ? ` by ${r.shift_days} day${r.shift_days > 1 ? 's' : ''}` : r.new_date ? ` to ${fmtDay(r.new_date)}` : ''}`;
    const byOld: Record<string, number[]> = {};
    Object.entries(r.previous || {}).forEach(([id, d]) => { if (d) (byOld[d.slice(0, 10)] ||= []).push(Number(id)); });
    const dates = Object.keys(byOld);
    showToast(msg, dates.length ? {
      undo: async () => {
        for (const d of dates) await timelineService.extendTasks(byOld[d], 'Undo', { new_date: d });
        await loadData();
        await refreshOpenTask(r.ids);
      },
    } : {});
  };

  /** A task (or the selection) was dropped on a calendar day. */
  const dropOnDay = async (ids: number[], day: string) => {
    const byId = new Map<number, any>(flattenTasks(tasks).map(t => [t.id, t]));
    const list = ids.map(id => byId.get(id)).filter(Boolean);
    const withDate = list.filter(t => t.deadline && t.deadline.slice(0, 10) !== day);
    const noDate = list.filter(t => !t.deadline);
    if (noDate.length) {
      // first deadline: no reason needed
      setTasks(p => patchTasks(p, new Set(noDate.map(t => t.id)), () => ({ deadline: day, original_deadline: day })));
      const errs = (await Promise.all(noDate.map(t => workcenterService.updateTask(t.id, { deadline: day }).then(() => '').catch((e: any) => e?.message || 'Failed')))).filter(Boolean);
      if (errs.length) showToast(errs[0], { tone: 'error' });
      else showToast(noDate.length === 1 ? `Deadline set to ${fmtDay(day)}` : `${noDate.length} deadlines set to ${fmtDay(day)}`);
      loadData();
    }
    if (withDate.length) {
      const only = withDate.length === 1 ? withDate[0] : null;
      const code = only ? linkCode(taskLinksMap[String(only.id)]) : undefined;
      setMoveDialog({
        ids: withDate.map(t => t.id),
        current: only?.deadline,
        presetDate: day,
        title: only ? `${code ? code + ' ' : ''}${only.title}` : `${withDate.length} tasks`,
      });
    }
  };

  // Bulk actions from the floating bar
  const selIds = () => Array.from(selection.selected);

  const bulkMoveDeadline = () => {
    const ids = selIds();
    const flat = new Map<number, any>(flattenTasks(tasks).map(t => [t.id, t]));
    const only = ids.length === 1 ? flat.get(ids[0]) : null;
    const code = only ? linkCode(taskLinksMap[String(only.id)]) : undefined;
    setMoveDialog({ ids, current: only?.deadline, title: only ? `${code ? code + ' ' : ''}${only.title}` : `${ids.length} tasks` });
  };

  const bulkReassign = async (userId: number) => {
    const ids = selIds();
    const flat = new Map<number, any>(flattenTasks(tasks).map(t => [t.id, t]));
    const prev: Record<number, number | null> = {};
    ids.forEach(id => { prev[id] = flat.get(id)?.assigned_to_id ?? null; });
    const person = allUsers.find(u => Number(u.id) === userId);
    setTasks(p => patchTasks(p, new Set(ids), () => ({ assigned_to_id: userId || null, assigned_to_name: person?.name || null, assigned_to_avatar: person?.avatar || null })));
    setBulkBusy(true);
    const failed = await workcenterService.reassignTasks(ids, userId);
    setBulkBusy(false);
    loadData();
    if (failed.length) {
      showToast(`${failed.length} of ${ids.length} could not be reassigned: ${failed[0].error}`, { tone: 'error' });
      return;
    }
    refreshOpenTask(ids);
    showToast(`${ids.length} task${ids.length > 1 ? 's' : ''} given to ${person?.name || 'no one'}`, {
      undo: async () => {
        await Promise.all(ids.map(id => workcenterService.updateTask(id, { assigned_to_id: prev[id] ?? 0 }).catch(() => null)));
        await loadData();
      },
    });
  };

  const bulkNest = async (parentId: number) => {
    const ids = selIds();
    setBulkBusy(true);
    try {
      await workcenterService.bulkUpdateParent(ids, parentId);
      await loadData();
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task:created'));
      selection.clear();
      showToast(`${ids.length} task${ids.length > 1 ? 's' : ''} are now subtasks`);
    } catch (e: any) {
      showToast(e?.message || 'Could not make them subtasks.', { tone: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkLink = async (objectiveId: number) => {
    const ids = selIds();
    const obj = linkable.objectives.find(o => o.id === objectiveId);
    setBulkBusy(true);
    const errs: string[] = [];
    for (const id of ids) {   // one at a time: each task takes the next number under the objective
      try { await departmentTargetsService.linkTask(objectiveId, id); } catch (e: any) { errs.push(e?.message || 'Failed'); }
    }
    setBulkBusy(false);
    await loadData();
    const label = obj ? (obj.full_code || obj.code || obj.title) : 'the objective';
    if (errs.length) showToast(`${ids.length - errs.length} linked, ${errs.length} failed: ${errs[0]}`, { tone: 'error' });
    else showToast(`${ids.length} task${ids.length > 1 ? 's' : ''} linked to ${label}`);
  };

  const bulkParentOptions = useMemo(() => {
    if (!selection.count) return [];
    return tasks.filter(t => !selection.selected.has(t.id)).map(t => {
      const c = linkCode(taskLinksMap[String(t.id)]);
      return { id: t.id, label: `${c ? c + '  ' : ''}${t.title}`, sub: t.assigned_to_name || undefined };
    });
  }, [selection.count, selection.selected, tasks, taskLinksMap]);
  const bulkObjectiveOptions = useMemo(() => linkable.objectives.map(o => ({
    id: o.id, label: `${o.full_code || o.code || ''} ${o.title}`.trim(), sub: o.department.name,
  })), [linkable.objectives]);
  const bulkPeopleOptions = useMemo(() => allUsers.map(u => ({ id: Number(u.id), label: u.name })), [allUsers]);

  const handleTransfer = async (taskId: number, payload: any) => {
    await workcenterService.transferTask(taskId, payload);
    await loadData();
  };

  const handleSaveQuarter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingQuarter) {
        await workcenterService.updateQuarter(editingQuarter.id, {
          name: newQuarterForm.name,
          status: newQuarterForm.status,
          goals: newQuarterForm.goals || undefined,
          start_date: newQuarterForm.start_date || undefined,
          end_date: newQuarterForm.end_date || undefined,
        });
      } else {
        await workcenterService.createQuarter({
          name: newQuarterForm.name,
          fiscal_year: Number(newQuarterForm.fiscal_year),
          quarter_number: Number(newQuarterForm.quarter_number),
          start_date: newQuarterForm.start_date || undefined,
          end_date: newQuarterForm.end_date || undefined,
          goals: newQuarterForm.goals || undefined,
        });
      }
      setShowQuarterModal(false);
      setEditingQuarter(null);
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to save quarter');
    }
  };

  const selectedQuarter = quarters.find(q => q.id === selectedQuarterId);

  // ─── Dynamic Calculations (No Mock Data) ───────────────────────────────

  // 1. Task Health counts dynamically from loaded tasks
  const taskHealthData = useMemo(() => {
    const total = tasks.length;
    if (total === 0) return [
      { name: 'Healthy', value: 0, color: '#10B981' },
      { name: 'At Risk', value: 0, color: '#F59E0B' },
      { name: 'Critical', value: 0, color: '#EF4444' }
    ];
    
    let healthy = 0;
    let atRisk = 0;
    let critical = 0;
    const today = new Date().getTime();

    tasks.forEach(t => {
      if (t.status === 'completed') {
        healthy++;
      } else if (t.status === 'blocked') {
        critical++;
      } else if (t.deadline) {
        const dl = new Date(t.deadline).getTime();
        const diffDays = (dl - today) / (1000 * 3600 * 24);
        if (diffDays < 0) {
          critical++;
        } else if (diffDays <= 3) {
          atRisk++;
        } else {
          healthy++;
        }
      } else {
        healthy++;
      }
    });

    return [
      { name: 'Healthy', value: healthy, color: '#10B981' },
      { name: 'At Risk', value: atRisk, color: '#F59E0B' },
      { name: 'Critical', value: critical, color: '#EF4444' }
    ];
  }, [tasks]);

  const totalHealthCount = taskHealthData.reduce((acc, curr) => acc + curr.value, 0);

  // 2. Recent activity logs (use real insights, fallback to basic list if none)
  const recentActivities = useMemo(() => {
    if (insights && insights.recentActivity && insights.recentActivity.length > 0) {
      return insights.recentActivity;
    }
    return [];
  }, [insights]);

  // 3. Overdue tasks list
  const overdueTasksList = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return tasks
      .filter(t => t.deadline && t.deadline < today && t.status !== 'completed')
      .map(t => {
        const days = Math.floor((new Date(today).getTime() - new Date(t.deadline!).getTime()) / (1000 * 3600 * 24));
        return { ...t, daysOverdue: days };
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [tasks]);

  // 4. Leaders rankings calculated dynamically from performance scores
  const performersList = useMemo(() => {
    if (insights && insights.topPerformers) {
      return insights.topPerformers;
    }
    return [];
  }, [insights]);

  // 5. Calendar days of the current month
  const calendarDays = useMemo(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const numDays = new Date(year, month + 1, 0).getDate();
    
    const days: { day: number; isCurrentMonth: boolean; dateStr: string }[] = [];
    const prevMonthNumDays = new Date(year, month, 0).getDate();
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevMonthNumDays - i;
      const mStr = String(month === 0 ? 12 : month).padStart(2, '0');
      const yStr = String(month === 0 ? year - 1 : year);
      days.push({ day: d, isCurrentMonth: false, dateStr: `${yStr}-${mStr}-${String(d).padStart(2, '0')}` });
    }
    for (let d = 1; d <= numDays; d++) {
      const mStr = String(month + 1).padStart(2, '0');
      days.push({ day: d, isCurrentMonth: true, dateStr: `${year}-${mStr}-${String(d).padStart(2, '0')}` });
    }
    return days;
  }, []);

  const calendarMonthLabel = useMemo(() => {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const d = new Date();
    return `${months[d.getMonth()]} ${d.getFullYear()}`;
  }, []);

  // 6. Gantt view layout percentages relative to the active Quarter duration
  const ganttTasks = useMemo(() => {
    const qStartStr = selectedQuarter?.start_date || '2027-04-01';
    const qEndStr = selectedQuarter?.end_date || '2027-06-30';
    const qStart = new Date(qStartStr).getTime();
    const qEnd = new Date(qEndStr).getTime();
    const qDuration = qEnd - qStart;
    
    return tasks.slice(0, 8).map(t => {
      const tStart = Math.max(qStart, new Date(t.start_date || qStartStr).getTime());
      const tEnd = Math.min(qEnd, new Date(t.deadline || qEndStr).getTime());
      const diff = tEnd - tStart;
      
      const leftPct = qDuration > 0 ? ((tStart - qStart) / qDuration) * 100 : 0;
      const widthPct = qDuration > 0 ? Math.max(15, (diff / qDuration) * 100) : 100;
      
      return {
        ...t,
        left: leftPct,
        width: widthPct
      };
    });
  }, [tasks, selectedQuarter]);

  // 7. Timeline scheduler tasks (Top 4 active/review tasks)
  const timelineTasks = useMemo(() => {
    const list = tasks.filter(t => t.status === 'in_progress' || t.status === 'review');
    const source = list.length > 0 ? list : tasks;
    return source.slice(0, 4).map((t, idx) => ({
      title: t.title,
      dates: t.start_date && t.deadline ? `${t.start_date.slice(5)} - ${t.deadline.slice(5)}` : 'Active Window',
      progress: t.progress || 0,
      color: ['bg-accent-blue', 'bg-accent-purple', 'bg-accent-orange', 'bg-accent-green'][idx % 4]
    }));
  }, [tasks]);

  // 8. Analytics velocity and burndown mapping
  const velocityData = useMemo(() => {
    return quarters.map(q => {
      const count = tasks.filter(t => t.quarter_id === q.id && t.status === 'completed').length;
      return { name: q.name, completed: count };
    });
  }, [tasks, quarters]);

  const burndownData = useMemo(() => {
    const totalActive = tasks.filter(t => t.status !== 'completed').length;
    const completedTasks = tasks.filter(t => t.status === 'completed');
    const tot = totalActive + completedTasks.length;
    return [
      { name: 'Day 1', ideal: tot, actual: tot },
      { name: 'Day 3', ideal: Math.round(tot * 0.8), actual: totalActive + Math.round(completedTasks.length * 0.7) },
      { name: 'Day 5', ideal: Math.round(tot * 0.6), actual: totalActive + Math.round(completedTasks.length * 0.4) },
      { name: 'Day 7', ideal: Math.round(tot * 0.4), actual: totalActive + Math.round(completedTasks.length * 0.2) },
      { name: 'Day 9', ideal: Math.round(tot * 0.2), actual: totalActive },
      { name: 'Day 11', ideal: 0, actual: totalActive }
    ];
  }, [tasks]);

  // 9. AI suggestions generated dynamically from database state
  const aiSuggestions = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    const threeDaysLater = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString().split('T')[0];
    const riskTasks = tasks.filter(t => t.status !== 'completed' && t.deadline && t.deadline >= today && t.deadline <= threeDaysLater);
    const riskCount = riskTasks.length;
    const overdueRiskText = riskCount > 0 
      ? `${riskCount} task${riskCount > 1 ? 's are' : ' is'} at risk of being overdue in the next 3 days. Recommend active review.`
      : "No active tasks are at risk of being overdue in the next 3 days.";

    let maxActiveCount = 0;
    let maxActiveUser: UserType | null = null;
    allUsers.forEach(u => {
      const count = tasks.filter(t => t.assigned_to_id === Number(u.id) && t.status !== 'completed').length;
      if (count > maxActiveCount) {
        maxActiveCount = count;
        maxActiveUser = u;
      }
    });
    const workloadText = maxActiveUser && maxActiveCount > 3
      ? `${(maxActiveUser as UserType).name} is overloaded with ${maxActiveCount} active tasks. Consider redistributing items.`
      : "Team workload is well-balanced. All members have healthy capacity.";

    const inProgTasks = tasks.filter(t => t.status === 'in_progress');
    const longestTask = inProgTasks.sort((a, b) => (b.estimated_hours || 0) - (a.estimated_hours || 0))[0];
    const optimizationText = longestTask
      ? `Break down "${longestTask.title}" into smaller subtasks to speed up the review pipeline.`
      : "All active tasks are structured optimally. No breakdown suggestions.";

    const blockedTask = tasks.find(t => t.status === 'blocked');
    const dependencyText = blockedTask
      ? `"${blockedTask.title}" is currently blocked. Verify blocking dependencies or resource bottlenecks.`
      : "No blocking dependencies or resource bottlenecks detected at this time.";

    return {
      overdueRisk: overdueRiskText,
      workload: workloadText,
      optimization: optimizationText,
      dependency: dependencyText
    };
  }, [tasks, allUsers]);

  // Sparkline SVG path calculator
  const getSparklinePath = (score: number) => {
    const points = [
      18,
      17 - (score * 0.05),
      15 - (score * 0.1),
      13 - (score * 0.08),
      11 - (score * 0.12),
      19 - (score * 0.18)
    ];
    return `M 0 ${points[0]} L 10 ${points[1]} L 20 ${points[2]} L 30 ${points[3]} L 40 ${points[4]} L 50 ${points[5]}`;
  };

  // ─── Loading State ──────────────────────────────────────────────────────

  if (loading && tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3 text-text-muted">
        <Loader2 className="w-8 h-8 animate-spin text-accent-blue" />
        <span className="text-xs font-medium">Loading Execution Engine...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-4 max-w-md mx-auto text-center font-sans">
        <AlertCircle className="w-10 h-10 text-accent-red" />
        <div>
          <h3 className="text-sm font-bold text-text-primary mb-1">Failed to Load</h3>
          <p className="text-[11px] text-text-muted leading-relaxed">{error}</p>
        </div>
        <button onClick={loadData} className="px-4 py-2 bg-accent-blue hover:bg-accent-blue-hover text-white text-xs font-semibold rounded-md shadow transition-colors">Retry</button>
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full min-w-0 font-sans text-text-primary pb-12 animate-fade-in">
      
      {/* Top Header Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle/55">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-text-primary via-accent-purple to-accent-blue bg-clip-text text-transparent flex items-center gap-2 select-none">
            <Layers className="w-5 h-5 text-accent-purple" />
            Execution Hub
          </h1>
          <p className="text-[11px] text-text-secondary font-semibold mt-0.5">Manage tasks, trace milestones, and monitor team performance metrics.</p>
        </div>
        
        <div className="flex bg-background-secondary p-1 border border-border-subtle rounded-xl max-w-fit shadow-sm">
          <button
            onClick={() => setActiveTab('workspace')}
            className={cn(
              "px-4 py-2 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1.5",
              activeTab === 'workspace' ? "bg-accent-blue text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
            )}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Task Board
          </button>
          <button
            onClick={() => setActiveTab('objectives')}
            className={cn(
              "px-4 py-2 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1.5",
              activeTab === 'objectives' ? "bg-accent-blue text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
            )}
          >
            <TargetIcon className="w-3.5 h-3.5" /> {linkable.quarterShort || 'Q3'} Objectives
          </button>
          <button
            onClick={() => setActiveTab('dashboard')}
            className={cn(
              "px-4 py-2 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1.5",
              activeTab === 'dashboard' ? "bg-accent-blue text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
            )}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Performance Dashboard
          </button>
        </div>
      </div>

      {activeTab === 'objectives' ? (
        <ObjectivesBoard selectedProjectId={projectFilter === '__all__' ? '' : projectFilter} />
      ) : activeTab === 'workspace' ? (
        <div className="space-y-6">
          {/* SECTION 2: Quarter Management */}
          <div className="flex flex-col gap-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-text-secondary select-none">Quarter Management</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {quarters.map(q => {
                const isActive = q.id === selectedQuarterId;
                return (
                  <div
                    key={q.id}
                    onClick={() => setSelectedQuarterId(q.id)}
                    className={cn(
                      "bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 cursor-pointer transition-all duration-200 text-left relative group",
                      isActive && "border-accent-blue ring-2 ring-accent-blue/20 bg-accent-blue/5 shadow-[0_0_15px_rgba(59,130,246,0.1)]"
                    )}
                  >
                    <div>
                      <h4 className="text-xs font-bold text-text-primary pr-6">{q.name}</h4>
                      <p className="text-[9px] text-text-muted mt-1">{q.start_date ? `${q.start_date} - ${q.end_date}` : 'Jan 1 - Mar 31, 2027'}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingQuarter(q);
                        setNewQuarterForm({
                          name: q.name,
                          fiscal_year: q.fiscal_year,
                          quarter_number: q.quarter_number,
                          start_date: q.start_date || '',
                          end_date: q.end_date || '',
                          goals: q.goals || '',
                          status: q.status || 'planning',
                        });
                        setShowQuarterModal(true);
                      }}
                      className="absolute top-2 right-2 p-1 text-text-muted hover:text-text-primary rounded-md opacity-0 group-hover:opacity-100 hover:bg-surface-hover transition-opacity"
                      title="Edit Quarter"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <div className="w-full">
                      {q.status === 'active' ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] font-bold text-accent-blue">
                            <span>Active</span>
                            <span>{summary?.quarterProgress ?? 0}% Progress</span>
                          </div>
                          <div className="w-full bg-border-subtle rounded-full h-1.5">
                            <div className="bg-accent-blue h-1.5 rounded-full" style={{ width: `${summary?.quarterProgress ?? 0}%` }} />
                          </div>
                        </div>
                      ) : (
                        <span className="text-[9px] bg-background-primary px-2 py-0.5 border border-border-subtle rounded text-text-secondary font-bold select-none uppercase">
                          {q.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {/* Create Quarter card */}
              <div
                onClick={() => setShowQuarterModal(true)}
                className="border-2 border-dashed border-border-subtle hover:border-text-muted rounded-xl p-4 flex flex-col items-center justify-center h-28 cursor-pointer text-text-muted hover:text-text-primary transition-all duration-200 group"
              >
                <Plus className="w-6 h-6 group-hover:scale-110 transition-transform" />
                <span className="text-[10px] font-extrabold uppercase mt-2 select-none">Create Quarter</span>
              </div>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 bg-background-secondary p-3 rounded-xl border border-border-subtle">
            <div className="flex items-center gap-2 flex-1 min-w-[460px] max-w-xl">
              <input
                type="text"
                placeholder="Search tasks, a code like PROD-1.2, or ##PROD for a department"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (val.trim().startsWith('##')) {
                    setShowDeptExplorer(true);
                    const q = val.trim().slice(2).toLowerCase();
                    if (q) {
                      const match = boardDepts.find(d =>
                        getDeptDisplayCode(d).toLowerCase() === q ||
                        (d.short_code && d.short_code.toLowerCase() === q) ||
                        d.name.toLowerCase().startsWith(q)
                      );
                      if (match) setActiveDeptId(match.id);
                    }
                  }
                }}
                className="bg-background-primary border border-border-subtle text-xs rounded-lg px-3 py-2 text-text-primary outline-none focus:border-accent-blue transition-colors w-full min-w-[200px] flex-1 font-medium"
              />
              <button
                type="button"
                onClick={() => {
                  const next = !showDeptExplorer;
                  setShowDeptExplorer(next);
                  if (next && activeDeptId === null && boardDepts.length > 0) {
                    setActiveDeptId(-1);
                  }
                }}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer",
                  showDeptExplorer || deptFilterId
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-background-primary text-text-primary border-border-subtle hover:border-indigo-500/50"
                )}
                title="Browse all ## Departments, Objectives, Targets, Subtasks & Create Targets directly"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>## Departments</span>
              </button>
              <button
                type="button"
                onClick={() => setProjectFilter(projectFilter === '__all__' ? '' : '__all__')}
                className={cn(
                  "px-3 py-2 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer",
                  projectFilter === '__all__'
                    ? "bg-purple-600 text-white border-purple-600 shadow-xs"
                    : "bg-background-primary text-text-primary border-border-subtle hover:border-purple-500/50"
                )}
                title="Show all Projects with their objectives, tasks, descriptions, progress & follow-ups"
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>All Projects</span>
              </button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-background-primary border border-border-subtle text-xs rounded-lg px-3 py-2 text-text-primary font-bold outline-none cursor-pointer"
              >
                <option value="">All Statuses</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Done</option>
                <option value="blocked">On Hold</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="bg-background-primary border border-border-subtle text-xs rounded-lg px-3 py-2 text-text-primary font-bold outline-none cursor-pointer"
              >
                <option value="">All Priorities</option>
                <option value="P1">🔴 P1 (CEO Priority)</option>
                <option value="P2">🟠 P2 (CEO Priority)</option>
                <option value="P3">🔵 P3 (CEO Priority)</option>
              </select>
              <select
                aria-label="Filter by Project"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className={cn(
                  "bg-background-primary border text-xs rounded-lg px-3 py-2 font-bold outline-none cursor-pointer",
                  projectFilter ? "border-purple-500 text-purple-600 dark:text-purple-400" : "border-border-subtle text-text-primary"
                )}
              >
                <option value="">All Tasks (Default)</option>
                <option value="__all__">All Projects (Full View)</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>

              {/* Task View Toggle Switcher between Grouped Feed and List */}
              <div className="flex bg-background-primary p-0.5 border border-border-subtle rounded-lg ml-2">
                <button
                  onClick={() => setViewMode('kanban')}
                  className={cn(
                    "px-3 py-1.5 text-[10px] font-bold rounded-md transition-colors",
                    viewMode === 'kanban' ? "bg-accent-blue text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
                  )}
                >
                  Grouped
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={cn(
                    "px-3 py-1.5 text-[10px] font-bold rounded-md transition-colors",
                    viewMode === 'table' ? "bg-accent-blue text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
                  )}
                >
                  List
                </button>
                <button
                  onClick={() => setViewMode('calendar')}
                  className={cn(
                    "px-3 py-1.5 text-[10px] font-bold rounded-md transition-colors",
                    viewMode === 'calendar' ? "bg-accent-blue text-white shadow-sm" : "text-text-secondary hover:text-text-primary"
                  )}
                >
                  Calendar
                </button>
              </div>
            </div>
          </div>

          {/* ## DEPARTMENT EXPLORER & DIRECT TARGET/TASK CREATOR */}
          {showDeptExplorer && (
            <div className="bg-background-secondary border border-indigo-500/30 rounded-2xl p-4 space-y-4 shadow-md animate-in fade-in duration-150 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-subtle">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-text-primary flex items-center gap-2">
                      <span>Department Hub (## Shortcuts)</span>
                      {boardQuarter && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-accent-blue/10 text-accent-blue">
                          {boardQuarter.short}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-text-secondary">
                      Select a ##department to see all its objectives, targets (1.1), tasks (1.1.1), subtasks (1.1.1.1), descriptions & follow-ups — or create targets directly here.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {deptFilterId && (
                    <button
                      type="button"
                      onClick={() => setDeptFilterId(null)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-bold cursor-pointer"
                    >
                      Clear Task Board Filter
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowDeptExplorer(false)}
                    className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover cursor-pointer"
                    title="Close Department Hub"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Department ## shortcut pills */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => { setActiveDeptId(-1); setNewDeptTargetForm(null); }}
                  className={cn(
                    "px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer",
                    (activeDeptId === -1 || activeDeptId === null)
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-background-primary text-text-primary border-border-subtle hover:border-indigo-500/50"
                  )}
                >
                  <span>All Departments</span>
                  <span className={cn("text-[10px] opacity-75", (activeDeptId === -1 || activeDeptId === null) ? "text-white" : "text-text-secondary")}>
                    ({boardDepts.length})
                  </span>
                </button>
                {boardDepts.map(d => {
                  const isActive = activeDeptId === d.id;
                  const code = getDeptDisplayCode(d);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => { setActiveDeptId(d.id); setNewDeptTargetForm(null); }}
                      className={cn(
                        "px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer",
                        isActive
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-background-primary text-text-primary border-border-subtle hover:border-indigo-500/50"
                      )}
                    >
                      <span className={cn("font-mono text-[10.5px] px-1.5 py-0.2 rounded", isActive ? "bg-white/20 text-white" : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400")}>
                        ##{code}
                      </span>
                      <span>{d.name}</span>
                      <span className={cn("text-[10px] opacity-75", isActive ? "text-white" : "text-text-secondary")}>
                        ({d.objectives})
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected Department(s) Contents */}
              {(() => {
                const isShowingAllDepts = activeDeptId === -1 || activeDeptId === null;
                const displayDepts = isShowingAllDepts ? boardDepts : boardDepts.filter(d => d.id === activeDeptId);
                if (!displayDepts.length) {
                  return <div className="text-xs text-text-secondary py-3">No departments available.</div>;
                }
                return (
                  <div className="space-y-3">
                    {displayDepts.map(activeDept => {
                      const deptPeople = [activeDept.hod, ...activeDept.members].filter((p, i, a): p is { id: number; name: string; avatar?: string | null } => !!p && a.findIndex(x => x?.id === p.id) === i);
                      const nextObjNum = (activeDept.objectives_tree?.length || 0) + 1;
                      const isFilteringThisDept = deptFilterId === activeDept.id;
                      const deptCode = getDeptDisplayCode(activeDept);

                      return (
                        <div key={activeDept.id} className="space-y-3 bg-background-primary/60 border border-border-subtle rounded-xl p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                                ##{deptCode}
                              </span>
                        <h4 className="text-sm font-extrabold text-text-primary truncate">{activeDept.name}</h4>
                        <span className="text-[11px] text-text-secondary">
                          · {activeDept.hod ? `HOD: ${activeDept.hod.name}` : 'No HOD'} · {activeDept.done}/{activeDept.items} done
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDeptFilterId(isFilteringThisDept ? null : activeDept.id)}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer",
                            isFilteringThisDept
                              ? "bg-accent-blue text-white border-accent-blue"
                              : "bg-background-secondary text-text-primary border-border-subtle hover:border-accent-blue"
                          )}
                        >
                          {isFilteringThisDept ? 'Showing on Board ✓' : 'Filter Task Board by Dept'}
                        </button>
                        {activeDept.can_plan && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewDeptTargetForm({ deptId: activeDept.id, parentId: null, nextNum: String(nextObjNum) });
                              setNewDeptTargetTitle('');
                              setNewDeptTargetProject(projectFilter && projectFilter !== '__all__' ? projectFilter : '');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Create Objective {nextObjNum}
                          </button>
                        )}
                      </div>
                    </div>

                    {activeDept.message && (
                      <div className="text-xs text-text-secondary bg-background-secondary border-l-2 border-indigo-500 px-3 py-2 rounded-r-lg">
                        <span className="font-bold text-text-primary">Quarter Target: </span>{activeDept.message.split('\n')[0]}
                      </div>
                    )}

                    {/* Create Objective / Sub-target inline form */}
                    {newDeptTargetForm && newDeptTargetForm.deptId === activeDept.id && (
                      <form onSubmit={handleCreateDeptTarget} className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold px-2 py-1 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400">
                            {newDeptTargetForm.nextNum}
                          </span>
                          <input
                            autoFocus
                            value={newDeptTargetTitle}
                            onChange={e => setNewDeptTargetTitle(e.target.value)}
                            placeholder={newDeptTargetForm.parentId ? `Target ${newDeptTargetForm.nextNum} title...` : `Objective ${newDeptTargetForm.nextNum} title...`}
                            className="flex-1 min-w-[200px] rounded-lg border border-border-subtle bg-background-primary px-2.5 py-1.5 text-xs text-text-primary outline-none focus:border-indigo-500"
                          />
                          <select
                            value={newDeptTargetOwner}
                            onChange={e => setNewDeptTargetOwner(e.target.value)}
                            className="rounded-lg border border-border-subtle bg-background-primary px-2 py-1.5 text-xs text-text-primary"
                          >
                            <option value="">Owner...</option>
                            {deptPeople.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                          <select
                            value={newDeptTargetProject}
                            onChange={e => setNewDeptTargetProject(e.target.value)}
                            aria-label="Project for target"
                            className="rounded-lg border border-border-subtle bg-background-primary px-2 py-1.5 text-xs text-text-primary"
                          >
                            <option value="">No project</option>
                            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                          <input
                            type="date"
                            value={newDeptTargetDeadline}
                            onChange={e => setNewDeptTargetDeadline(e.target.value)}
                            className="rounded-lg border border-border-subtle bg-background-primary px-2 py-1.5 text-xs text-text-primary"
                          />
                          <button
                            type="submit"
                            disabled={savingDeptTarget || !newDeptTargetTitle.trim()}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {savingDeptTarget ? 'Saving…' : `Create ${newDeptTargetForm.nextNum}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewDeptTargetForm(null)}
                            className="px-2 py-1.5 text-xs text-text-secondary cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Tree of Objectives -> Sub-targets -> Tasks -> Subtasks */}
                    {activeDept.objectives_tree.length === 0 ? (
                      <div className="text-xs text-text-secondary py-2">No objectives or targets under {activeDept.name} yet.</div>
                    ) : (
                      <div className="space-y-2.5">
                        {activeDept.objectives_tree
                          .filter(obj => !projectFilter || projectFilter === '__all__' || String(obj.project_id || '') === projectFilter || obj.children.some(c => String(c.project_id || '') === projectFilter) || obj.tasks.some(t => String(t.project_id || '') === projectFilter))
                          .map((obj, oi) => {
                          const objCode = obj.code || String(oi + 1);
                          const nextSubNum = `${objCode}.${obj.children.length + 1}`;
                          return (
                            <div key={obj.id} className="rounded-xl border border-border-subtle bg-background-secondary overflow-hidden">
                              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-background-primary/40">
                                <button
                                  type="button"
                                  onClick={() => setDeptObjectivePanelId(obj.id)}
                                  className="flex items-center gap-2 text-left min-w-0 flex-1 hover:text-accent-blue cursor-pointer flex-wrap"
                                >
                                  <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-accent-blue/15 text-accent-blue shrink-0">
                                    {objCode}
                                  </span>
                                  <TargetIcon className="w-3.5 h-3.5 text-accent-blue shrink-0" />
                                  <span className="text-xs font-bold text-text-primary truncate">{obj.title}</span>
                                  {obj.project_name && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 shrink-0">
                                      <FolderKanban className="w-2.5 h-2.5" /> {obj.project_name}
                                    </span>
                                  )}
                                  <span className="text-[11px] font-bold text-text-secondary shrink-0">({Math.round(obj.progress)}%)</span>
                                </button>
                                <div className="flex items-center gap-2 shrink-0">
                                  {obj.can_update_progress && !obj.children.length && (
                                    <select
                                      aria-label={`Progress % for ${obj.title}`}
                                      value={Math.round(obj.progress / 5) * 5}
                                      onChange={async e => {
                                        await departmentTargetsService.updateObjective(obj.id, { progress: Number(e.target.value) });
                                        await loadData();
                                      }}
                                      className="text-[11px] font-semibold rounded border border-border-subtle bg-background-primary px-1.5 py-0.5 text-text-primary cursor-pointer"
                                    >
                                      {Array.from({ length: 21 }, (_, k) => k * 5).map(v => <option key={v} value={v}>{v}%</option>)}
                                    </select>
                                  )}
                                  {activeDept.can_plan && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setNewDeptTargetForm({ deptId: activeDept.id, parentId: obj.id, nextNum: nextSubNum });
                                        setNewDeptTargetTitle('');
                                        setNewDeptTargetProject(obj.project_id ? String(obj.project_id) : (projectFilter && projectFilter !== '__all__' ? projectFilter : ''));
                                      }}
                                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline px-2 py-0.5 rounded hover:bg-indigo-500/10 cursor-pointer"
                                    >
                                      + Add Target {nextSubNum}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Direct tasks on Objective */}
                              <div className="pl-6 pr-3 py-1 border-t border-border-subtle/50">
                                <ObjectiveTasks
                                  objectiveId={obj.id}
                                  tasks={obj.tasks}
                                  people={deptPeople}
                                  onChanged={loadData}
                                  parentCode={objCode}
                                  startIndex={obj.children.length ? obj.children.length + 1 : 1}
                                  projectId={obj.project_id}
                                  defaultExpanded={isShowingAllDepts}
                                  onOpenTask={tid => handleSelectTask({ id: tid })}
                                />
                              </div>

                              {/* Sub-targets (1.1, 1.2 ...) */}
                              {obj.children.map((sub, si) => {
                                const subCode = sub.code || `${objCode}.${si + 1}`;
                                return (
                                  <div key={sub.id} className="border-t border-border-subtle/70 pl-6 pr-3 py-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                      <button
                                        type="button"
                                        onClick={() => setDeptObjectivePanelId(sub.id)}
                                        className="flex items-center gap-2 text-left min-w-0 flex-1 hover:text-accent-blue cursor-pointer flex-wrap"
                                      >
                                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-accent-blue/10 text-accent-blue shrink-0">
                                          {subCode}
                                        </span>
                                        <span className="text-xs font-semibold text-text-primary truncate">{sub.title}</span>
                                        {sub.project_name && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 shrink-0">
                                            <FolderKanban className="w-2.5 h-2.5" /> {sub.project_name}
                                          </span>
                                        )}
                                        <span className="text-[10.5px] text-text-secondary shrink-0">
                                          · {sub.owner?.name || 'Unassigned'} · {Math.round(sub.progress)}%
                                        </span>
                                      </button>
                                      {sub.can_update_progress && !sub.children.length && (
                                        <select
                                          aria-label={`Progress % for ${sub.title}`}
                                          value={Math.round(sub.progress / 5) * 5}
                                          onChange={async e => {
                                            await departmentTargetsService.updateObjective(sub.id, { progress: Number(e.target.value) });
                                            await loadData();
                                          }}
                                          className="text-[10.5px] font-semibold rounded border border-border-subtle bg-background-primary px-1.5 py-0.5 text-text-primary cursor-pointer"
                                        >
                                          {Array.from({ length: 21 }, (_, k) => k * 5).map(v => <option key={v} value={v}>{v}%</option>)}
                                        </select>
                                      )}
                                    </div>
                                    <div className="pl-4">
                                      <ObjectiveTasks
                                        objectiveId={sub.id}
                                        tasks={sub.tasks}
                                        people={deptPeople}
                                        onChanged={loadData}
                                        parentCode={subCode}
                                        startIndex={1}
                                        projectId={sub.project_id}
                                        defaultExpanded={isShowingAllDepts}
                                        onOpenTask={tid => handleSelectTask({ id: tid })}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {/* PROJECT OBJECTIVES, TASKS, DESCRIPTIONS & FOLLOW-UPS VIEW (All Projects or Particular Project) */}
          {projectFilter && (() => {
            const isAllProjects = projectFilter === '__all__';
            const displayProjects = isAllProjects
              ? projects
              : projects.filter(p => String(p.id) === projectFilter);

            const collectTreeTaskIds = (objs: ObjectiveNode[]): Set<number> => {
              const s = new Set<number>();
              const walkTasks = (ts: any[]) => {
                for (const t of ts || []) {
                  s.add(Number(t.id));
                  walkTasks(t.subtasks || []);
                }
              };
              const walkObjs = (ns: ObjectiveNode[]) => {
                for (const n of ns || []) {
                  walkTasks(n.tasks || []);
                  walkObjs(n.children || []);
                }
              };
              walkObjs(objs);
              return s;
            };

            return (
              <div className="bg-background-secondary border border-purple-500/30 rounded-2xl p-4 space-y-4 shadow-md text-left">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-subtle">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                      <FolderKanban className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-xs font-extrabold text-text-primary flex items-center gap-2">
                        <span>
                          {isAllProjects
                            ? `All Projects (${displayProjects.length})`
                            : `Project View: ${displayProjects[0]?.name || `Project #${projectFilter}`}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        Showing all department objectives, sub-targets, codes, tasks, descriptions, progress %, and follow-ups.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProjectFilter('')}
                    className="px-2.5 py-1 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-400 text-[11px] font-bold cursor-pointer"
                  >
                    Clear Project View
                  </button>
                </div>

                {displayProjects.length === 0 ? (
                  <div className="text-xs text-text-secondary py-2">No projects found.</div>
                ) : (
                  <div className="space-y-4">
                    {displayProjects.map(proj => {
                      const activeProjId = Number(proj.id);
                      const projDepts = boardDepts
                        .map(d => ({
                          ...d,
                          matchedObjectives: d.objectives_tree.filter(
                            o => o.project_id === activeProjId ||
                              o.children.some(c => c.project_id === activeProjId || c.tasks.some(t => t.project_id === activeProjId)) ||
                              o.tasks.some(t => t.project_id === activeProjId)
                          ),
                        }))
                        .filter(d => d.matchedObjectives.length > 0);

                      const coveredTaskIds = collectTreeTaskIds(projDepts.flatMap(d => d.matchedObjectives));
                      const standaloneTasks = tasks.filter(
                        t => (String(t.project_id || '') === String(proj.id) || String(taskLinksMap[String(t.id)]?.project_id || '') === String(proj.id)) &&
                          !coveredTaskIds.has(Number(t.id))
                      );

                      return (
                        <div key={proj.id} className="rounded-xl border border-purple-500/25 bg-background-primary/40 p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border-subtle/70">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-extrabold text-text-primary">{proj.name}</span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-400">
                                  {Math.round(proj.progress || 0)}% complete
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-background-secondary border border-border-subtle text-text-secondary">
                                  {projDepts.reduce((acc, d) => acc + d.matchedObjectives.length, 0)} objectives · {coveredTaskIds.size + standaloneTasks.length} tasks
                                </span>
                              </div>
                              {proj.description && (
                                <p className="text-[11.5px] text-text-secondary mt-1">{proj.description}</p>
                              )}
                            </div>
                          </div>

                          {projDepts.length === 0 && standaloneTasks.length === 0 ? (
                            <div className="text-xs text-text-secondary py-1">
                              No objectives or tasks assigned to {proj.name} yet.
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {projDepts.map(d => {
                                const deptPeople = [d.hod, ...d.members].filter((p, i, a): p is { id: number; name: string; avatar?: string | null } => !!p && a.findIndex(x => x?.id === p.id) === i);
                                const dCode = getDeptDisplayCode(d);
                                return (
                                  <div key={d.id} className="rounded-xl border border-border-subtle bg-background-secondary/50 p-3 space-y-2.5">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-[10.5px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                                        ##{dCode}
                                      </span>
                                      <span className="text-xs font-extrabold text-text-primary">{d.name}</span>
                                    </div>
                                    <div className="space-y-2">
                                      {d.matchedObjectives.map((obj, oi) => {
                                        const objCode = obj.code || String(oi + 1);
                                        const matchedSubs = obj.children.filter(c => obj.project_id === activeProjId || c.project_id === activeProjId || c.tasks.some(t => t.project_id === activeProjId));
                                        const matchedDirectTasks = obj.project_id === activeProjId ? obj.tasks : obj.tasks.filter(t => t.project_id === activeProjId);
                                        return (
                                          <div key={obj.id} className="rounded-xl border border-border-subtle bg-background-secondary overflow-hidden">
                                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-background-primary/40">
                                              <button
                                                type="button"
                                                onClick={() => setDeptObjectivePanelId(obj.id)}
                                                className="flex items-center gap-2 text-left min-w-0 flex-1 hover:text-accent-blue cursor-pointer flex-wrap"
                                              >
                                                <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-accent-blue/15 text-accent-blue shrink-0">
                                                  {dCode} · {objCode}
                                                </span>
                                                <TargetIcon className="w-3.5 h-3.5 text-accent-blue shrink-0" />
                                                <span className="text-xs font-bold text-text-primary">{obj.title}</span>
                                                <span className="text-[11px] font-bold text-accent-blue shrink-0">{Math.round(obj.progress)}%</span>
                                                <span className="text-[10.5px] text-text-secondary shrink-0">· {obj.owner?.name || 'Unassigned'}</span>
                                              </button>
                                              {obj.can_update_progress && !obj.children.length && (
                                                <select
                                                  aria-label={`Progress % for ${obj.title}`}
                                                  value={Math.round(obj.progress / 5) * 5}
                                                  onChange={async e => {
                                                    await departmentTargetsService.updateObjective(obj.id, { progress: Number(e.target.value) });
                                                    await loadData();
                                                  }}
                                                  className="text-[11px] font-semibold rounded border border-border-subtle bg-background-primary px-1.5 py-0.5 text-text-primary cursor-pointer"
                                                >
                                                  {Array.from({ length: 21 }, (_, k) => k * 5).map(v => <option key={v} value={v}>{v}%</option>)}
                                                </select>
                                              )}
                                            </div>
                                            {obj.description && (
                                              <div className="px-3 py-1.5 text-[11.5px] text-text-secondary border-t border-border-subtle/50 bg-background-primary/20">
                                                {obj.description}
                                              </div>
                                            )}
                                            {(matchedDirectTasks.length > 0 || matchedSubs.length === 0) && (
                                              <div className="pl-5 pr-3 py-1.5 border-t border-border-subtle/50">
                                                <ObjectiveTasks
                                                  objectiveId={obj.id}
                                                  tasks={matchedDirectTasks}
                                                  people={deptPeople}
                                                  onChanged={loadData}
                                                  parentCode={objCode}
                                                  startIndex={obj.children.length ? obj.children.length + 1 : 1}
                                                  projectId={activeProjId}
                                                  defaultExpanded={true}
                                                  onOpenTask={tid => handleSelectTask({ id: tid })}
                                                />
                                              </div>
                                            )}
                                            {matchedSubs.map((sub, si) => {
                                              const subCode = sub.code || `${objCode}.${si + 1}`;
                                              const subTasks = (obj.project_id === activeProjId || sub.project_id === activeProjId) ? sub.tasks : sub.tasks.filter(t => t.project_id === activeProjId);
                                              return (
                                                <div key={sub.id} className="border-t border-border-subtle/70 pl-6 pr-3 py-2">
                                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                                    <button
                                                      type="button"
                                                      onClick={() => setDeptObjectivePanelId(sub.id)}
                                                      className="flex items-center gap-2 text-left min-w-0 flex-1 hover:text-accent-blue cursor-pointer flex-wrap"
                                                    >
                                                      <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-accent-blue/10 text-accent-blue shrink-0">
                                                        {dCode} · {subCode}
                                                      </span>
                                                      <span className="text-xs font-semibold text-text-primary">{sub.title}</span>
                                                      <span className="text-[10.5px] font-bold text-accent-blue shrink-0">{Math.round(sub.progress)}%</span>
                                                      <span className="text-[10.5px] text-text-secondary shrink-0">· {sub.owner?.name || 'Unassigned'}</span>
                                                    </button>
                                                    {sub.can_update_progress && !sub.children.length && (
                                                      <select
                                                        aria-label={`Progress % for ${sub.title}`}
                                                        value={Math.round(sub.progress / 5) * 5}
                                                        onChange={async e => {
                                                          await departmentTargetsService.updateObjective(sub.id, { progress: Number(e.target.value) });
                                                          await loadData();
                                                        }}
                                                        className="text-[10.5px] font-semibold rounded border border-border-subtle bg-background-primary px-1.5 py-0.5 text-text-primary cursor-pointer"
                                                      >
                                                        {Array.from({ length: 21 }, (_, k) => k * 5).map(v => <option key={v} value={v}>{v}%</option>)}
                                                      </select>
                                                    )}
                                                  </div>
                                                  {sub.description && (
                                                    <div className="text-[11px] text-text-secondary mb-1 pl-6">{sub.description}</div>
                                                  )}
                                                  <div className="pl-4">
                                                    <ObjectiveTasks
                                                      objectiveId={sub.id}
                                                      tasks={subTasks}
                                                      people={deptPeople}
                                                      onChanged={loadData}
                                                      parentCode={subCode}
                                                      startIndex={1}
                                                      projectId={activeProjId}
                                                      defaultExpanded={true}
                                                      onOpenTask={tid => handleSelectTask({ id: tid })}
                                                    />
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}

                              {standaloneTasks.length > 0 && (
                                <div className="rounded-xl border border-border-subtle bg-background-secondary p-3 space-y-2">
                                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-text-secondary">
                                    Project Tasks ({standaloneTasks.length})
                                  </div>
                                  <div className="divide-y divide-border-subtle/50">
                                    {standaloneTasks.map(st => {
                                      const stLink = taskLinksMap[String(st.id)];
                                      return (
                                        <div key={st.id} className="py-2 flex flex-wrap items-start justify-between gap-2">
                                          <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              <CodeChip code={linkCode(stLink)} />
                                              <button
                                                type="button"
                                                onClick={() => handleSelectTask(st)}
                                                className="text-xs font-bold text-text-primary hover:text-accent-blue text-left cursor-pointer"
                                              >
                                                {st.title}
                                              </button>
                                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                                                {Math.round(st.status === 'completed' || st.status === 'done' ? 100 : (st.progress ?? 0))}%
                                              </span>
                                              {(st.comments_count ?? 0) > 0 && (
                                                <button
                                                  type="button"
                                                  onClick={() => { setDetailDefaultTab('updates'); handleSelectTask(st); }}
                                                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 cursor-pointer"
                                                >
                                                  <MessageSquare className="w-2.5 h-2.5" /> {st.comments_count} follow-up{st.comments_count === 1 ? '' : 's'}
                                                </button>
                                              )}
                                            </div>
                                            {st.description && (
                                              <p className="text-[11px] text-text-secondary">{st.description}</p>
                                            )}
                                            {Array.isArray(st.subtasks) && st.subtasks.length > 0 && (
                                              <div className="mt-1.5 pl-3 border-l-2 border-purple-500/30 space-y-1">
                                                {st.subtasks.map((sub: any) => (
                                                  <div key={sub.id} className="flex items-center justify-between gap-2 text-[11px]">
                                                    <button
                                                      type="button"
                                                      onClick={() => handleSelectTask(sub)}
                                                      className="font-semibold text-text-primary hover:text-accent-blue text-left truncate cursor-pointer"
                                                    >
                                                      ↳ {sub.title}
                                                    </button>
                                                    <span className="text-[10px] text-text-secondary shrink-0">
                                                      {sub.assigned_to_name || 'Unassigned'} · {sub.status}
                                                    </span>
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                          <div className="text-[10.5px] text-text-secondary shrink-0 flex items-center gap-1.5">
                                            <span>{st.assigned_to_name || 'Unassigned'}</span>
                                            <RowDeadline task={st} label={linkCode(stLink)} onChanged={loadData} />
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Main Layout: Full Width Tasks */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-3">
              <div className="flex items-center gap-4">
                <h3 className="text-base font-extrabold select-none">
                  {taskFilterTab === 'all' ? 'All Tasks' : 'My Tasks'}
                </h3>
                <div className="flex items-center bg-background-secondary p-0.5 rounded-lg border border-border-subtle">
                  <button
                    onClick={() => setTaskFilterTab('all')}
                    className={cn(
                      "px-3 py-1.5 text-[10px] font-bold rounded-md transition-all duration-200",
                      taskFilterTab === 'all'
                        ? "bg-accent-blue text-white shadow-sm"
                        : "text-text-secondary hover:text-text-primary"
                    )}
                  >
                    All Tasks
                  </button>
                  <button
                    onClick={() => setTaskFilterTab('my')}
                    className={cn(
                      "px-3 py-1.5 text-[10px] font-bold rounded-md transition-all duration-200",
                      taskFilterTab === 'my'
                        ? "bg-accent-blue text-white shadow-sm"
                        : "text-text-secondary hover:text-text-primary"
                    )}
                  >
                    My Tasks
                  </button>
                </div>
              </div>
              <button
                onClick={() => {
                  setDefaultNewTaskStatus('todo');
                  setEditingTask(null);
                  setShowCreateEdit(true);
                }}
                className="px-3 py-1.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-[10px] font-bold rounded flex items-center gap-1 shadow transition-all"
              >
                <Plus className="w-3.5 h-3.5" /> Create Task
              </button>
            </div>

            <div className="min-h-[400px]">
              {viewMode === 'kanban' ? (
                <GroupedTaskFeed 
                  tasks={filteredTasks} 
                  taskLinksMap={taskLinksMap}
                  selection={selection}
                  reveal={reveal}
                  onDropStatus={quickStatus}
                  onMoveTaskToParent={handleMoveTaskToParent}
                  onSelectTask={(taskItem) => {
                    setDetailDefaultTab('details');
                    handleSelectTask(taskItem);
                  }} 
                  onStatusChange={(id, status) => quickStatus([id], status)} 
                  onAddTaskInStatus={handleAddTaskInStatus} 
                  onRefresh={loadData} 
                  users={allUsers}
                  onEditTask={(task) => {
                    setEditingTask(task);
                    setShowCreateEdit(true);
                  }}
                  onAddSubtask={(parentTask) => {
                    setCreateSubtaskForParent(parentTask);
                    setShowCreateEdit(true);
                  }}
                  onViewHistory={(task) => {
                    setDetailDefaultTab('history');
                    handleSelectTask({ id: task.id });
                  }}
                  onDeleteTask={handleDeleteTask}
                  onFollowUpTask={(task) => {
                    setDetailDefaultTab('updates');
                    handleSelectTask(task);
                  }}
                  onOpenObjective={(objId) => setDeptObjectivePanelId(objId)}
                />
              ) : viewMode === 'calendar' ? (
                <TaskCalendarView
                  tasks={filteredTasks}
                  codeOf={id => linkCode(taskLinksMap[String(id)])}
                  onSelectTask={(t) => { setDetailDefaultTab('details'); handleSelectTask(t); }}
                  onDropOnDay={dropOnDay}
                  selection={selection}
                  revealId={reveal?.id}
                />
              ) : (
                <TaskTableView
                  tasks={filteredTasks}
                  taskLinksMap={taskLinksMap}
                  selection={selection}
                  onSelectTask={handleSelectTask}
                  onStatusChange={(id, status) => quickStatus([id], status)}
                  onRefresh={loadData}
                  onOpenObjective={(objId) => setDeptObjectivePanelId(objId)}
                />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          
          {/* SECTION 1: Executive Summary */}
          <div className="flex flex-col gap-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-text-secondary select-none">Executive Summary</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
              
              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Active Tasks</span>
                  <Timer className="w-4 h-4 text-accent-blue" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold font-sans leading-none">{summary?.inProgress ?? 0}</div>
                  <div className="text-[9px] text-accent-green font-bold mt-1.5 flex items-center gap-0.5">
                    <ArrowUpRight className="w-3 h-3" /> In progress now
                  </div>
                </div>
              </div>

              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Overdue Tasks</span>
                  <AlertTriangle className="w-4 h-4 text-accent-red" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none text-accent-red">{summary?.overdue ?? 0}</div>
                  <div className="text-[9px] text-accent-red font-bold mt-1.5 flex items-center gap-0.5">
                    <ArrowUpRight className="w-3 h-3" /> Needs attention
                  </div>
                </div>
              </div>

              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Completed This Week</span>
                  <CheckCircle className="w-4 h-4 text-accent-green" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none text-accent-green">{summary?.completed ?? 0}</div>
                  <div className="text-[9px] text-accent-green font-bold mt-1.5 flex items-center gap-0.5">
                    <ArrowUpRight className="w-3 h-3" /> This quarter
                  </div>
                </div>
              </div>

              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Tasks On Hold</span>
                  <AlertCircle className="w-4 h-4 text-accent-orange" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none text-accent-orange">{summary?.blocked ?? 0}</div>
                  <div className="text-[9px] text-text-muted font-bold mt-1.5 flex items-center gap-0.5">
                    No change
                  </div>
                </div>
              </div>

              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Upcoming Deadlines</span>
                  <Calendar className="w-4 h-4 text-accent-blue" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none">{tasks.filter(t => t.deadline && new Date(t.deadline).getTime() > new Date().getTime()).length}</div>
                  <div className="text-[9px] text-text-muted font-bold mt-1.5 flex items-center gap-0.5">
                    Next 7 days
                  </div>
                </div>
              </div>

              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Employee Performance</span>
                  <TrendingUp className="w-4 h-4 text-accent-green" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none text-accent-green">{summary?.quarterProgress ? Math.round(summary.quarterProgress) : '—'}%</div>
                  <div className="text-[9px] text-text-muted font-bold mt-1.5 flex items-center gap-0.5">
                    Average Score
                  </div>
                </div>
              </div>

              <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 flex flex-col justify-between h-28 hover:-translate-y-0.5 transition-transform duration-200">
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="text-[10px] font-bold uppercase tracking-wider">Quarter Progress</span>
                  <Layers className="w-4 h-4 text-accent-blue" />
                </div>
                <div>
                  <div className="text-2xl font-extrabold leading-none text-accent-blue">{summary?.quarterProgress ?? 0}%</div>
                  <div className="text-[9px] text-text-muted font-bold mt-1.5 flex items-center gap-0.5">
                    {selectedQuarter?.name ?? 'FY27-Q1'}
                  </div>
                </div>
              </div>

              {/* Large Create Task Action Panel */}
              <div
                onClick={() => { setEditingTask(null); setShowCreateEdit(true); }}
                className="col-span-1 bg-gradient-to-br from-accent-blue to-accent-purple hover:from-accent-blue-hover hover:to-accent-purple border-none rounded-xl p-4 flex flex-col justify-between h-28 cursor-pointer shadow-lg hover:shadow-accent-blue/30 active:scale-[0.98] transition-all"
              >
                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                  <Plus className="w-5 h-5 text-white" />
                </div>
                <div className="text-white text-left">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider">Create New Task</h4>
                  <p className="text-[9px] text-white/80 font-medium">Start from scratch</p>
                </div>
              </div>

            </div>
          </div>

          {/* Quarter Analytics */}
          <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 text-left space-y-6">
            <h4 className="text-xs font-bold text-text-primary select-none font-sans">Quarter Analytics</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="h-44 border border-border-subtle rounded p-2 bg-background-primary">
                <span className="text-[10px] text-text-muted font-bold block mb-2 select-none">BURNDOWN DATA</span>
                <ResponsiveContainer width="100%" height="90%">
                  <AreaChart data={burndownData}>
                    <XAxis dataKey="name" fontSize={8} />
                    <YAxis fontSize={8} />
                    <Tooltip />
                    <Area type="monotone" dataKey="ideal" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.05} />
                    <Area type="monotone" dataKey="actual" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.05} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="h-44 border border-border-subtle rounded p-2 bg-background-primary">
                <span className="text-[10px] text-text-muted font-bold block mb-2 select-none">COMPLETED BY QUARTER</span>
                <ResponsiveContainer width="100%" height="90%">
                  <BarChart data={velocityData}>
                    <XAxis dataKey="name" fontSize={8} />
                    <YAxis fontSize={8} />
                    <Tooltip />
                    <Bar dataKey="completed" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Supporting Widgets Row (3 columns, equal heights) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* Overdue Tasks widget */}
            <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 text-left flex flex-col h-80">
              <div className="flex justify-between items-center mb-3 flex-shrink-0">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary select-none">Overdue Tasks</h3>
                <span onClick={() => { setActiveTab('workspace'); setViewMode('table'); }} className="text-[10px] text-accent-blue font-bold hover:underline cursor-pointer">View All</span>
              </div>
              <div className="flex-1 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
                {overdueTasksList.slice(0, 10).map(t => (
                  <div key={t.id} onClick={() => handleSelectTask(t)} className="bg-background-primary border border-border-subtle p-2.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer hover:border-text-muted transition-colors">
                    <div className="min-w-0">
                      <h4 className="text-[11px] font-bold text-text-primary truncate">{t.title}</h4>
                      <p className="text-[9px] text-accent-red font-bold flex items-center gap-0.5 mt-0.5">
                        {t.daysOverdue} days overdue
                      </p>
                    </div>
                    <PriorityBadge p={(t as any).ceo_priority} />
                  </div>
                ))}
                {overdueTasksList.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center text-[11px] text-text-muted select-none">
                    No overdue tasks!
                  </div>
                )}
              </div>
            </div>

            {/* Performance Leaderboard widget */}
            <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 text-left flex flex-col h-80">
              <div className="flex justify-between items-center mb-3 flex-shrink-0">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary select-none">Performance Leaderboard</h3>
                <span className="text-[10px] text-text-muted font-bold">This Quarter</span>
              </div>
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
                {performersList.slice(0, 10).map((p, idx) => (
                  <div key={p.user_id} className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-text-muted w-4 text-center">{idx + 1}</span>
                    {p.avatar ? (
                      <img src={p.avatar} className="w-7 h-7 rounded-full object-cover border border-border-subtle" alt={p.name} />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-accent-blue text-white flex items-center justify-center text-xs font-bold flex-shrink-0">{p.name.charAt(0)}</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h4 className="text-[11px] font-bold text-text-primary truncate">{p.name}</h4>
                    </div>
                    <span className={cn(
                      "text-xs font-bold",
                      p.performance_pct >= 90 ? "text-accent-green" : p.performance_pct >= 80 ? "text-accent-purple" : "text-accent-orange"
                    )}>
                      {p.performance_pct}%
                    </span>
                  </div>
                ))}
                {performersList.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center text-[11px] text-text-muted select-none">
                    No scoreboard data
                  </div>
                )}
              </div>
            </div>

            {/* Recent Activity widget */}
            <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 text-left flex flex-col h-80">
              <div className="flex justify-between items-center mb-3 flex-shrink-0">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary select-none">Recent Activity</h3>
                <span className="text-[10px] text-text-muted font-bold">View All</span>
              </div>
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
                {recentActivities.map(act => (
                  <div key={act.id} className="flex gap-2">
                    {act.user_avatar ? (
                      <img src={act.user_avatar} className="w-7 h-7 rounded-full object-cover border border-border-subtle flex-shrink-0" alt={act.user_name || ''} />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-accent-blue text-white flex items-center justify-center text-xs font-bold flex-shrink-0">{act.user_name?.charAt(0) || '?'}</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] text-text-primary leading-tight font-medium">
                        <span className="font-bold">{act.user_name}</span> {act.description || act.action}
                      </p>
                      <span className="text-[9px] text-text-muted mt-0.5 block font-mono">{act.created_at ? `${formatISTDateTime(act.created_at)} (${accurateTimeAgo(act.created_at)})` : ""}</span>
                    </div>
                  </div>
                ))}
                {recentActivities.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center text-[11px] text-text-muted select-none">
                    No recent activities
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Employee Performance Table (Full Width) */}
          <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 text-left">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary select-none">Employee Performance</h3>
              <span className="text-[10px] text-text-muted font-bold">This Quarter</span>
            </div>
            
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted">Employee</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">Tasks Assigned</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">Completed</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">Overdue</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">In Progress</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">Performance</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">Trend</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-text-muted text-center">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allUsers.filter(u => u.username !== 'vincent_ceo').map(u => {
                    const uTasks = tasks.filter(t => t.assigned_to_id === Number(u.id));
                    const total = uTasks.length;
                    const completed = uTasks.filter(t => t.status === 'completed').length;
                    const progress = uTasks.filter(t => t.status === 'in_progress').length;
                    
                    const today = new Date().toISOString().split('T')[0];
                    const overdue = uTasks.filter(t => t.deadline && t.deadline < today && t.status !== 'completed').length;
                    const score = total > 0 ? Math.round((completed / total) * 100) : 0;
                    
                    return (
                      <TableRow key={u.id} className="cursor-pointer hover:bg-surface-hover/30 transition-colors" onClick={() => setPerfViewUser(u)}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {u.avatar ? (
                              <img src={u.avatar} className="w-7 h-7 rounded-full object-cover border border-border-subtle" alt={u.name} />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-accent-blue text-white flex items-center justify-center text-xs font-bold">{u.name.charAt(0)}</div>
                            )}
                            <span className="text-xs font-bold text-text-primary">{u.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-bold text-xs">{total}</TableCell>
                        <TableCell className="text-center font-bold text-xs text-accent-green">{completed}</TableCell>
                        <TableCell className="text-center font-bold text-xs text-accent-red">{overdue}</TableCell>
                        <TableCell className="text-center font-bold text-xs text-accent-blue">{progress}</TableCell>
                        <TableCell className="text-center">
                          <span className={cn(
                            "text-xs font-extrabold",
                            score >= 90 ? "text-accent-green" : score >= 80 ? "text-accent-purple" : "text-accent-orange"
                          )}>
                            {score}%
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <svg className="w-12 h-5 mx-auto" viewBox="0 0 50 20">
                            <path
                              d={getSparklinePath(score)}
                              fill="none"
                              stroke={score >= 90 ? "#10B981" : score >= 80 ? "#8B5CF6" : "#F59E0B"}
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                          </svg>
                        </TableCell>
                        <TableCell className="text-center">
                          <button
                            onClick={() => setPerfViewUser(u)}
                            className="px-2.5 py-1 bg-background-primary hover:bg-surface-hover border border-border-subtle text-text-secondary hover:text-text-primary text-[10px] font-bold rounded transition-colors"
                          >
                            View
                          </button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>

        </div>
      )}



      {/* Floating sparkles button / AI Assistant FAB */}
      <div
        onClick={() => {
          const btn = document.querySelector('[aria-label="Toggle Global AI Chat"]') as HTMLButtonElement | null;
          if (btn) btn.click();
        }}
        className="fixed bottom-6 right-20 z-50 w-12 h-12 rounded-full bg-gradient-to-tr from-accent-purple to-accent-blue hover:scale-105 active:scale-95 text-white flex items-center justify-center shadow-xl cursor-pointer transition-all hover:shadow-accent-purple/20"
        title="Ask Executive AI"
      >
        <Sparkles className="w-5 h-5 text-white" />
      </div>

      {/* Bulk bar for the selected tasks, the Undo message and the Move deadline dialog */}
      {selection.count > 0 && (
        <BulkBar
          count={selection.count}
          busy={bulkBusy}
          onClear={selection.clear}
          onStatus={s => quickStatus(selIds(), s)}
          onMoveDeadline={bulkMoveDeadline}
          onReassign={bulkReassign}
          onMakeSubtask={bulkNest}
          onLinkObjective={bulkLink}
          people={bulkPeopleOptions}
          parents={bulkParentOptions}
          objectives={bulkObjectiveOptions}
        />
      )}
      <UndoToast toast={toast} onDismiss={() => setToast(null)} raised={selection.count > 0} />
      <ExtendDeadlineDialog
        open={!!moveDialog}
        onClose={() => {
          const reopen = moveDialog?.reopenId;
          setMoveDialog(null);
          if (reopen) { setDetailDefaultTab('history'); handleSelectTask({ id: reopen }); }
        }}
        entity="task"
        ids={moveDialog?.ids || []}
        current={moveDialog?.current}
        title={moveDialog?.title}
        presetDate={moveDialog?.presetDate}
        onDone={onDeadlineMoved}
      />

      {/* ─── Dialogs ──────────────────────────────────────────────────────── */}

      {/* Create / Edit Task Dialog (Wizard Form) */}
      <CreateEditTaskDialog
        open={showCreateEdit}
        onClose={() => { 
          setShowCreateEdit(false); 
          setEditingTask(null); 
          setCreateSubtaskForParent(null);
        }}
        task={editingTask}
        parentTask={createSubtaskForParent}
        onSave={editingTask ? handleEditTask : handleCreateTask}
        projects={projects}
        allUsers={allUsers}
        quarters={quarters}
        selectedQuarterId={selectedQuarterId}
        defaultStatus={defaultNewTaskStatus}
        objectives={linkable.objectives}
        objectivesQuarter={linkable.quarterShort}
        allTasks={tasks}
      />

      {deptObjectivePanelId !== null && (
        <ObjectivePanel
          id={deptObjectivePanelId}
          onClose={() => setDeptObjectivePanelId(null)}
          onChanged={loadData}
          onOpen={setDeptObjectivePanelId}
        />
      )}


      {/* Task Detail Dialog */}
      <TaskDetailDialog
        task={selectedTask}
        open={detailOpen}
        onClose={() => { setDetailOpen(false); setSelectedTask(null); }}
        onEdit={t => { setEditingTask(t); setShowCreateEdit(true); }}
        onDelete={handleDeleteTask}
        onTransitionStatus={(id, status) => quickStatus([id], status)}
        onTransfer={t => { setTransferTask(t); setTransferOpen(true); }}
        onStatusChange={(id, status) => quickStatus([id], status)}
        link={selectedTask ? taskLinksMap[String(selectedTask.id)] : undefined}
        onMoveDeadline={t => {
          const code = linkCode(taskLinksMap[String(t.id)]);
          setDetailOpen(false);
          setSelectedTask(null);
          setMoveDialog({ ids: [t.id], current: t.deadline, title: `${code ? code + ' ' : ''}${t.title}`, reopenId: t.id });
        }}
        allUsers={allUsers}
        onRefreshTask={id => { handleSelectTask({ id }); loadData(); }}
        onSelectTask={handleSelectTask}
        defaultTab={detailDefaultTab}
        onAddSubtask={(parent) => { setCreateSubtaskForParent(parent); setShowCreateEdit(true); }}
        allTasks={tasks}
        onBulkMoveParent={handleBulkMoveParent}
        onMoveTaskToParent={handleMoveTaskToParent}
      />

      {/* Transfer Dialog */}
      <TransferDialog
        task={transferTask}
        open={transferOpen}
        onClose={() => { setTransferOpen(false); setTransferTask(null); }}
        onSave={handleTransfer}
        allUsers={allUsers}
      />

      {/* Block Reason Dialog */}
      <CompleteTaskModal
        isOpen={completeTaskOpen}
        onClose={() => {
          setCompleteTaskOpen(false);
          setCompletingTaskId(null);
        }}
        taskExtendedTime={taskExtendedTime}
        setTaskExtendedTime={setTaskExtendedTime}
        onSubmit={async (extendedTime, completionDate) => {
          if (!completingTaskId) return;
          const doneId = completingTaskId;
          const finalDate = completionDate && /^\d{4}-\d{2}-\d{2}/.test(completionDate) ? completionDate.slice(0, 10) : todayStr();
          const extTime = parseFloat(extendedTime);
          try {
            const updated = await workcenterService.updateTask(doneId, {
              status: 'completed',
              extended_time: isNaN(extTime) ? undefined : extTime,
              actual_completion_date: finalDate,
            });
            const resolvedDate = ((updated as any)?.actual_completion_date || finalDate).slice(0, 10);
            setTasks(p => patchTasks(p, new Set([doneId]), () => ({
              status: 'completed',
              progress: 100,
              actual_completion_date: resolvedDate,
            })));
            if (selectedTask && selectedTask.id === doneId) {
              setSelectedTask(prev => prev ? { ...prev, ...(updated || {}), status: 'completed', progress: 100, actual_completion_date: resolvedDate } : prev);
            }
            setCompleteTaskOpen(false);
            setCompletingTaskId(null);
            loadData();
            refreshOpenTask([doneId]);
            const u = statusUndoRef.current;
            if (u && u.id === doneId) showToast('Marked done', { undo: () => undoStatuses({ [doneId]: u.prev }) });
          } catch (err: any) {
            showToast(err?.message || 'Could not mark task complete.', { tone: 'error' });
            throw err;
          }
        }}
      />

      <Dialog open={!!blockingTaskInfo} onOpenChange={() => setBlockingTaskInfo(null)}>
        <DialogContent className="max-w-sm p-5 font-sans">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1 text-accent-red">
              <AlertTriangle className="w-4 h-4" /> Block Task
            </DialogTitle>
            <DialogDescription className="text-xs text-text-secondary mt-1">
              Please enter the reason for blocking this task.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <Textarea
              value={blockReason}
              onChange={e => setBlockReason(e.target.value)}
              placeholder="E.g., Waiting for client API credentials..."
              className="min-h-[80px] text-xs bg-background-secondary border border-border-subtle"
            />
          </div>
          <DialogFooter className="flex justify-end gap-2 text-xs">
            <button
              onClick={() => setBlockingTaskInfo(null)}
              className="px-3 py-1.5 border border-border-subtle rounded text-text-secondary hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmBlock}
              disabled={!blockReason.trim()}
              className="px-3 py-1.5 bg-accent-red hover:bg-accent-red/90 text-white rounded font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Block Task
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quarter Management Dialog */}
      <Dialog open={showQuarterModal} onOpenChange={(val) => { setShowQuarterModal(val); if (!val) setEditingQuarter(null); }}>
        <DialogContent className="max-w-md font-sans">
          <DialogHeader>
            <DialogTitle className="text-sm">{editingQuarter ? "Edit Quarter" : "Create New Quarter"}</DialogTitle>
            <DialogDescription>{editingQuarter ? "Update quarter parameters and status." : "Add a new fiscal quarter for execution tracking."}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveQuarter} className="space-y-4 pt-2 text-xs text-left">
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Quarter Name *</label>
              <Input
                type="text"
                value={newQuarterForm.name}
                onChange={e => setNewQuarterForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. FY27 - Q3"
                className="text-xs"
                required
              />
            </div>
            
            {editingQuarter && (
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-text-secondary uppercase">Status *</label>
                <select
                  value={newQuarterForm.status}
                  onChange={e => setNewQuarterForm(f => ({ ...f, status: e.target.value }))}
                  className="w-full h-10 bg-background-secondary border border-border-subtle rounded-md px-3 text-sm text-text-primary outline-none cursor-pointer"
                >
                  <option value="planning">Planning</option>
                  <option value="active">Active</option>
                  <option value="closed">Closed</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-text-secondary uppercase">Fiscal Year</label>
                <Input
                  type="number"
                  value={newQuarterForm.fiscal_year}
                  onChange={e => setNewQuarterForm(f => ({ ...f, fiscal_year: Number(e.target.value) }))}
                  className="text-xs"
                  disabled={!!editingQuarter}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-text-secondary uppercase">Quarter Number (1-4)</label>
                <Input
                  type="number"
                  value={newQuarterForm.quarter_number}
                  onChange={e => setNewQuarterForm(f => ({ ...f, quarter_number: Number(e.target.value) }))}
                  min={1}
                  max={4}
                  className="text-xs"
                  disabled={!!editingQuarter}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-text-secondary uppercase">Start Date</label>
                <Input
                  type="date"
                  value={newQuarterForm.start_date}
                  onChange={e => setNewQuarterForm(f => ({ ...f, start_date: e.target.value }))}
                  className="text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-text-secondary uppercase">End Date</label>
                <Input
                  type="date"
                  value={newQuarterForm.end_date}
                  onChange={e => setNewQuarterForm(f => ({ ...f, end_date: e.target.value }))}
                  className="text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Goals</label>
              <Textarea
                value={newQuarterForm.goals}
                onChange={e => setNewQuarterForm(f => ({ ...f, goals: e.target.value }))}
                placeholder="Target goals for this quarter..."
                className="text-xs"
                rows={3}
              />
            </div>
            <DialogFooter>
              <button type="button" onClick={() => { setShowQuarterModal(false); setEditingQuarter(null); }} className="px-3 py-1.5 border border-border-subtle text-text-secondary hover:text-text-primary text-[10px] font-bold rounded transition-all">Cancel</button>
              <button type="submit" className="px-3 py-1.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-[10px] font-bold rounded shadow transition-all">{editingQuarter ? "Save Changes" : "Create Quarter"}</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Employee Performance Details Modal */}
      <Dialog open={!!perfViewUser} onOpenChange={() => setPerfViewUser(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto font-sans text-left">
          <DialogHeader>
            <DialogTitle className="text-sm">Employee Profile & Performance</DialogTitle>
            <DialogDescription>Historical tasks execution metrics & parameters.</DialogDescription>
          </DialogHeader>
          <PerformanceView perf={perfData} loading={perfLoading} allUsers={allUsers} />
        </DialogContent>
      </Dialog>

    </div>
  );
}

/* ─── Kanban Board ────────────────────────────────────────────────────────── */

function CompletionDateCell({
  task,
  onSaved,
}: {
  task: any;
  onSaved?: () => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const rawDate = String(task.actual_completion_date || '').trim();
  const normalizedDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : '';
  const [localDate, setLocalDate] = useState(normalizedDate);
  useEffect(() => {
    setLocalDate(normalizedDate);
  }, [normalizedDate]);
  const historyList: any[] = task.completion_date_history || [];

  return (
    <div className="relative flex items-center gap-1" onClick={e => e.stopPropagation()}>
      <input
        type="date"
        aria-label="Finished on"
        value={localDate}
        disabled={saving}
        onChange={async e => {
          const val = e.target.value;
          setLocalDate(val);
          setSaving(true);
          try {
            await workcenterService.updateTask(task.id, { actual_completion_date: val });
            onSaved?.();
          } catch {
            setLocalDate(normalizedDate);
          } finally {
            setSaving(false);
          }
        }}
        className="w-[116px] bg-background-secondary border border-border-subtle rounded px-1.5 py-0.5 text-[10px] font-bold text-text-primary outline-none focus:border-accent-blue cursor-pointer"
      />
      {historyList.length > 0 && (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            setShowHistory(v => !v);
          }}
          title={`Earlier finish dates (${historyList.length})`}
          className={cn(
            "p-1 rounded border text-[9px] font-bold cursor-pointer transition-colors shrink-0 inline-flex items-center gap-0.5",
            showHistory
              ? "bg-accent-blue text-white border-accent-blue"
              : "bg-background-secondary border-border-subtle text-text-secondary hover:text-accent-blue hover:border-accent-blue"
          )}
        >
          <History className="w-3 h-3" />
          <span>{historyList.length}</span>
        </button>
      )}
      {showHistory && historyList.length > 0 && (
        <div
          onClick={e => e.stopPropagation()}
          className="absolute right-0 top-7 z-40 w-64 rounded-xl border border-border-subtle bg-background-primary shadow-xl p-2.5 space-y-1.5 text-left"
        >
          <div className="flex items-center justify-between border-b border-border-subtle pb-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-text-primary flex items-center gap-1">
              <History className="w-3 h-3 text-accent-blue" /> Finish date history
            </span>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-text-muted hover:text-text-primary cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1.5">
            {historyList.map((h: any) => (
              <div key={h.id} className="text-[10px] bg-background-secondary/70 rounded-lg px-2 py-1.5 space-y-0.5">
                <div className="font-bold text-text-primary">
                  {h.old_value || 'Not set'} → {h.new_value || 'Cleared'}
                </div>
                <div className="text-[9px] text-text-secondary">
                  {h.changed_by || 'User'}{h.changed_at ? ` · ${formatISTDateTime(h.changed_at)}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function RecursiveWorkcenterSubtaskList({
  subtasks,
  onSelectTask,
  onStatusChange,
  onEditTask,
  onDeleteTask,
  onAddSubtask,
  onFollowUpTask,
  onOpenObjective,
  onRefresh,
  taskLinksMap = {},
  onMoveTaskToParent,
  depth = 1,
}: any) {
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  if (!subtasks || subtasks.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-1.5 w-full">
      {subtasks.map((st: any) => {
        const isCompleted = st.status === 'completed' || st.status === 'done';
        const hasChildren = st.subtasks && st.subtasks.length > 0;
        const linkInfo = taskLinksMap[String(st.id)];
        return (
          <div key={st.id} className="w-full">
            <div
              data-task-id={st.id}
              draggable={!!onMoveTaskToParent}
              onDragStart={e => {
                e.stopPropagation();
                startTaskDrag(e, st.id);
              }}
              onDragEnd={() => endTaskDrag()}
              onDragOver={e => {
                if (onMoveTaskToParent && e.dataTransfer.types.includes('application/x-nurofin-task-id')) {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverId(st.id);
                }
              }}
              onDragLeave={() => setDragOverId(prev => (prev === st.id ? null : prev))}
              onDrop={e => {
                e.preventDefault();
                e.stopPropagation();
                setDragOverId(null);
                const draggedId = Number(e.dataTransfer.getData('application/x-nurofin-task-id') || e.dataTransfer.getData('text/plain'));
                if (onMoveTaskToParent && draggedId && draggedId !== st.id) {
                  onMoveTaskToParent(draggedId, st.id);
                }
              }}
              onClick={e => {
                e.stopPropagation();
                onSelectTask(st);
              }}
              className={cn(
                "group/sub relative p-2.5 sm:p-2 bg-background-secondary/50 border rounded-lg hover:bg-surface-hover/30 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-[11px] mb-1.5 cursor-pointer",
                dragOverId === st.id ? "border-purple-500 bg-purple-500/10 ring-1 ring-purple-500/40" : "border-border-subtle/40"
              )}
              style={{ paddingLeft: `${Math.min(24, Math.max(8, (depth - 1) * 10 + 8))}px` }}
            >
              {/* Desktop columns layout */}
              <div className="hidden lg:flex items-center w-full gap-2 2xl:gap-4 min-w-[960px] 2xl:min-w-[1100px]">
                {/* 1. Title */}
                <div className="flex-1 min-w-[180px] flex items-center gap-2 pr-3 pl-2">
                  {onMoveTaskToParent && (
                    <span className="hidden group-hover/sub:inline-flex text-text-muted/70 hover:text-text-primary cursor-grab shrink-0" title="Drag onto another task to move">
                      <GripVertical className="w-3 h-3" />
                    </span>
                  )}
                  <div className={cn("w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] font-bold flex-shrink-0", isCompleted ? "bg-accent-green border-accent-green text-white" : "border-text-muted/40 text-transparent")}>✓</div>
                  <span title={stripTaskCodePrefix(st.title, linkCode(linkInfo))} className={cn("font-medium line-clamp-2 break-words", isCompleted && "line-through text-text-muted")}>{stripTaskCodePrefix(st.title, linkCode(linkInfo))}</span>
                </div>

                {/* 1.5 Description */}
                <div className="w-32 flex-shrink-0 text-[10px] text-text-muted truncate pr-2 font-medium" title={st.description || ''}>
                  {st.description ? st.description : '—'}
                </div>

                {/* 2. Start Date */}
                <div className="w-20 flex-shrink-0 text-[10px] font-bold text-text-secondary">
                  {st.start_date ? st.start_date : '—'}
                </div>

                {/* 3. Deadline (first date, moves and why are on the badge) */}
                <div className="w-[132px] flex-shrink-0">
                  <RowDeadline task={st} label={linkCode(linkInfo)} onChanged={onRefresh} />
                </div>

                {/* 3.5 Finished on: the day the work was actually done (editable + history) */}
                <div className="w-32 flex-shrink-0">
                  <CompletionDateCell task={st} onSaved={onRefresh} />
                </div>

                {/* 4. Overdue Days */}
                <div className="w-20 flex-shrink-0 text-[10px] font-bold">
                  {(() => {
                    if (isCompleted || !st.deadline) return <span className="text-text-muted">—</span>;
                    const todayDate = new Date();
                    todayDate.setHours(0, 0, 0, 0);
                    const [yr, mo, dy] = st.deadline.split('-').map(Number);
                    const dlDate = new Date(yr, mo - 1, dy);
                    dlDate.setHours(0, 0, 0, 0);
                    if (todayDate > dlDate) {
                      const diffTime = Math.abs(todayDate.getTime() - dlDate.getTime());
                      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
                      return <span className="text-accent-red font-bold">{diffDays}d overdue</span>;
                    }
                    return null;
                  })()}
                </div>

                {/* 5. Assignee */}
                <div className="w-20 flex-shrink-0 text-[10px] font-bold text-text-secondary">
                  {st.assigned_to_name ? (
                    <div className="flex items-center gap-1.5 truncate">
                      {st.assigned_to_avatar ? (
                        <img src={st.assigned_to_avatar} className="w-4 h-4 rounded-full object-cover border border-border-subtle" alt={st.assigned_to_name} />
                      ) : (
                        <div className="w-4 h-4 rounded-full bg-accent-blue text-white flex items-center justify-center text-[8px] font-bold flex-shrink-0">
                          {st.assigned_to_name.charAt(0)}
                        </div>
                      )}
                      <span className="truncate">{st.assigned_to_name.split(' ')[0]}</span>
                    </div>
                  ) : (
                    <span className="text-text-muted">—</span>
                  )}
                </div>

                {/* 6. Transferred Info */}
                <div className="w-24 flex-shrink-0 text-[10px] text-text-muted truncate">
                  {(st as any).transfer_date && (st as any).transfer_to_name ? (
                    <span title={`Transferred: ${(st as any).transfer_date} to ${(st as any).transfer_to_name}`}>
                      {(st as any).transfer_to_name.split(' ')[0]}
                    </span>
                  ) : (
                    <span className="text-text-muted pl-4">—</span>
                  )}
                </div>

                {/* 7. Status */}
                <div className="w-[108px] flex-shrink-0" onClick={e => e.stopPropagation()}>
                  <StatusPill status={st.status} onChange={s => onStatusChange(st.id, s)} />
                </div>

                {/* 8. Actions */}
                <div className="w-36 flex-shrink-0 flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                  <button 
                    type="button"
                    onClick={() => {
                      if (onFollowUpTask) onFollowUpTask(st);
                      else onSelectTask(st);
                    }} 
                    className="px-2 py-0.5 bg-accent-blue/15 hover:bg-accent-blue text-accent-blue hover:text-white border border-accent-blue/40 text-[9px] font-bold rounded transition-all flex items-center gap-1 select-none shadow-xs" 
                    title="Open Updates & Follow-up thread"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Follow-up</span>
                  </button>
                  {onAddSubtask && (
                    <button 
                      onClick={() => onAddSubtask(st)} 
                      className="p-1 rounded hover:bg-background-primary text-text-muted hover:text-accent-blue transition-colors flex items-center gap-0.5 text-[9px] font-semibold" 
                      title="Add Sub-subtask"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onEditTask && (
                    <button 
                      onClick={() => onEditTask(st as any)} 
                      className="p-1 rounded hover:bg-background-primary text-text-muted hover:text-accent-blue transition-colors" 
                      title="Edit Subtask"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onMoveTaskToParent && (
                    <button
                      type="button"
                      onClick={() => onMoveTaskToParent(st.id, null)}
                      className="p-1 rounded hover:bg-background-primary text-text-muted hover:text-accent-orange transition-colors"
                      title="Make Top-Level Task (Detach from parent)"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onDeleteTask && (
                    <button 
                      onClick={() => onDeleteTask(st.id)} 
                      className="p-1 rounded hover:bg-background-primary text-text-muted hover:text-accent-red transition-colors" 
                      title="Delete Subtask"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Mobile layout */}
              <div className="flex flex-col lg:hidden w-full gap-2.5">
                <div className="flex items-center gap-2">
                  <div className={cn("w-3.5 h-3.5 rounded border flex items-center justify-center text-[9px] font-bold flex-shrink-0", isCompleted ? "bg-accent-green border-accent-green text-white" : "border-text-muted/40 text-transparent")}>✓</div>
                  <span title={stripTaskCodePrefix(st.title, linkCode(linkInfo))} className={cn("font-medium line-clamp-2 break-words text-text-primary", isCompleted && "line-through text-text-muted")}>{stripTaskCodePrefix(st.title, linkCode(linkInfo))}</span>
                </div>

                {st.description && <div className="text-[10px] text-text-muted/80 italic pl-5">{st.description}</div>}

                <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-text-muted pl-5">
                  {st.start_date && <span>Start: {st.start_date}</span>}
                  <RowDeadline task={st} label={linkCode(linkInfo)} onChanged={onRefresh} />
                  {st.assigned_to_name && <span className="font-bold text-text-secondary">Assigned: {st.assigned_to_name}</span>}
                </div>

                {/* Mobile Subtask Actions and Status */}
                <div className="flex flex-wrap items-center justify-between gap-2 pl-5 pt-2 border-t border-border-subtle/30" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button 
                      type="button"
                      onClick={() => {
                        if (onFollowUpTask) onFollowUpTask(st);
                        else onSelectTask(st);
                      }} 
                      className="px-2 py-0.5 bg-accent-blue/15 hover:bg-accent-blue text-accent-blue hover:text-white border border-accent-blue/40 text-[9px] font-bold rounded transition-all flex items-center gap-1 select-none shadow-xs cursor-pointer" 
                      title="Open Updates & Follow-up thread"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Follow-up</span>
                    </button>
                    {onAddSubtask && (
                      <button 
                        onClick={() => onAddSubtask(st)} 
                        className="px-2 py-0.5 rounded bg-background-primary hover:bg-surface-hover text-text-muted hover:text-accent-blue transition-colors flex items-center gap-0.5 text-[9px] font-semibold border border-border-subtle cursor-pointer" 
                        title="Add Sub-subtask"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Subtask</span>
                      </button>
                    )}
                    {onEditTask && (
                      <button 
                        onClick={() => onEditTask(st as any)} 
                        className="p-1 rounded bg-background-primary hover:bg-surface-hover text-text-muted hover:text-accent-blue transition-colors border border-border-subtle cursor-pointer" 
                        title="Edit Subtask"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    )}
                    {onDeleteTask && (
                      <button 
                        onClick={() => onDeleteTask(st.id)} 
                        className="p-1 rounded bg-background-primary hover:bg-surface-hover text-text-muted hover:text-accent-red transition-colors border border-border-subtle cursor-pointer" 
                        title="Delete Subtask"
                      >
                        <Trash className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <select
                    value={st.status === 'done' ? 'completed' : st.status}
                    onChange={e => onStatusChange(st.id, e.target.value)}
                    className="bg-background-primary border border-border-subtle text-[9px] rounded p-1 text-text-secondary outline-none cursor-pointer font-bold"
                  >
                    {STATUS_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {hasChildren && (
              <RecursiveWorkcenterSubtaskList 
                subtasks={st.subtasks}
                onSelectTask={onSelectTask}
                onStatusChange={onStatusChange}
                onEditTask={onEditTask}
                onDeleteTask={onDeleteTask}
                depth={depth + 1}
                onAddSubtask={onAddSubtask}
                onFollowUpTask={onFollowUpTask}
                onOpenObjective={onOpenObjective}
                onRefresh={onRefresh}
                taskLinksMap={taskLinksMap}
                onMoveTaskToParent={onMoveTaskToParent}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function getTaskTimingMetrics(task: WCTask) {
  const isDone = task.status === 'completed' || task.status === 'done';
  const dlStr = task.deadline ? String(task.deadline).slice(0, 10) : null;
  const doneStr = task.actual_completion_date
    ? String(task.actual_completion_date).slice(0, 10)
    : (isDone && task.updated_at ? String(task.updated_at).slice(0, 10) : null);

  let overdueDays: number | null = null;
  let isCompletedLate = false;
  if (dlStr) {
    const dlTime = new Date(dlStr + 'T00:00:00').getTime();
    const refStr = isDone ? doneStr : new Date().toISOString().slice(0, 10);
    if (refStr) {
      const refTime = new Date(refStr + 'T00:00:00').getTime();
      if (!isNaN(dlTime) && !isNaN(refTime) && refTime > dlTime) {
        overdueDays = Math.round((refTime - dlTime) / 86400000);
        isCompletedLate = isDone;
      }
    }
  }

  const startRef = task.start_date
    ? String(task.start_date).slice(0, 10)
    : (task.created_at ? String(task.created_at).slice(0, 10) : null);
  const endRef = isDone ? doneStr : dlStr;
  let spanLabel: string | null = null;
  if (startRef && endRef) {
    const sTime = new Date(startRef + 'T00:00:00').getTime();
    const eTime = new Date(endRef + 'T00:00:00').getTime();
    if (!isNaN(sTime) && !isNaN(eTime) && eTime >= sTime) {
      const days = Math.max(1, Math.round((eTime - sTime) / 86400000) + 1);
      spanLabel = isDone ? `Took ${days}d` : `${days}d span`;
    }
  }

  const slotLabel = task.scheduled_start_time
    ? `${String(task.scheduled_start_time).slice(0, 5)}${task.scheduled_end_time ? `–${String(task.scheduled_end_time).slice(0, 5)}` : ''}`
    : null;

  const extendedLabel = task.extended_time ? `+${task.extended_time}h ext` : null;

  return { overdueDays, isCompletedLate, spanLabel, slotLabel, extendedLabel };
}

function GroupedTaskFeed({
  tasks,
  onSelectTask,
  onStatusChange,
  onAddTaskInStatus,
  onRefresh,
  users,
  onEditTask,
  onViewHistory,
  onDeleteTask,
  onAddSubtask,
  onFollowUpTask,
  onOpenObjective,
  taskLinksMap = {},
  selection,
  reveal,
  onDropStatus,
  onMoveTaskToParent,
}: {
  tasks: WCTask[];
  selection: TaskSelection;
  reveal?: { id: number; n: number } | null;
  onDropStatus?: (ids: number[], status: string) => void;
  onSelectTask: (t: any) => void;
  onStatusChange: (id: number, status: string) => void;
  onAddTaskInStatus?: (status: string) => void;
  onRefresh?: () => void;
  users?: UserType[];
  onEditTask?: (t: WCTask) => void;
  onViewHistory?: (t: WCTask) => void;
  onDeleteTask?: (id: number) => void;
  onAddSubtask?: (parent: WCTask) => void;
  onFollowUpTask?: (task: any) => void;
  onOpenObjective?: (objectiveId: number) => void;
  taskLinksMap?: Record<string, TaskLinkInfo>;
  onMoveTaskToParent?: (taskId: number, parentId: number | null) => Promise<void>;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    in_progress: true,
    completed: true,
    blocked: true,
  });

  const toggleGroup = (groupKey: string) => {
    setExpandedGroups(prev => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  const [expandedTasks, setExpandedTasks] = useState<Record<number, boolean>>({});
  const [dragOverTaskId, setDragOverTaskId] = useState<number | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const anySelected = selection.count > 0;

  // Deep link to a task: open whatever hides it (its group, its parent's subtask list) so it can be flashed.
  useEffect(() => {
    if (!reveal) return;
    const path = pathTo(tasks, reveal.id);
    if (!path) return;
    const root: any = tasks.find(t => t.id === (path[0] ?? reveal.id));
    if (root) {
      const key = root.status === 'completed' || root.status === 'done' ? 'completed' : root.status === 'blocked' ? 'blocked' : 'in_progress';
      setExpandedGroups(prev => (prev[key] ? prev : { ...prev, [key]: true }));
    }
    if (path.length) setExpandedTasks(prev => ({ ...prev, ...Object.fromEntries(path.map(id => [id, true])) }));
  }, [reveal?.n]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Click on a row: Cmd/Ctrl or Shift-click picks it; a plain click opens it.
  const rowClick = (e: React.MouseEvent, task: any) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) {
      e.preventDefault();
      selection.toggle(task.id, e.shiftKey);
      return;
    }
    onSelectTask(task);
  };

  const hasTodaySubtask = (t: any): boolean => {
    const todayStr = new Date().toISOString().split('T')[0];
    return Array.isArray(t?.subtasks) && t.subtasks.some((st: any) => String(st.created_at || '').slice(0, 10) === todayStr || hasTodaySubtask(st));
  };

  const toggleExpandTask = (taskId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const tObj = tasks.find(x => Number(x.id) === Number(taskId));
    const current = expandedTasks[taskId] ?? hasTodaySubtask(tObj);
    setExpandedTasks(prev => ({ ...prev, [taskId]: !current }));
  };

  const [inlineAddSubtaskForId, setInlineAddSubtaskForId] = useState<number | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskDescription, setNewSubtaskDescription] = useState('');
  const [newSubtaskAssigneeId, setNewSubtaskAssigneeId] = useState('');

  return (
    <div className="space-y-4">
      {STATUS_COLS.map(col => {
        const colTasks = col.key === 'in_progress'
          ? tasks.filter(t => t.status !== 'completed' && t.status !== 'done' && t.status !== 'blocked')
          : col.key === 'completed'
            ? tasks.filter(t => t.status === 'completed' || t.status === 'done')
            : tasks.filter(t => t.status === 'blocked');
        const isGroupExpanded = expandedGroups[col.key];

        return (
          <div
            key={col.key}
            onDragOver={e => { if (onDropStatus && isTaskDrag(e)) { e.preventDefault(); setDragOverGroup(col.key); } }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverGroup(prev => (prev === col.key ? null : prev)); }}
            onDrop={e => {
              if (!onDropStatus || !isTaskDrag(e)) return;
              e.preventDefault();
              const ids = readDraggedIds(e);
              endTaskDrag(); setDragActive(false); setDragOverGroup(null);
              if (ids.length) onDropStatus(ids, col.key);
            }}
            className={cn(
              "bg-background-secondary border rounded-xl transition-all shadow-sm",
              dragOverGroup === col.key ? "border-accent-blue ring-2 ring-accent-blue/40" : dragActive ? "border-dashed border-accent-blue/50" : "border-border-subtle"
            )}
          >
            {/* Status Header Bar */}
            <div 
              onClick={() => toggleGroup(col.key)}
              className={cn(
                "p-3 flex items-center justify-between cursor-pointer select-none transition-colors",
                dragOverGroup === col.key ? "bg-accent-blue/10" : "bg-surface-card/10 hover:bg-surface-card/20"
              )}
            >
              <div className="flex items-center gap-2.5">
                <ChevronDown className={cn("w-4 h-4 text-text-muted transition-transform duration-200", isGroupExpanded ? "rotate-0" : "-rotate-90")} />
                <div className={cn("w-2.5 h-2.5 rounded-full", col.color, col.bg)} />
                <span className="text-xs font-bold text-text-primary uppercase tracking-wider">{col.label}</span>
                <span className="text-[10px] bg-background-primary border border-border-subtle px-2.5 py-0.5 rounded-full text-text-secondary font-bold">
                  {colTasks.length} {colTasks.length === 1 ? 'task' : 'tasks'}
                </span>
              </div>
              {dragActive && (
                <span className={cn("text-[11px] font-semibold normal-case", dragOverGroup === col.key ? "text-accent-blue" : "text-text-secondary")}>
                  {draggingIds().length > 1 ? `Drop to move ${draggingIds().length} tasks to ${col.label}` : `Drop here to move to ${col.label}`}
                </span>
              )}
            </div>

            {/* Tasks List */}
            {isGroupExpanded && (
              <div className="divide-y divide-border-subtle/50 bg-background-primary overflow-x-auto scrollbar-thin">
                {/* Column Headers Row */}
                {colTasks.length > 0 && (
                  <div className="hidden lg:flex items-center p-3.5 bg-background-secondary/40 border-b border-border-subtle text-[9px] 2xl:text-[10px] font-extrabold text-text-muted uppercase tracking-normal 2xl:tracking-wider select-none box-content gap-1 min-[1366px]:gap-1.5 2xl:gap-4 min-w-[1040px] min-[1366px]:min-w-[1140px] 2xl:min-w-[1320px]">
                    <div className="flex-1 min-w-[200px] min-[1366px]:min-w-[230px] pr-2 min-[1366px]:pr-4">Task & Project</div>
                    <div className="w-16 min-[1366px]:w-[72px] 2xl:w-20 flex-shrink-0">Start Date</div>
                    <div className="w-[132px] flex-shrink-0">Deadline</div>
                    <div className="w-[124px] min-[1366px]:w-[132px] flex-shrink-0" title="The day the work was actually finished">Finished on</div>
                    <div className="w-16 min-[1366px]:w-[72px] 2xl:w-20 flex-shrink-0">Overdue Days</div>
                    <div className="w-16 min-[1366px]:w-[72px] 2xl:w-20 flex-shrink-0">Assignee</div>
                    <div className="w-[68px] min-[1366px]:w-[76px] 2xl:w-24 flex-shrink-0">Transferred Info</div>
                    <div className="w-[68px] min-[1366px]:w-[76px] 2xl:w-24 flex-shrink-0">Subtasks Progress</div>
                    <div className="w-14 flex-shrink-0">Priority</div>
                    <div className="w-16 2xl:w-24 flex-shrink-0">View Subtask</div>
                    <div className="w-16 2xl:w-24 flex-shrink-0">Add Subtask</div>
                    <div className="w-20 2xl:w-24 flex-shrink-0 text-center font-bold text-accent-blue">Follow-up</div>
                    <div className="w-[108px] flex-shrink-0">Status</div>
                    <div className="w-16 flex-shrink-0 text-right pr-2">Actions</div>
                  </div>
                )}
                {colTasks.map(task => {
                  const today = new Date().toISOString().split('T')[0];
                  const isOverdue = task.deadline && task.deadline < today && task.status !== 'completed';
                  const hasSubtasks = task.subtasks && task.subtasks.length > 0;
                  const isTaskExpanded = expandedTasks[task.id] ?? hasTodaySubtask(task);
                  const completedSubtasks = task.subtasks ? task.subtasks.filter(s => s.status === 'completed').length : 0;
                  const totalSubtasks = task.subtasks ? task.subtasks.length : 0;

                  return (
                    <div 
                      key={task.id} 
                      data-task-id={task.id}
                      draggable={!!onMoveTaskToParent}
                      onDragStart={e => {
                        startTaskDrag(e, task.id, selection.selected);
                        setTimeout(() => setDragActive(true), 0);
                      }}
                      onDragEnd={() => { endTaskDrag(); setDragActive(false); setDragOverGroup(null); setDragOverTaskId(null); }}
                      onDragOver={e => {
                        if (onMoveTaskToParent && e.dataTransfer.types.includes(DND_ONE)) {
                          e.preventDefault();
                          e.stopPropagation();   // over a row means "make it a subtask", not "change status"
                          setDragOverGroup(null);
                          setDragOverTaskId(task.id);
                        }
                      }}
                      onDragLeave={() => setDragOverTaskId(prev => (prev === task.id ? null : prev))}
                      onDrop={e => {
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOverTaskId(null);
                        setDragActive(false);
                        const draggedId = Number(e.dataTransfer.getData(DND_ONE) || e.dataTransfer.getData('text/plain'));
                        endTaskDrag();
                        if (onMoveTaskToParent && draggedId && draggedId !== task.id) {
                          onMoveTaskToParent(draggedId, task.id);
                        }
                      }}
                      onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }}
                      onClick={e => rowClick(e, task)}
                      className={cn(
                        "p-3.5 hover:bg-surface-hover/30 transition-all cursor-pointer text-left space-y-3 relative group",
                        dragOverTaskId === task.id && "bg-purple-500/10 ring-2 ring-purple-500/50 rounded-lg",
                        selection.has(task.id) && "bg-accent-blue/5"
                      )}
                    >
                      {dragOverTaskId === task.id && (
                        <div className="text-[11px] font-bold text-purple-600 dark:text-purple-400">
                          Drop to make subtask under &ldquo;{task.title}&rdquo;
                        </div>
                      )}
                      {/* Main Task Metadata Row */}
                      {/* Desktop Aligned Row */}
                      <div className="hidden lg:flex items-center w-full gap-1 min-[1366px]:gap-1.5 2xl:gap-4 min-w-[1040px] min-[1366px]:min-w-[1140px] 2xl:min-w-[1320px]">
                        {/* 1. Title & Project (drag/select hidden until hovered or selected so full task name stays clear) */}
                        <div className="flex-1 min-w-[200px] min-[1366px]:min-w-[230px] pr-2 min-[1366px]:pr-4 relative">
                          <div className="flex items-start gap-1.5">
                            {onMoveTaskToParent && (
                              <div
                                onClick={e => e.stopPropagation()}
                                className={cn(
                                  // Always takes its space (so the row never jumps); fades in on hover.
                                  "flex items-center gap-1 mt-0.5 shrink-0 transition-opacity",
                                  anySelected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={selection.has(task.id)}
                                  onClick={e => { e.stopPropagation(); selection.toggle(task.id, e.shiftKey); }}
                                  onChange={() => {}}
                                  aria-label={`Select ${task.title}`}
                                  title="Select (Shift-click to select a range)"
                                  className="accent-blue-600 shrink-0 cursor-pointer w-3.5 h-3.5"
                                />
                                <span
                                  className="text-text-muted hover:text-text-primary cursor-grab shrink-0"
                                  title="Drag onto another task to make it a subtask, or onto a status to change it"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            )}
                            <h4 title={stripTaskCodePrefix(task.title, linkCode(taskLinksMap[String(task.id)]))} className="text-xs font-bold text-text-primary hover:text-accent-blue transition-colors leading-snug line-clamp-2 break-words flex items-center gap-1.5 flex-wrap">
                              {linkCode(taskLinksMap[String(task.id)]) && (
                                <span className="font-mono text-[10.5px] font-extrabold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                                  {formatDeptTaskCode(linkCode(taskLinksMap[String(task.id)]))}
                                </span>
                              )}
                              <span>{stripTaskCodePrefix(task.title, linkCode(taskLinksMap[String(task.id)]))}</span>
                            </h4>
                          </div>
                          {task.description && (
                            <p className="text-[10.5px] text-text-secondary line-clamp-1 mt-1 pl-0.5">
                              {task.description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2 mt-1.5">
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded-full">
                              {Math.round(task.status === 'completed' || task.status === 'done' ? 100 : (task.progress ?? 0))}%
                            </span>
                            {(task.comments_count ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded-full">
                                <MessageSquare className="w-2.5 h-2.5" /> {task.comments_count} follow-up{task.comments_count === 1 ? '' : 's'}
                              </span>
                            )}
                            <TaskFeatureChips taskId={task.id} />
                            {task.parent_title && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-accent-purple bg-accent-purple/5 border border-accent-purple/10 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-accent-purple animate-pulse" />
                                Subtask of: {stripTaskCodePrefix(task.parent_title)}
                              </span>
                            )}
                            {task.project_name && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-accent-blue bg-accent-blue/5 border border-accent-blue/10 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-accent-blue" />
                                {task.project_name}
                              </span>
                            )}
                            {(() => {
                              const tm = getTaskTimingMetrics(task);
                              return (
                                <>
                                  {tm.slotLabel && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded-full">
                                      <Clock className="w-2.5 h-2.5" /> {tm.slotLabel}
                                    </span>
                                  )}
                                  {tm.spanLabel && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-text-secondary bg-background-secondary border border-border-subtle px-1.5 py-0.5 rounded-full">
                                      {tm.spanLabel}
                                    </span>
                                  )}
                                  {tm.extendedLabel && (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 rounded-full">
                                      {tm.extendedLabel}
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        {/* 2. Start Date */}
                        <div className="w-16 min-[1366px]:w-[72px] 2xl:w-20 flex-shrink-0 text-[10px] font-bold text-text-secondary">
                          {task.start_date ? task.start_date : '—'}
                        </div>

                        {/* 3. Target Date (fixed initial date) */}
                        <div className="w-[132px] flex-shrink-0">
                          <RowDeadline task={task} label={linkCode(taskLinksMap[String(task.id)])} onChanged={onRefresh} />
                        </div>

                        {/* 4. Finished on: the day the work was actually done (editable + history) */}
                        <div className="w-[124px] min-[1366px]:w-[132px] flex-shrink-0">
                          <CompletionDateCell task={task} onSaved={onRefresh} />
                        </div>

                        {/* 4. Overdue Days (open overdue OR completed late) */}
                        <div className="w-16 min-[1366px]:w-[72px] 2xl:w-20 flex-shrink-0 text-[10px] font-bold">
                          {(() => {
                            const { overdueDays, isCompletedLate } = getTaskTimingMetrics(task);
                            if (!overdueDays) return <span className="text-text-muted">—</span>;
                            return (
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded-full border",
                                  isCompletedLate
                                    ? "text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/20"
                                    : "text-accent-red bg-accent-red/5 border-accent-red/10"
                                )}
                                title={isCompletedLate ? `Completed ${overdueDays} day(s) after deadline` : `Overdue by ${overdueDays} day(s)`}
                              >
                                {overdueDays}{isCompletedLate ? 'd late' : ` ${overdueDays === 1 ? 'day' : 'days'}`}
                              </span>
                            );
                          })()}
                        </div>

                        {/* 5. Assignee */}
                        <div className="w-16 min-[1366px]:w-[72px] 2xl:w-20 flex-shrink-0">
                          {task.assigned_to_name ? (
                            <div className="flex items-center gap-1.5" title={`Assigned to ${task.assigned_to_name}`}>
                              {task.assigned_to_avatar ? (
                                <img src={task.assigned_to_avatar} className="w-5 h-5 rounded-full object-cover border border-border-subtle flex-shrink-0" alt={task.assigned_to_name} />
                              ) : (
                                <div className="w-5 h-5 rounded-full bg-accent-blue text-white flex items-center justify-center text-[9px] font-bold flex-shrink-0">{task.assigned_to_name.charAt(0)}</div>
                              )}
                              <span className="text-[10px] text-text-secondary max-w-[60px] truncate">{task.assigned_to_name.split(' ')[0]}</span>
                            </div>
                          ) : (
                            <span className="text-[9px] text-text-muted font-bold select-none border border-dashed px-1.5 py-0.5 rounded">Unassigned</span>
                          )}
                        </div>

                        {/* 6. Transferred Info */}
                        <div className="w-[68px] min-[1366px]:w-[76px] 2xl:w-24 flex-shrink-0 text-[10px] text-text-secondary font-bold truncate">
                          {task.transfer_date && task.transfer_to_name ? (
                            <div className="flex flex-col min-w-0" title={`Transferred to ${task.transfer_to_name} on ${task.transfer_date}`}>
                              <span className="text-accent-blue text-[9px] bg-accent-blue/5 border border-accent-blue/10 px-1.5 py-0.5 rounded-md inline-block max-w-max truncate">
                                {task.transfer_date}
                              </span>
                              <span className="text-[9px] text-text-muted truncate mt-0.5">
                                to {task.transfer_to_name.split(' ')[0]}
                              </span>
                            </div>
                          ) : (
                            <span className="text-text-muted pl-4">—</span>
                          )}
                        </div>

                        {/* 7. Subtasks Progress */}
                        <div className="w-[68px] min-[1366px]:w-[76px] 2xl:w-24 flex-shrink-0" onClick={e => e.stopPropagation()}>
                          {totalSubtasks > 0 ? (
                            <div>
                              <div className="flex justify-between text-[9px] font-bold text-text-secondary mb-1">
                                <span>Subtasks</span>
                                <span>{completedSubtasks}/{totalSubtasks}</span>
                              </div>
                              <div className="w-full bg-border-subtle rounded-full h-1 overflow-hidden">
                                <div className="bg-accent-green h-1 rounded-full" style={{ width: `${(completedSubtasks / totalSubtasks) * 100}%` }} />
                              </div>
                            </div>
                          ) : (
                            <span className="text-[10px] text-text-muted select-none pl-2">—</span>
                          )}
                        </div>

                        {/* 8. CEO Priority */}
                        <div className="w-14 flex-shrink-0">
                          <PriorityBadge p={(task as any).ceo_priority} />
                        </div>

                        {/* 9. View Subtask Button */}
                        <div className="w-16 2xl:w-24 flex-shrink-0" onClick={e => e.stopPropagation()}>
                          {hasSubtasks ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandTask(task.id, e);
                              }}
                              className="px-2 py-1 bg-background-secondary hover:bg-surface-hover border border-border-subtle/50 text-[9px] font-bold rounded text-text-secondary hover:text-text-primary transition-all flex items-center gap-1 select-none w-full justify-center"
                            >
                              <ChevronDown className={cn("w-3 h-3 text-text-muted transition-transform duration-200", isTaskExpanded ? "rotate-0" : "-rotate-90")} />
                              {isTaskExpanded ? 'Hide' : 'View'}
                            </button>
                          ) : (
                            <span className="text-[10px] text-text-muted select-none pl-6">—</span>
                          )}
                        </div>

                        {/* 10. Add Subtask Button */}
                        <div className="w-16 2xl:w-24 flex-shrink-0" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onAddSubtask) onAddSubtask(task);
                            }}
                            className="px-2 py-1 bg-background-secondary hover:bg-surface-hover border border-border-subtle/50 text-[9px] font-bold rounded text-text-secondary hover:text-text-primary transition-all flex items-center gap-1 select-none w-full justify-center"
                          >
                            <Plus className="w-3 h-3 text-text-muted" /> Add
                          </button>
                        </div>

                        {/* 10b. Dedicated Follow-up Button */}
                        <div className="w-20 2xl:w-24 flex-shrink-0 flex justify-center" onClick={e => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onFollowUpTask) onFollowUpTask(task);
                              else onSelectTask(task);
                            }}
                            className="px-2.5 py-1 bg-accent-blue/15 hover:bg-accent-blue text-accent-blue hover:text-white border border-accent-blue/40 text-[9px] font-bold rounded transition-all flex items-center gap-1 select-none hover:scale-105 active:scale-95 shadow-xs"
                            title="Open Updates & Follow-up thread"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>Follow-up</span>
                          </button>
                        </div>

                        {/* 11. Status Select */}
                        <div className="w-[108px] flex-shrink-0" onClick={e => e.stopPropagation()}>
                          <StatusPill status={task.status} onChange={s => onStatusChange(task.id, s)} />
                        </div>

                        {/* 12. Action Buttons */}
                        <div className="w-16 flex-shrink-0 flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                          {onEditTask && (
                            <button 
                              onClick={() => onEditTask(task)} 
                              className="p-1.5 rounded-lg hover:bg-background-secondary text-text-muted hover:text-accent-blue transition-colors" 
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onViewHistory && (
                            <button 
                              onClick={() => onViewHistory(task)} 
                              className="p-1.5 rounded-lg hover:bg-background-secondary text-text-muted hover:text-accent-green transition-colors" 
                              title="History"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteTask && (
                            <button 
                              onClick={() => onDeleteTask(task.id)} 
                              className="p-1.5 rounded-lg hover:bg-background-secondary text-text-muted hover:text-accent-red transition-colors" 
                              title="Delete"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Mobile Layout: Stacked Card Style */}
                      <div className="flex flex-col lg:hidden gap-3.5">
                        {/* Title Block */}
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-text-primary hover:text-accent-blue transition-colors leading-normal break-words flex items-center gap-1.5 flex-wrap">
                            {linkCode(taskLinksMap[String(task.id)]) && (
                              <span className="font-mono text-[10.5px] font-extrabold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                                {formatDeptTaskCode(linkCode(taskLinksMap[String(task.id)]))}
                              </span>
                            )}
                            <span>{stripTaskCodePrefix(task.title, linkCode(taskLinksMap[String(task.id)]))}</span>
                          </h4>
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            <TaskFeatureChips taskId={task.id} />
                            {task.parent_title && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-accent-purple bg-accent-purple/5 border border-accent-purple/10 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-accent-purple animate-pulse" />
                                Subtask of: {stripTaskCodePrefix(task.parent_title)}
                              </span>
                            )}
                            {task.project_name && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-accent-blue bg-accent-blue/5 border border-accent-blue/10 px-2 py-0.5 rounded-full">
                                <span className="w-1.5 h-1.5 rounded-full bg-accent-blue" />
                                {task.project_name}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Middle metadata bar */}
                        <div className="flex flex-wrap items-center gap-3.5 text-xs">
                          {/* CEO Priority Badge (only shown if set by CEO) */}
                          <PriorityBadge p={(task as any).ceo_priority} />

                          {/* Deadline */}
                          <RowDeadline task={task} label={linkCode(taskLinksMap[String(task.id)])} onChanged={onRefresh} />

                          {/* Assignee Avatar */}
                          {task.assigned_to_name ? (
                            <div className="flex items-center gap-1.5">
                              {task.assigned_to_avatar ? (
                                <img src={task.assigned_to_avatar} className="w-5 h-5 rounded-full object-cover border border-border-subtle flex-shrink-0" alt={task.assigned_to_name} />
                              ) : (
                                <div className="w-5 h-5 rounded-full bg-accent-blue text-white flex items-center justify-center text-[9px] font-bold flex-shrink-0">{task.assigned_to_name.charAt(0)}</div>
                              )}
                              <span className="text-[10px] text-text-secondary">{task.assigned_to_name}</span>
                            </div>
                          ) : (
                            <span className="text-[9px] text-text-muted font-bold select-none border border-dashed px-1.5 py-0.5 rounded">Unassigned</span>
                          )}
                        </div>

                        {/* Progress Bar (Mobile) */}
                        {totalSubtasks > 0 && (
                          <div className="bg-background-secondary/50 p-2.5 rounded-lg border border-border-subtle/30" onClick={e => e.stopPropagation()}>
                            <div className="flex justify-between text-[9px] font-bold text-text-secondary mb-1">
                              <span>Subtasks Progress</span>
                              <span>{completedSubtasks}/{totalSubtasks}</span>
                            </div>
                            <div className="w-full bg-border-subtle rounded-full h-1 overflow-hidden">
                              <div className="bg-accent-green h-1 rounded-full" style={{ width: `${(completedSubtasks / totalSubtasks) * 100}%` }} />
                            </div>
                          </div>
                        )}

                        {/* Actions Block (Mobile) */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle/30" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onFollowUpTask) onFollowUpTask(task);
                                else onSelectTask(task);
                              }}
                              className="px-2 py-1 bg-accent-blue/15 hover:bg-accent-blue text-accent-blue hover:text-white border border-accent-blue/40 text-[9px] font-bold rounded transition-all flex items-center gap-1 select-none shadow-xs cursor-pointer"
                              title="Open Updates & Follow-up thread"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>Follow-up</span>
                            </button>

                            {hasSubtasks && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandTask(task.id, e);
                                }}
                                className="px-2 py-1 bg-background-secondary hover:bg-surface-hover border border-border-subtle/50 text-[9px] font-bold rounded text-text-secondary hover:text-text-primary transition-all flex items-center gap-1 select-none cursor-pointer"
                              >
                                <ChevronDown className={cn("w-3 h-3 text-text-muted transition-transform duration-200", isTaskExpanded ? "rotate-0" : "-rotate-90")} />
                                {isTaskExpanded ? 'Hide' : 'Subtasks'}
                              </button>
                            )}

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onAddSubtask) onAddSubtask(task);
                              }}
                              className="px-2 py-1 bg-background-secondary hover:bg-surface-hover border border-border-subtle/50 text-[9px] font-bold rounded text-text-secondary hover:text-text-primary transition-all flex items-center gap-1 select-none cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5 text-text-muted" /> Subtask
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={task.status}
                              onChange={e => onStatusChange(task.id, e.target.value)}
                              className="bg-background-secondary border border-border-subtle text-[10px] rounded p-1 text-text-secondary outline-none cursor-pointer font-bold"
                            >
                              {STATUS_OPTIONS.map(o => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                              ))}
                            </select>

                            <div className="flex items-center gap-1 border-l border-border-subtle/40 pl-1.5">
                              {onEditTask && (
                                <button 
                                  onClick={() => onEditTask(task)} 
                                  className="p-1 rounded bg-background-secondary hover:bg-surface-hover text-text-muted hover:text-accent-blue transition-colors cursor-pointer" 
                                  title="Edit"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onViewHistory && (
                                <button 
                                  onClick={() => onViewHistory(task)} 
                                  className="p-1 rounded bg-background-secondary hover:bg-surface-hover text-text-muted hover:text-accent-green transition-colors cursor-pointer" 
                                  title="History"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onDeleteTask && (
                                <button 
                                  onClick={() => onDeleteTask(task.id)} 
                                  className="p-1 rounded bg-background-secondary hover:bg-surface-hover text-text-muted hover:text-accent-red transition-colors cursor-pointer" 
                                  title="Delete"
                                >
                                  <Trash className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Expandable subtasks list */}
                      {hasSubtasks && isTaskExpanded && (
                        <div className="pl-2 sm:pl-6 pt-2 sm:pt-3 border-t border-border-subtle/30 space-y-2">
                          <div className="text-[9px] font-bold uppercase tracking-wider text-text-muted select-none">Subtasks</div>
                          
                          {/* Subtasks Headers Row (hidden on mobile) */}
                          <div className="hidden lg:flex items-center p-2 bg-background-secondary/30 rounded-lg border border-border-subtle/20 text-[9px] font-bold text-text-muted uppercase tracking-wider select-none gap-2 2xl:gap-4 min-w-[1148px] 2xl:min-w-[1308px]">
                            <div className="flex-1 min-w-[180px] pr-3 pl-2">Subtask Title</div>
                            <div className="w-[104px] flex-shrink-0">Code</div>
                            <div className="w-24 flex-shrink-0">Department</div>
                            <div className="w-32 flex-shrink-0">Description</div>
                            <div className="w-20 flex-shrink-0">Start Date</div>
                            <div className="w-[132px] flex-shrink-0">Deadline</div>
                            <div className="w-32 flex-shrink-0" title="The day the work was actually finished">Finished on</div>
                            <div className="w-20 flex-shrink-0">Overdue Days</div>
                            <div className="w-20 flex-shrink-0">Assignee</div>
                            <div className="w-24 flex-shrink-0">Transferred Info</div>
                            <div className="w-[108px] flex-shrink-0">Status</div>
                            <div className="w-36 flex-shrink-0 text-right pr-2">Actions / Follow-up</div>
                          </div>

                          <div className="grid grid-cols-1 gap-1.5">
                            <RecursiveWorkcenterSubtaskList
                              subtasks={task.subtasks}
                              onSelectTask={onSelectTask}
                              onStatusChange={onStatusChange}
                              onEditTask={onEditTask}
                              onDeleteTask={onDeleteTask}
                              depth={1}
                              onAddSubtask={onAddSubtask}
                              onFollowUpTask={onFollowUpTask}
                              onOpenObjective={onOpenObjective}
                              onRefresh={onRefresh}
                              taskLinksMap={taskLinksMap}
                              onMoveTaskToParent={onMoveTaskToParent}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {colTasks.length === 0 && (
                  <div className="text-center py-8 text-[11px] text-text-muted select-none">No tasks in this group</div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ─── Table View ──────────────────────────────────────────────────────────── */

function TaskTableView({
  tasks,
  taskLinksMap = {},
  selection,
  onSelectTask,
  onStatusChange,
  onRefresh,
  onOpenObjective,
}: {
  tasks: WCTask[];
  taskLinksMap?: Record<string, TaskLinkInfo>;
  selection: TaskSelection;
  onSelectTask: (t: any) => void;
  onStatusChange: (id: number, status: string) => void;
  onRefresh?: () => void;
  onOpenObjective?: (objectiveId: number) => void;
}) {
  const anySelected = selection.count > 0;
  const allSelected = tasks.length > 0 && tasks.every(t => selection.has(t.id));
  const th = "text-[10px] font-bold uppercase tracking-wider text-text-muted";
  return (
    <div className="bg-background-secondary border border-border-subtle rounded-xl overflow-x-auto scrollbar-thin text-left shadow-sm">
      <Table className="min-w-[1440px]">
        <TableHeader>
          <TableRow>
            <TableHead className="w-9 pr-0">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => (allSelected ? selection.clear() : selection.setAll(tasks.map(t => t.id)))}
                aria-label="Select all tasks"
                title="Select all (Cmd/Ctrl+A)"
                className="accent-blue-600 cursor-pointer w-3.5 h-3.5"
              />
            </TableHead>
            <TableHead className={th}>Title</TableHead>
            <TableHead className={th}>Assignee</TableHead>
            <TableHead className={th}>Project</TableHead>
            <TableHead className={th}>Priority</TableHead>
            <TableHead className={th}>Deadline</TableHead>
            <TableHead className={th} title="The day the work was actually finished">Finished on</TableHead>
            <TableHead className={th}>Status</TableHead>
            <TableHead className={cn(th, "text-center")}>Follow-up</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map(task => {
            const link = taskLinksMap[String(task.id)];
            const dCode = link ? getDeptDisplayCode(link.department) : '';
            const code = linkCode(link);
            return (
            <TableRow
              key={task.id}
              data-task-id={task.id}
              onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }}
              onClick={e => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) { e.preventDefault(); selection.toggle(task.id, e.shiftKey); return; }
                onSelectTask(task);
              }}
              className={cn("group cursor-pointer hover:bg-surface-hover transition-colors", selection.has(task.id) && "bg-accent-blue/5")}
            >
              <TableCell className="w-9 pr-0" onClick={e => e.stopPropagation()}>
                <input
                  type="checkbox"
                  checked={selection.has(task.id)}
                  onClick={e => { e.stopPropagation(); selection.toggle(task.id, e.shiftKey); }}
                  onChange={() => {}}
                  aria-label={`Select ${task.title}`}
                  title="Select (Shift-click to select a range)"
                  className={cn("accent-blue-600 cursor-pointer w-3.5 h-3.5 transition-opacity", anySelected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100")}
                />
              </TableCell>
              <TableCell className="font-bold text-xs min-w-[200px]">
                <div>{stripTaskCodePrefix(task.title, code)}</div>
                {task.description && <div className="text-[10.5px] font-normal text-text-secondary line-clamp-1 mt-0.5">{task.description}</div>}
                {(() => {
                  const tm = getTaskTimingMetrics(task);
                  if (!tm.overdueDays && !tm.spanLabel && !tm.slotLabel && !tm.extendedLabel) return null;
                  return (
                    <div className="flex flex-wrap gap-1 mt-1 text-[9.5px] font-bold">
                      {tm.overdueDays ? (
                        <span className={cn("px-1.5 py-0.2 rounded", tm.isCompletedLate ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-accent-red/10 text-accent-red")}>
                          {tm.overdueDays}d {tm.isCompletedLate ? 'late' : 'overdue'}
                        </span>
                      ) : null}
                      {tm.spanLabel && <span className="px-1.5 py-0.2 rounded bg-background-secondary text-text-secondary border border-border-subtle">{tm.spanLabel}</span>}
                      {tm.slotLabel && <span className="px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono">{tm.slotLabel}</span>}
                      {tm.extendedLabel && <span className="px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">{tm.extendedLabel}</span>}
                    </div>
                  );
                })()}
              </TableCell>
              <TableCell>
                {task.assigned_to_name ? (
                  <div className="flex items-center gap-2">
                    {task.assigned_to_avatar ? (
                      <img src={task.assigned_to_avatar} className="w-5 h-5 rounded-full object-cover border border-border-subtle" alt={task.assigned_to_name} />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-accent-blue text-white flex items-center justify-center text-[9px] font-bold">{task.assigned_to_name.charAt(0)}</div>
                    )}
                    <span className="text-[11px] font-medium">{task.assigned_to_name}</span>
                  </div>
                ) : (
                  <span className="text-[11px] text-text-muted font-medium">Unassigned</span>
                )}
              </TableCell>
              <TableCell className="text-[11px] text-text-secondary font-semibold">{task.project_name || 'General'}</TableCell>
              <TableCell>
                <PriorityBadge p={(task as any).ceo_priority} />
              </TableCell>
              <TableCell onClick={e => e.stopPropagation()}>
                <RowDeadline task={task} label={code} onChanged={onRefresh} />
              </TableCell>
              <TableCell>
                <CompletionDateCell task={task} onSaved={onRefresh} />
              </TableCell>
              <TableCell onClick={e => e.stopPropagation()}>
                <div className="flex items-center gap-1.5">
                  <StatusPill status={task.status} onChange={st => onStatusChange(task.id, st)} />
                  <span className="text-[10.5px] font-bold text-text-secondary">{Math.round(task.status === 'completed' || task.status === 'done' ? 100 : (task.progress ?? 0))}%</span>
                </div>
              </TableCell>
              <TableCell onClick={e => e.stopPropagation()} className="text-center">
                <button
                  type="button"
                  onClick={() => onSelectTask(task)}
                  className="px-2.5 py-1 bg-accent-blue/15 hover:bg-accent-blue text-accent-blue hover:text-white border border-accent-blue/40 text-[9px] font-bold rounded transition-all inline-flex items-center gap-1 select-none shadow-xs"
                  title="View updates or post a follow-up"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>{(task.comments_count ?? 0) > 0 ? `${task.comments_count} Follow-up${task.comments_count === 1 ? '' : 's'}` : 'Follow-up'}</span>
                </button>
              </TableCell>
            </TableRow>
            );
          })}
          {tasks.length === 0 && (
            <TableRow>
              <TableCell colSpan={11} className="text-center py-12 text-[11px] text-text-muted">No tasks found</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

/* ─── Task Detail Dialog ──────────────────────────────────────────────────── */

function DetailSubtaskList({ subtasks, task, onSelectTask, onRefreshTask, onAddSubtask, depth = 0 }: any) {
  if (!subtasks || subtasks.length === 0) return null;
  return (
    <>
      {subtasks.map((st: any) => {
        const isCompleted = st.status === 'completed' || st.status === 'done';
        const hasChildren = st.subtasks && st.subtasks.length > 0;
        return (
          <React.Fragment key={st.id}>
            <div 
              className="flex items-center gap-2 bg-background-primary p-2 rounded border border-border-subtle/30 group hover:border-text-muted transition-colors"
              style={{ marginLeft: `${depth * 16}px` }}
            >
              <button
                type="button"
                onClick={async () => {
                  const newStatus = isCompleted ? 'todo' : 'completed';
                  await workcenterService.updateStatus(st.id, newStatus);
                  if (onRefreshTask) onRefreshTask(task.id);
                }}
                className="p-0.5 hover:bg-surface-hover rounded"
              >
                <CheckCircle className={cn("w-3.5 h-3.5 transition-colors", isCompleted ? "text-accent-green" : "text-text-muted hover:text-text-primary")} />
              </button>
              <span
                onClick={() => onSelectTask && onSelectTask({ id: st.id })}
                className={cn("text-[11px] text-text-primary flex-1 font-medium truncate cursor-pointer hover:text-accent-blue hover:underline", isCompleted && "line-through text-text-muted")}
              >
                {depth > 0 ? '↳ ' : ''}{st.title}
              </span>
              {st.assigned_to_name && (
                <span className="text-[8px] bg-background-secondary border border-border-subtle px-1.5 py-0.5 rounded text-text-secondary font-bold flex-shrink-0">
                  {st.assigned_to_name.split(' ')[0]}
                </span>
              )}
              {onAddSubtask && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddSubtask(st);
                  }}
                  className="p-1 text-text-muted hover:text-accent-blue hover:bg-surface-hover rounded transition-colors opacity-70 group-hover:opacity-100 flex-shrink-0"
                  title="Add sub-subtask under this subtask"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="text-[10px] text-text-secondary px-2 pb-1" style={{ marginLeft: `${depth * 16}px` }}>
              {(() => {
                const doneRaw = st.actual_completion_date || (isCompleted ? st.updated_at : null);
                let tookStr = '';
                if (isCompleted && st.scheduled_start_time && st.scheduled_end_time) {
                  const [sh, sm] = String(st.scheduled_start_time).split(':').map(Number);
                  const [eh, em] = String(st.scheduled_end_time).split(':').map(Number);
                  const mins = (eh * 60 + em) - (sh * 60 + sm);
                  if (mins > 0) tookStr = mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}` : `${mins}m`;
                } else if (isCompleted && doneRaw && (st.start_date || st.created_at)) {
                  const diffMs = new Date(doneRaw).getTime() - new Date(st.start_date || st.created_at).getTime();
                  if (!isNaN(diffMs) && diffMs >= 0) {
                    const hrs = Math.round(diffMs / 3600000);
                    tookStr = hrs >= 24 ? `${Math.round(hrs / 24)}d` : `${Math.max(1, hrs)}h`;
                  }
                }
                return (
                  <>
                    Audit: {st.assigned_by_name ? `${st.assigned_by_name} assigned` : 'Assigned'} to <b>{st.assigned_to_name || 'Unassigned'}</b>
                    {st.created_at ? ` (${String(st.created_at).slice(0, 16).replace('T', ' ')})` : ''}
                    {st.scheduled_start_time ? ` · Slot ${st.scheduled_start_time}${st.scheduled_end_time ? `–${st.scheduled_end_time}` : ''}` : ''}
                    {isCompleted
                      ? ` → Completed${doneRaw ? ` (${String(doneRaw).slice(0, 16).replace('T', ' ')})` : ''}${tookStr ? ` · took ${tookStr}` : ''}${st.extended_time ? ` (+${st.extended_time}h extended)` : ''}`
                      : ' → Still in progress'}
                  </>
                );
              })()}
            </div>
            {hasChildren && (
              <DetailSubtaskList 
                subtasks={st.subtasks}
                task={task}
                onSelectTask={onSelectTask}
                onRefreshTask={onRefreshTask}
                depth={depth + 1}
                onAddSubtask={onAddSubtask}
              />
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}

function TaskDetailDialog({
  task,
  open,
  onClose,
  onEdit,
  onDelete,
  onTransitionStatus,
  onTransfer,
  onStatusChange,
  allUsers,
  onRefreshTask,
  onSelectTask,
  onAddSubtask,
  defaultTab,
  allTasks = [],
  onBulkMoveParent,
  onMoveTaskToParent,
  link,
  onMoveDeadline,
}: {
  link?: TaskLinkInfo | null;
  onMoveDeadline?: (t: WCTask) => void;
  task: WCTask | null;
  open: boolean;
  onClose: () => void;
  onEdit: (t: WCTask) => void;
  onDelete: (id: number) => void;
  onTransitionStatus: (id: number, status: string) => void;
  onTransfer: (t: WCTask) => void;
  onStatusChange: (id: number, status: string) => void;
  allUsers: UserType[];
  onRefreshTask: (id: number) => void;
  onSelectTask?: (taskItem: { id: number }) => void;
  onAddSubtask?: (parent: WCTask) => void;
  defaultTab?: 'details' | 'updates' | 'history' | 'transfers';
  allTasks?: WCTask[];
  onBulkMoveParent?: (taskIds: number[], parentId: number | null) => Promise<void>;
  onMoveTaskToParent?: (taskId: number, parentId: number | null) => Promise<void>;
}) {
  const [history, setHistory] = useState<WCHistoryEntry[]>([]);
  const [transfers, setTransfers] = useState<WCTransfer[]>([]);
  const [timelineKey, setTimelineKey] = useState(0);
  const taskCode = linkCode(link);
  const [activeTab, setActiveTab] = useState<'details' | 'updates' | 'history' | 'transfers'>(defaultTab || 'details');
  const lastTaskIdRef = useRef<number | null>(null);
  const { userProfile } = useStore();
  const [showAttachSubtask, setShowAttachSubtask] = useState(false);
  const [attachSubSearch, setAttachSubSearch] = useState('');
  const [attachSelectedIds, setAttachSelectedIds] = useState<Set<number>>(new Set());
  const [attachingBusy, setAttachingBusy] = useState(false);

  // Comments / Updates state
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newCommentText, setNewCommentText] = useState('');
  const [isFollowupCompleted, setIsFollowupCompleted] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [commentFeedback, setCommentFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<{ filename: string; url: string }[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [replyingToId, setReplyingToId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyIsCompleted, setReplyIsCompleted] = useState(false);
  const [postingReply, setPostingReply] = useState(false);

  // Track checked updates count to clear top-right notification pill once user visits updates tab
  const [viewedCount, setViewedCount] = useState<number>(0);

  useEffect(() => {
    if (!task) return;
    try {
      const stored = Number(localStorage.getItem(`nurofin-viewed-updates:${task.id}`) || 0);
      setViewedCount(stored);
    } catch {
      setViewedCount(0);
    }
  }, [task?.id]);

  useEffect(() => {
    if (!task) return;
    if (activeTab === 'updates' || defaultTab === 'updates') {
      try {
        localStorage.setItem(`nurofin-viewed-updates:${task.id}`, String(comments.length));
      } catch {}
      setViewedCount(comments.length);
    }
  }, [activeTab, defaultTab, task?.id, comments.length]);

  const newUncheckedCount = Math.max(0, comments.length - viewedCount);

  // Check if currently logged in user is tagged in a comment
  const isCurrentUserTaggedInComment = (commentItem: TaskComment): boolean => {
    if (!userProfile || !commentItem || !commentItem.content) return false;
    
    const content = commentItem.content;
    if (!content.includes('@')) return false;

    // Names/handles to test for current user
    const candidates: string[] = [];
    if (userProfile.name) {
      const cleanName = userProfile.name.trim();
      candidates.push(cleanName);
      const nameParts = cleanName.split(/\s+/).filter(Boolean);
      if (nameParts.length > 1) {
        candidates.push(nameParts[0]); // first name, e.g. "Nebisha"
      }
    }
    if (userProfile.email) {
      const prefix = userProfile.email.split('@')[0].trim();
      if (prefix) candidates.push(prefix);
    }

    // Check if current user ID is listed in attachments JSON
    if (commentItem.attachments) {
      try {
        const att = typeof commentItem.attachments === 'string' 
          ? JSON.parse(commentItem.attachments) 
          : commentItem.attachments;
        if (att && Array.isArray(att.tagged_user_ids)) {
          if (att.tagged_user_ids.some((id: any) => String(id) === String(userProfile.id))) {
            return true;
          }
        }
      } catch {}
    }

    // Check @mentions
    for (const cand of candidates) {
      if (!cand || cand.length < 2) continue;
      const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`@${escaped}(?=[\\s,.:;!?)]|$)`, 'i');
      if (regex.test(content)) {
        return true;
      }
    }

    return false;
  };

  const [loading, setLoading] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskDescription, setNewSubtaskDescription] = useState('');
  const [newSubtaskAssigneeId, setNewSubtaskAssigneeId] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);

  // Description inline edit state
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editDescValue, setEditDescValue] = useState(task?.description || '');
  const [savingDesc, setSavingDesc] = useState(false);

  const loadComments = useCallback(async () => {
    if (!task) return;
    setLoadingComments(true);
    try {
      const data = await workcenterService.getComments(task.id);
      setComments(data || []);
    } catch (err) {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  }, [task?.id]);

  const handleToggleCommentCompletion = async (commentId: number, currentStatus: boolean) => {
    if (!task) return;
    try {
      await workcenterService.updateComment(task.id, commentId, {
        is_followup_completed: !currentStatus,
      });
      await loadComments();
      if (onRefreshTask) onRefreshTask(task.id);
    } catch (err) {
      console.error('Failed to update follow-up status:', err);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !task) return;
    setUploadingFile(true);
    try {
      const res = await workcenterService.uploadAttachment(task.id, file);
      setAttachedFiles(prev => [...prev, { filename: res.filename || file.name, url: res.url }]);
    } catch (err) {
      console.error('Upload failed:', err);
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handlePostComment = async () => {
    if (!newCommentText.trim() || !task) return;
    setPostingComment(true);
    setCommentFeedback(null);
    try {
      await workcenterService.addComment(task.id, {
        content: newCommentText.trim(),
        is_followup_completed: isFollowupCompleted,
        attachments: attachedFiles,
      });
      setNewCommentText('');
      setIsFollowupCompleted(false);
      setAttachedFiles([]);
      setCommentFeedback({ type: 'success', message: 'Update posted successfully!' });
      setTimeout(() => setCommentFeedback(null), 3500);
      await loadComments();
      if (onRefreshTask) onRefreshTask(task.id);
    } catch (err: any) {
      console.error('Failed to post update:', err);
      setCommentFeedback({
        type: 'error',
        message: err?.message || 'Failed to post update. Please try again.',
      });
    } finally {
      setPostingComment(false);
    }
  };

  const handlePostReply = async (parentId: number) => {
    if (!replyText.trim() || !task) return;
    setPostingReply(true);
    try {
      await workcenterService.addComment(task.id, {
        content: replyText.trim(),
        parent_id: parentId,
        is_followup_completed: replyIsCompleted,
      });
      setReplyText('');
      setReplyIsCompleted(false);
      setReplyingToId(null);
      await loadComments();
      if (onRefreshTask) onRefreshTask(task.id);
    } catch (err) {
      console.error('Failed to post reply:', err);
    } finally {
      setPostingReply(false);
    }
  };

  const handleAddSubtask = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newSubtaskTitle.trim() || !task) return;
    setAddingSubtask(true);
    try {
      await workcenterService.createTask({
        title: newSubtaskTitle.trim(),
        parent_id: task.id,
        project_id: task.project_id || undefined,
        quarter_id: task.quarter_id || undefined,
        priority: 'medium',
        assigned_to_id: newSubtaskAssigneeId ? Number(newSubtaskAssigneeId) : undefined,
        start_date: todayStr(),
        deadline: task.deadline || todayStr(),
        description: newSubtaskDescription.trim() || undefined,
      });
      setNewSubtaskTitle('');
      setNewSubtaskDescription('');
      setNewSubtaskAssigneeId('');
      if (onRefreshTask) onRefreshTask(task.id);
    } catch (err) {
      console.error(err);
    } finally {
      setAddingSubtask(false);
    }
  };

  useEffect(() => {
    if (!task || !open) {
      lastTaskIdRef.current = null;
      return;
    }

    const isNewTask = lastTaskIdRef.current !== task.id;
    lastTaskIdRef.current = task.id;

    if (isNewTask) {
      setActiveTab(defaultTab || 'details');
      setIsEditingDescription(false);
      setEditDescValue(task.description || '');
      setReplyingToId(null);
      setAttachedFiles([]);
      setNewCommentText('');
      setIsFollowupCompleted(false);
      setCommentFeedback(null);
    }

    setLoading(true);
    loadComments();
    Promise.all([
      workcenterService.getHistory(task.id).catch(() => []),
      workcenterService.getTransfers(task.id).catch(() => []),
    ]).then(([h, t]) => {
      setHistory(h);
      setTransfers(t);
      setLoading(false);
    });
  }, [task?.id, open, defaultTab, loadComments]);

  if (!task) return null;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-3xl md:max-w-4xl w-[96vw] max-h-[90vh] flex flex-col p-0 overflow-hidden font-sans text-left bg-background-secondary shadow-2xl border border-border-subtle rounded-xl">
        <DialogHeader className="p-5 pb-3 border-b border-border-subtle bg-background-secondary/80 flex-shrink-0 pr-12 text-left">
          <div className="flex justify-between items-start gap-4">
            <div className="space-y-1.5 min-w-0">
              <DialogTitle className="text-base sm:text-lg font-bold text-text-primary leading-tight break-words">
                {task.title}
              </DialogTitle>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <CodeChip code={taskCode} />
                <TaskObjectiveBadge taskId={task.id} />
                <TaskFeatureChips taskId={task.id} size="md" />
              </div>
            </div>
            {task.parent_id && (
              <div className="flex items-center gap-2 shrink-0">
                {onSelectTask && (
                  <button
                    type="button"
                    onClick={() => onSelectTask({ id: task.parent_id! })}
                    className="text-[11px] text-accent-blue hover:underline font-bold flex items-center gap-1 flex-shrink-0 px-2.5 py-1 rounded bg-accent-blue/10 border border-accent-blue/20 cursor-pointer"
                  >
                    ← View Main Task
                  </button>
                )}
                {onMoveTaskToParent && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onMoveTaskToParent(task.id, null);
                      onRefreshTask(task.id);
                    }}
                    className="text-[11px] text-accent-orange hover:underline font-bold flex items-center gap-1 flex-shrink-0 px-2.5 py-1 rounded bg-accent-orange/10 border border-accent-orange/20 cursor-pointer"
                    title="Detach from parent and promote to top-level task"
                  >
                    Make Top-Level
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2 border-t border-border-subtle/40">
            <DialogDescription className="flex flex-wrap items-center gap-2 m-0">
              {(canSetPriority(userProfile) || (task as any).ceo_priority) && (
                <PriorityPicker
                  taskId={task.id}
                  value={((task as any).ceo_priority as Priority) ?? null}
                  canEdit={canSetPriority(userProfile)}
                  onChanged={() => onRefreshTask(task.id)}
                />
              )}
              <span className="text-[11px] bg-surface-card px-2.5 py-0.5 rounded border border-border-subtle flex items-center gap-1.5 font-semibold text-text-primary">
                <span className={cn("w-2 h-2 rounded-full inline-block", getStatusDot(task.status))} />
                {getStatusLabel(task.status)}
              </span>
              {task.project_name && (
                <span className="text-[11px] text-accent-blue bg-accent-blue/10 px-2 py-0.5 rounded border border-accent-blue/20 font-medium">
                  {task.project_name}
                </span>
              )}
              <PanelDeadline task={task} onOpenTimeline={() => setActiveTab('history')} onMove={() => onMoveDeadline?.(task)} />
            </DialogDescription>
            <button
              type="button"
              onClick={() => {
                setActiveTab('updates');
                if (task) {
                  try {
                    localStorage.setItem(`nurofin-viewed-updates:${task.id}`, String(comments.length));
                  } catch {}
                  setViewedCount(comments.length);
                }
              }}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer",
                activeTab === 'updates'
                  ? "bg-accent-blue text-white ring-2 ring-accent-blue/30"
                  : "bg-accent-blue/15 hover:bg-accent-blue hover:text-white text-accent-blue border border-accent-blue/40"
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Follow-up & Updates</span>
              {activeTab !== 'updates' && newUncheckedCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-accent-blue text-white font-bold ml-0.5">
                  {newUncheckedCount}
                </span>
              )}
            </button>
          </div>
        </DialogHeader>

        <div className="flex border-b border-border-subtle text-xs font-bold text-text-muted uppercase tracking-wider px-5 select-none overflow-x-auto flex-shrink-0 bg-background-secondary/30">
          {(['details', 'updates', 'history', 'transfers'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "px-3.5 py-2.5 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                activeTab === tab ? "text-accent-blue border-b-2 border-accent-blue" : "hover:text-text-primary"
              )}
            >
              {tab === 'details' && 'Details'}
              {tab === 'updates' && (
                <>
                  Updates & Follow-ups
                  {comments.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-accent-blue/15 text-accent-blue font-bold">
                      {comments.length}
                    </span>
                  )}
                </>
              )}
              {tab === 'history' && 'Timeline'}
              {tab === 'transfers' && 'Transfers'}
            </button>
          ))}
        </div>

        {/* Scrollable Modal Content Container */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-5 space-y-4">

        {activeTab === 'details' && (
          <div className="space-y-4 py-3 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block">Description</span>
                {!isEditingDescription && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditDescValue(task.description || '');
                      setIsEditingDescription(true);
                    }}
                    className="p-1 text-text-muted hover:text-accent-blue rounded transition-colors flex items-center gap-1 text-[10px] font-semibold"
                    title="Edit description directly"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {isEditingDescription ? (
                <div className="space-y-2">
                  <MentionTextarea
                    value={editDescValue}
                    onChange={setEditDescValue}
                    users={allUsers}
                    rows={3}
                    placeholder="Task description... Type @ to tag teammates"
                    className="w-full text-xs"
                    autoFocus
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingDesc}
                      onClick={() => setIsEditingDescription(false)}
                      className="px-2.5 py-1 text-[10px] font-bold rounded border border-border-subtle hover:bg-surface-hover transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingDesc}
                      onClick={async () => {
                        setSavingDesc(true);
                        try {
                          await workcenterService.updateTask(task.id, { description: editDescValue.trim() || '' });
                          task.description = editDescValue.trim() || null;
                          setIsEditingDescription(false);
                          if (onRefreshTask) onRefreshTask(task.id);
                        } catch (err) {
                          console.error('Failed to update description:', err);
                        } finally {
                          setSavingDesc(false);
                        }
                      }}
                      className="px-2.5 py-1 text-[10px] font-bold rounded bg-accent-blue hover:bg-accent-blue-hover text-white transition-colors flex items-center gap-1"
                    >
                      {savingDesc ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-text-primary leading-relaxed bg-background-primary p-3 rounded border border-border-subtle/50 text-[11px] whitespace-pre-wrap">
                  {task.description ? (
                    <MentionContent text={task.description} users={allUsers} />
                  ) : (
                    <span className="text-text-muted italic">No description provided. Click Edit above to add one.</span>
                  )}
                </div>
              )}
            </div>

            {/* Quick Follow-up Shortcut Card in Details */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-accent-blue/5 border border-accent-blue/20">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-accent-blue/10 flex items-center justify-center text-accent-blue flex-shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-text-primary block">
                    Task Updates & Follow-ups
                  </span>
                  <span className="text-[10px] text-text-secondary">
                    {comments.length > 0 
                      ? `${comments.length} update${comments.length > 1 ? 's' : ''} / follow-up${comments.length > 1 ? 's' : ''} recorded. Click to view or post.` 
                      : 'Tagged for a follow-up or have an update to submit? Post it here.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('updates')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent-blue text-white text-[11px] font-bold hover:bg-accent-blue-hover transition-colors shadow-sm"
              >
                <span>Follow-up & Replies</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Assignee</span>
                {task.assigned_to_name ? (
                  <div className="flex items-center gap-2">
                    {task.assigned_to_avatar ? (
                      <img src={task.assigned_to_avatar} className="w-5 h-5 rounded-full object-cover border border-border-subtle" alt={task.assigned_to_name} />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-accent-blue text-white flex items-center justify-center text-[9px] font-bold">{task.assigned_to_name.charAt(0)}</div>
                    )}
                    <span className="text-[11px] font-semibold">{task.assigned_to_name}</span>
                  </div>
                ) : <span className="text-[11px] text-text-muted font-semibold">Unassigned</span>}
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Deadline</span>
                <PanelDeadline task={task} onOpenTimeline={() => setActiveTab('history')} onMove={() => onMoveDeadline?.(task)} />
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Finished on</span>
                <CompletionDateCell task={task} onSaved={() => onRefreshTask(task.id)} />
                <span className="text-[10px] text-text-secondary normal-case block mt-1">The day the work was actually done. It does not move the deadline.</span>
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Reviewer</span>
                <span className="text-[11px] font-semibold">{task.reviewer_name || 'None'}</span>
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Progress</span>
                <span className="text-[11px] font-semibold">{task.progress}%</span>
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Created</span>
                <span className="text-[11px] font-semibold font-mono">{task.created_at ? `${formatISTDateTime(task.created_at)} (${accurateTimeAgo(task.created_at)})` : "—"}</span>
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Assigned By</span>
                <span className="text-[11px] font-semibold">{(task as any).assigned_by?.full_name || (task as any).assigned_by_name || 'System'}</span>
              </div>
              <div>
                <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Est. Hours</span>
                <span className="text-[11px] font-semibold">{task.estimated_hours ?? '—'} hrs</span>
              </div>
              {(() => {
                const tm = getTaskTimingMetrics(task);
                return (
                  <>
                    <div>
                      <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Start → End Duration</span>
                      <span className="text-[11px] font-semibold">
                        {task.start_date || '—'} → {task.actual_completion_date || task.deadline || '—'}
                        {tm.spanLabel ? ` (${tm.spanLabel})` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Scheduled / Worked Slot</span>
                      <span className="text-[11px] font-mono font-semibold text-accent-blue">
                        {tm.slotLabel || 'Unscheduled'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Overdue Days</span>
                      <span className={cn("text-[11px] font-bold", tm.overdueDays ? (tm.isCompletedLate ? "text-amber-600" : "text-accent-red") : "text-text-muted")}>
                        {tm.overdueDays ? `${tm.overdueDays} day(s)${tm.isCompletedLate ? ' (completed late)' : ''}` : 'On track'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block mb-1">Extended Time</span>
                      <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {tm.extendedLabel || 'None'}
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>

            {((task.subtasks && task.subtasks.length > 0) || !task.parent_id || true) && (
              <div className="space-y-3 pt-3 border-t border-border-subtle/50 text-left">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[10px] text-text-secondary font-bold uppercase tracking-wider block">
                    Subtasks ({task.subtasks?.filter(s => s.status === 'completed').length ?? 0}/{task.subtasks?.length ?? 0})
                  </span>
                  <div className="flex items-center gap-3">
                    {onBulkMoveParent && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachSubtask(!showAttachSubtask);
                          setAttachSelectedIds(new Set());
                          setAttachSubSearch('');
                        }}
                        className="text-[10px] font-bold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3 h-3" /> Attach Existing Tasks
                      </button>
                    )}
                    {onAddSubtask && (
                      <button
                        type="button"
                        onClick={() => onAddSubtask(task)}
                        className="text-[10px] font-bold text-accent-blue hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> {task.parent_id ? 'Add Sub-subtask' : 'Add Subtask'}
                      </button>
                    )}
                  </div>
                </div>

                {showAttachSubtask && onBulkMoveParent && (
                  <div className="p-2.5 rounded-xl border border-purple-500/30 bg-background-primary space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-text-primary">Select existing tasks to make subtasks under &ldquo;{task.title}&rdquo;</span>
                      <button type="button" onClick={() => setShowAttachSubtask(false)} className="text-text-muted hover:text-text-primary cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    <input
                      autoFocus
                      value={attachSubSearch}
                      onChange={e => setAttachSubSearch(e.target.value)}
                      placeholder="Search existing tasks..."
                      className="w-full rounded-lg border border-border-subtle bg-background-secondary px-2.5 py-1.5 text-xs text-text-primary outline-none focus:border-purple-500"
                    />
                    <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                      {(() => {
                        const existingSubIds = new Set((task.subtasks || []).map(s => s.id));
                        const flat: WCTask[] = [];
                        const walk = (arr: any[]) => {
                          for (const it of arr || []) {
                            flat.push(it);
                            if (it.subtasks?.length) walk(it.subtasks);
                          }
                        };
                        walk(allTasks);
                        const q = attachSubSearch.toLowerCase().trim();
                        const candidates = flat.filter(ct =>
                          ct.id !== task.id &&
                          !existingSubIds.has(ct.id) &&
                          ct.parent_id !== task.id &&
                          (!q || ct.title.toLowerCase().includes(q) || (ct.project_name || '').toLowerCase().includes(q))
                        );
                        if (candidates.length === 0) {
                          return <div className="text-center py-2 text-[11px] text-text-muted">No matching tasks available.</div>;
                        }
                        return candidates.map(ct => {
                          const checked = attachSelectedIds.has(ct.id);
                          return (
                            <label key={ct.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-surface-hover cursor-pointer text-[11.5px]">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = new Set(attachSelectedIds);
                                  checked ? next.delete(ct.id) : next.add(ct.id);
                                  setAttachSelectedIds(next);
                                }}
                                className="accent-purple-600 shrink-0"
                              />
                              <span className="font-medium text-text-primary truncate flex-1">{ct.title}</span>
                              {ct.assigned_to_name && <span className="text-[10px] text-text-secondary shrink-0">{ct.assigned_to_name}</span>}
                            </label>
                          );
                        });
                      })()}
                    </div>
                    <div className="flex justify-end gap-2 pt-1 border-t border-border-subtle">
                      <button
                        type="button"
                        disabled={attachingBusy || attachSelectedIds.size === 0}
                        onClick={async () => {
                          setAttachingBusy(true);
                          await onBulkMoveParent([...attachSelectedIds], task.id);
                          setAttachingBusy(false);
                          setShowAttachSubtask(false);
                          setAttachSelectedIds(new Set());
                          onRefreshTask(task.id);
                        }}
                        className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1"
                      >
                        {attachingBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                        Make Subtasks ({attachSelectedIds.size})
                      </button>
                    </div>
                  </div>
                )}
                
                <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                  {task.subtasks && (
                    <DetailSubtaskList 
                      subtasks={task.subtasks}
                      task={task}
                      onSelectTask={onSelectTask}
                      onRefreshTask={onRefreshTask}
                      onAddSubtask={onAddSubtask}
                    />
                  )}
                  {(!task.subtasks || task.subtasks.length === 0) && (
                    <div className="text-center py-4 text-[10px] text-text-muted border border-dashed border-border-subtle rounded-lg">
                      No subtasks created yet. Add one below.
                    </div>
                  )}
                </div>

                <form onSubmit={handleAddSubtask} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center mt-2 bg-background-secondary/40 p-2.5 rounded-lg border border-border-subtle/60">
                  <Input
                    type="text"
                    placeholder="New subtask title..."
                    value={newSubtaskTitle}
                    onChange={e => setNewSubtaskTitle(e.target.value)}
                    className="h-8 text-xs flex-1 min-w-0 bg-background-primary"
                    required
                  />
                  <Input
                    type="text"
                    placeholder="Description (optional)..."
                    value={newSubtaskDescription}
                    onChange={e => setNewSubtaskDescription(e.target.value)}
                    className="h-8 text-xs flex-1 min-w-0 bg-background-primary"
                  />
                  <select
                    value={newSubtaskAssigneeId}
                    onChange={e => setNewSubtaskAssigneeId(e.target.value)}
                    className="h-8 bg-background-primary border border-border-subtle rounded px-2 text-[10px] text-text-primary outline-none sm:w-[130px] flex-shrink-0"
                  >
                    <option value="">Teammate...</option>
                    {allUsers.map(u => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={addingSubtask || !newSubtaskTitle.trim()}
                    className="h-8 px-3.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-[10px] font-bold rounded shadow transition-all disabled:opacity-50 flex items-center justify-center gap-1 flex-shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    {addingSubtask ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                    <span>Add</span>
                  </button>
                </form>
              </div>
            )}

            <div className="flex gap-2 pt-2 border-t border-border-subtle/50 items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-text-secondary uppercase">Change Status:</span>
                <select
                  value={task.status}
                  onChange={e => onStatusChange(task.id, e.target.value)}
                  className="bg-background-secondary border border-border-subtle text-[11px] rounded px-2 py-1.5 text-text-primary outline-none cursor-pointer"
                >
                  {STATUS_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}


        {activeTab === 'updates' && (
          <div className="space-y-4">
            {/* Tagged Follow-up Helper Banner */}
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-text-primary flex items-start gap-2.5 text-xs">
              <Sparkles className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" />
              <div>
                <span className="font-bold text-emerald-500 block">Follow-up & Work Updates</span>
                <span className="text-[11px] text-text-secondary leading-relaxed">
                  Open to all collaborators: Any user can post updates, reply to threads, or mark follow-ups completed. Tag teammates with @ to notify them directly.
                </span>
              </div>
            </div>

            {/* Quick Multi-Follow-up Navigator */}
            {comments.filter(c => c.is_followup_completed || (c.content && c.content.includes('@'))).length > 0 && (
              <div className="p-3 bg-background-secondary/60 rounded-lg border border-border-subtle space-y-2">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-text-secondary">
                  <span className="flex items-center gap-1.5">
                    <MessageSquare className="w-3 h-3 text-accent-blue" />
                    Follow-ups on this task ({comments.filter(c => c.is_followup_completed || (c.content && c.content.includes('@'))).length})
                  </span>
                  <span className="text-[9px] font-normal normal-case text-text-muted">
                    Click to view specific follow-up & status
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {comments
                    .filter(c => c.is_followup_completed || (c.content && c.content.includes('@')))
                    .map((fItem) => (
                      <a
                        key={fItem.id}
                        href={`#comment-${fItem.id}`}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-semibold border transition-all cursor-pointer",
                          fItem.is_followup_completed
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                            : "bg-accent-blue/10 text-accent-blue border-accent-blue/30 hover:bg-accent-blue/20"
                        )}
                        title={`Follow-up by ${fItem.user_name}: ${fItem.content.substring(0, 60)}`}
                      >
                        {fItem.is_followup_completed ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-500 flex-shrink-0" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-accent-blue animate-pulse flex-shrink-0" />
                        )}
                        <span className="truncate max-w-[130px] font-bold">{fItem.user_name}:</span>
                        <span className="truncate max-w-[140px] text-text-secondary">{fItem.content.replace(/@\w+/g, '').trim() || fItem.content}</span>
                        <span className="text-[9px] opacity-75 font-mono">
                          {fItem.created_at ? formatISTTime(fItem.created_at) : ''}
                        </span>
                      </a>
                    ))}
                </div>
              </div>
            )}

            {/* Post New Update / Follow-up Box */}
            <div className="bg-background-primary p-3.5 rounded-lg border border-border-subtle/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-accent-blue" />
                  Post Update or Follow-up
                </span>
              </div>

              <MentionTextarea
                value={newCommentText}
                onChange={setNewCommentText}
                users={allUsers}
                rows={2}
                placeholder="Write an update, progress note, or response... Type @ to tag teammates"
                className="w-full text-xs"
              />

              {commentFeedback && (
                <div className={cn(
                  "p-2 rounded text-[11px] font-medium flex items-center gap-2",
                  commentFeedback.type === 'success' ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30" : "bg-accent-red/10 text-accent-red border border-accent-red/30"
                )}>
                  {commentFeedback.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />}
                  <span>{commentFeedback.message}</span>
                </div>
              )}

              {/* Attachments list & File upload button */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-subtle/80 hover:bg-surface-hover text-text-muted hover:text-text-primary text-[10px] font-medium transition-colors">
                    {uploadingFile ? <Loader2 className="w-3 h-3 animate-spin text-accent-blue" /> : <Paperclip className="w-3 h-3" />}
                    <span>Attach File</span>
                    <input
                      type="file"
                      onChange={handleFileUpload}
                      className="hidden"
                      disabled={uploadingFile}
                    />
                  </label>
                  {attachedFiles.map((f, i) => (
                    <span key={i} className="inline-flex items-center gap-1 bg-background-secondary border border-border-subtle px-2 py-0.5 rounded text-[10px] text-text-secondary">
                      <Paperclip className="w-2.5 h-2.5" />
                      <span className="truncate max-w-[120px]">{f.filename}</span>
                      <button
                        type="button"
                        onClick={() => setAttachedFiles(prev => prev.filter((_, idx) => idx !== i))}
                        className="hover:text-accent-red ml-0.5 font-bold"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={postingComment || !newCommentText.trim()}
                  onClick={handlePostComment}
                  className="px-3.5 py-1.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-[11px] font-bold rounded shadow transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {postingComment ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                  <span>Post Update</span>
                </button>
              </div>
            </div>

            {/* Comments / Updates List */}
            <div className="space-y-3">
              {loadingComments ? (
                <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-accent-blue" /></div>
              ) : comments.length === 0 ? (
                <div className="text-center py-8 text-[11px] text-text-muted border border-dashed border-border-subtle rounded-lg">
                  No updates or follow-ups posted yet. Post one above!
                </div>
              ) : (
                comments.map(c => {
                  const renderCommentNode = (item: TaskComment, isReply = false) => (
                    <div
                      key={item.id}
                      id={`comment-${item.id}`}
                      className={cn(
                        "bg-background-primary p-3.5 rounded-lg border border-border-subtle/50 space-y-2.5 text-left transition-all",
                        isReply && "ml-5 sm:ml-7 border-l-2 border-l-accent-blue/50 bg-background-secondary/30",
                        item.is_followup_completed && "border-emerald-500/30 bg-emerald-500/5 ring-1 ring-emerald-500/20"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {item.user_avatar ? (
                            <img src={item.user_avatar} className="w-6 h-6 rounded-full object-cover border border-border-subtle flex-shrink-0 mt-0.5" alt={item.user_name} />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-accent-blue text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">
                              {item.user_name?.charAt(0) || 'U'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-xs text-text-primary">{item.user_name}</span>
                              {item.user_role && (
                                <span className="text-[10px] text-text-muted capitalize">· {item.user_role}</span>
                              )}
                            </div>
                            {item.is_followup_completed ? (
                              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 mt-1 flex-wrap">
                                <CheckCircle2 className="w-3 h-3 text-emerald-500 flex-shrink-0" />
                                <span>Follow-up Completed</span>
                                {item.completed_by_name && <span className="font-medium text-text-secondary">by {item.completed_by_name}</span>}
                                {item.completed_at && <span className="font-mono text-text-muted">· {formatISTDateTime(item.completed_at)}</span>}
                              </div>
                            ) : (
                              (item.content?.includes('@') || item.parent_id) && (
                                <div className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent-blue/10 text-accent-blue border border-accent-blue/20 mt-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-accent-blue animate-pulse flex-shrink-0" />
                                  <span>{isCurrentUserTaggedInComment(item) ? "Pending Follow-up (Tagged to you)" : "Pending Follow-up"}</span>
                                </div>
                              )
                            )}
                          </div>
                        </div>

                        {/* Proper Indian Standard Time (IST) Timestamp */}
                        <div className="flex flex-col items-end text-right flex-shrink-0">
                          <span className="text-[10px] font-mono font-semibold text-text-primary flex items-center gap-1" title={item.created_at ? formatISTDateTime(item.created_at) : ''}>
                            <Clock className="w-3 h-3 text-text-muted" />
                            {item.created_at ? formatISTDateTime(item.created_at) : ''}
                          </span>
                          {item.created_at && (
                            <span className="text-[9px] text-text-muted font-mono">
                              ({accurateTimeAgo(item.created_at)})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-xs text-text-primary leading-relaxed pl-8">
                        <MentionContent text={item.content} users={allUsers} />
                      </div>

                      {item.attachments && item.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 pl-8 pt-1">
                          {item.attachments.map((att: any, idx: number) => (
                            <a
                              key={idx}
                              href={att.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-background-secondary hover:bg-surface-hover border border-border-subtle text-[11px] text-accent-blue font-medium transition-colors"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span className="truncate max-w-[180px]">{att.name || att.filename || 'Attachment'}</span>
                            </a>
                          ))}
                        </div>
                      )}

                      {/* Action Row: ONLY show Mark as Completed if CURRENT USER is tagged in THIS update */}
                      <div className="pl-8 pt-1.5 flex items-center justify-between gap-2 flex-wrap border-t border-border-subtle/30 mt-2">
                        <div className="flex items-center gap-2">
                          {isCurrentUserTaggedInComment(item) && (
                            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold select-none text-text-secondary hover:text-text-primary mr-2">
                              <input
                                type="checkbox"
                                checked={!!item.is_followup_completed}
                                onChange={() => handleToggleCommentCompletion(item.id, !!item.is_followup_completed)}
                                className="rounded border-border-subtle text-accent-green focus:ring-0 w-3.5 h-3.5 accent-emerald-500 cursor-pointer"
                              />
                              <span className={cn(item.is_followup_completed ? "text-emerald-500 font-bold" : "text-text-secondary")}>
                                {item.is_followup_completed ? "Completed (Click to Reopen)" : "Mark as Completed"}
                              </span>
                            </label>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setReplyingToId(replyingToId === item.id ? null : item.id);
                              setReplyIsCompleted(false);
                            }}
                            className="text-[10px] text-text-muted hover:text-accent-blue font-semibold flex items-center gap-1 transition-colors px-2 py-0.5 rounded hover:bg-surface-hover cursor-pointer"
                          >
                            <Reply className="w-3 h-3" />
                            <span>Reply</span>
                          </button>
                        </div>
                      </div>

                      {replyingToId === item.id && (
                        <div className="ml-8 mt-2 p-3 bg-background-secondary/70 rounded-lg border border-border-subtle/50 space-y-2.5">
                          <div className="flex items-center justify-between text-[10px] text-text-secondary font-semibold">
                            <span className="flex items-center gap-1">
                              <Reply className="w-3 h-3 text-accent-blue" />
                              Replying to <b className="text-text-primary">{item.user_name}</b>
                            </span>
                            {isCurrentUserTaggedInComment(item) && (
                              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-bold select-none text-text-secondary hover:text-text-primary">
                                <input
                                  type="checkbox"
                                  checked={replyIsCompleted}
                                  onChange={e => setReplyIsCompleted(e.target.checked)}
                                  className="rounded border-border-subtle text-accent-green focus:ring-0 w-3 h-3 accent-emerald-500 cursor-pointer"
                                />
                                <span className={cn(replyIsCompleted && "text-emerald-500 font-bold")}>
                                  Mark Follow-up Completed
                                </span>
                              </label>
                            )}
                          </div>

                          <MentionTextarea
                            value={replyText}
                            onChange={setReplyText}
                            users={allUsers}
                            rows={2}
                            placeholder={`Reply to ${item.user_name}... Type @ to tag teammates`}
                            className="w-full text-xs"
                            autoFocus
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => { setReplyingToId(null); setReplyText(''); setReplyIsCompleted(false); }}
                              className="px-2.5 py-1 text-[10px] font-bold rounded border border-border-subtle hover:bg-surface-hover cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={postingReply || !replyText.trim()}
                              onClick={() => handlePostReply(item.id)}
                              className="px-3 py-1 bg-accent-blue hover:bg-accent-blue-hover text-white text-[10px] font-bold rounded disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                            >
                              {postingReply ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                              Send Reply
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Nested replies */}
                      {item.replies && item.replies.length > 0 && (
                        <div className="space-y-2 pt-2">
                          {item.replies.map(r => renderCommentNode(r, true))}
                        </div>
                      )}
                    </div>
                  );
                  return renderCommentNode(c, false);
                })
              )}
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-5 normal-case">
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">Deadline and updates</h4>
                {task.deadline && onMoveDeadline && (
                  <button
                    type="button"
                    onClick={() => onMoveDeadline(task)}
                    className="inline-flex items-center gap-1 rounded-lg bg-accent-orange/10 text-accent-orange px-2.5 py-1 text-[11.5px] font-semibold hover:bg-accent-orange/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-orange"
                  >
                    <Calendar className="w-3 h-3" />Move deadline
                  </button>
                )}
              </div>
              <TimelineList entity="task" id={task.id} refreshKey={timelineKey} maxHeight={360} />
              <div className="pt-3 border-t border-border-subtle">
                <UpdateComposer entity="task" id={task.id} onPosted={() => setTimelineKey(k => k + 1)} />
              </div>
            </section>
            <details className="group rounded-lg border border-border-subtle/60">
              <summary className="cursor-pointer select-none px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-text-secondary hover:text-text-primary">Full activity log</summary>
              <div className="space-y-2 p-2">
            {loading ? (
              <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-accent-blue" /></div>
            ) : history.length === 0 ? (
              <div className="text-center py-6 text-[11px] text-text-muted">No activity history</div>
            ) : history.map(h => (
              <div key={h.id} className="flex gap-3 bg-background-primary p-2.5 rounded border border-border-subtle/30 text-left">
                {h.user_avatar ? (
                  <img src={h.user_avatar} className="w-6 h-6 rounded-full object-cover border border-border-subtle flex-shrink-0" alt={h.user_name || ''} />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-accent-blue text-white flex items-center justify-center text-[9px] font-bold flex-shrink-0">{h.user_name?.charAt(0) || '?'}</div>
                )}
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[10px] text-text-primary">{h.user_name}</span>
                    <span className="text-[9px] text-text-muted font-mono">{h.created_at ? `${formatISTDateTime(h.created_at)} (${accurateTimeAgo(h.created_at)})` : ""}</span>
                  </div>
                  <p className="text-[10px] text-text-secondary leading-relaxed font-medium">{h.description || h.action}</p>
                  {h.old_value && h.new_value && (
                    <p className="text-[9px] text-text-muted">{h.old_value} → {h.new_value}</p>
                  )}
                </div>
              </div>
            ))}
              </div>
            </details>
          </div>
        )}

        {activeTab === 'transfers' && (
          <div className="space-y-2">
            {loading ? (
              <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-accent-blue" /></div>
            ) : transfers.length === 0 ? (
              <div className="text-center py-6 text-[11px] text-text-muted">No task transfers recorded</div>
            ) : transfers.map(t => (
              <div key={t.id} className="bg-background-primary p-3 rounded border border-border-subtle/30 space-y-2 text-left">
                <div className="flex items-center gap-2 text-[10px]">
                  {t.from_user_avatar ? (
                    <img src={t.from_user_avatar} className="w-5 h-5 rounded-full object-cover border border-border-subtle" alt={t.from_user_name || ''} />
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-accent-blue text-white flex items-center justify-center text-[8px] font-bold">{t.from_user_name?.charAt(0) || '?'}</div>
                  )}
                  <span className="font-bold text-text-primary">{t.from_user_name}</span>
                  <ArrowRightLeft className="w-3 h-3 text-accent-blue" />
                  {t.to_user_avatar ? (
                    <img src={t.to_user_avatar} className="w-5 h-5 rounded-full object-cover border border-border-subtle" alt={t.to_user_name || ''} />
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-accent-green text-white flex items-center justify-center text-[8px] font-bold">{t.to_user_name?.charAt(0) || '?'}</div>
                  )}
                  <span className="font-bold text-text-primary">{t.to_user_name}</span>
                  <span className="ml-auto text-[9px] text-text-muted font-bold font-mono">{t.created_at ? formatISTDateTime(t.created_at) : ""}</span>
                </div>
                {t.reason && <p className="text-[10px] text-text-secondary font-medium">Reason: {t.reason}</p>}
                {t.remaining_work && <p className="text-[10px] text-text-secondary font-medium">Remaining: {t.remaining_work}</p>}
                {t.transfer_notes && <p className="text-[10px] text-text-muted italic">Notes: {t.transfer_notes}</p>}
              </div>
            ))}
          </div>
        )}
        </div>

        {/* Sticky footer with actions & quick status */}
        <DialogFooter className="p-3.5 px-5 border-t border-border-subtle bg-background-secondary/80 flex-shrink-0 flex flex-wrap items-center justify-between gap-2 m-0 sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold text-text-secondary uppercase">Quick Status:</span>
            <select
              value={task.status}
              onChange={e => onStatusChange(task.id, e.target.value)}
              className="bg-background-primary border border-border-subtle text-[11px] rounded px-2.5 py-1 text-text-primary outline-none cursor-pointer font-medium"
            >
              {STATUS_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 flex-wrap ml-auto">
            <button
              type="button"
              onClick={() => {
                window.location.href = `/team-chat?createTaskChat=${task.id}`;
              }}
              className="px-3 py-1.5 bg-accent-purple/10 border border-accent-purple/20 text-accent-purple text-[10px] font-bold rounded hover:bg-accent-purple/20 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Discuss Task</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(task.id)}
              className="px-3 py-1.5 bg-accent-red/10 border border-accent-red/20 text-accent-red text-[10px] font-bold rounded hover:bg-accent-red/20 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Trash className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={() => { onTransfer(task); onClose(); }}
              className="px-3 py-1.5 bg-accent-orange/10 border border-accent-orange/20 text-accent-orange text-[10px] font-bold rounded hover:bg-accent-orange/20 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Transfer</span>
            </button>
            <button
              type="button"
              onClick={() => { onEdit(task); onClose(); }}
              className="px-3 py-1.5 bg-background-primary border border-border-subtle text-text-secondary hover:text-text-primary text-[10px] font-bold rounded transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Create / Edit Task Dialog ───────────────────────────────────────────── */

function CreateEditTaskDialog({
  open,
  onClose,
  task,
  parentTask,
  onSave,
  projects,
  allUsers,
  quarters,
  selectedQuarterId,
  defaultStatus,
  objectives = [],
  objectivesQuarter = '',
  allTasks = [],
}: {
  objectives?: import('@/services/departmentTargets').LinkableObjective[];
  objectivesQuarter?: string;
  open: boolean;
  onClose: () => void;
  task: WCTask | null;
  parentTask?: WCTask | null;
  onSave: (payload: any) => Promise<void>;
  projects: Project[];
  allUsers: UserType[];
  quarters: WCQuarter[];
  selectedQuarterId: number | null;
  defaultStatus?: string;
  allTasks?: WCTask[];
}) {
  const { userProfile } = useStore();
  const isCeo = canSetPriority(userProfile);
  const isEdit = !!task;
  interface FormSubtask {
    title: string;
    assigned_to_id: string;
    priority: string;
    ceo_priority?: Priority | '';
    estimated_hours: string;
    start_date: string;
    deadline: string;
    status: string;
    description: string;
  }
  const [subtasks, setSubtasks] = useState<FormSubtask[]>([]);

  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium',
    ceo_priority: '' as Priority | '',
    status: 'todo',
    assigned_to_id: '',
    reviewer_id: '',
    project_id: '',
    quarter_id: '',
    deadline: '',
    start_date: '',
    estimated_hours: '',
    parent_id: '',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // optional link to a quarter objective (stored by the department-targets API, not on the task)
  const [objectiveId, setObjectiveId] = useState('');
  const [objectivePrev, setObjectivePrev] = useState('');
  useEffect(() => {
    if (!open) return;
    setObjectiveId(''); setObjectivePrev('');
    if (task) currentObjectiveOf(task.id).then(v => { setObjectiveId(v); setObjectivePrev(v); });
  }, [open, task]);
  // optional link to a product feature (stored by the product-features API, not on the task)
  const features = useLinkableFeatures(open);
  const [featureId, setFeatureId] = useState('');
  const [featurePrev, setFeaturePrev] = useState('');
  useEffect(() => {
    if (!open) return;
    setFeatureId(''); setFeaturePrev('');
    if (task) currentFeatureOf(task.id).then(v => { setFeatureId(v); setFeaturePrev(v); });
  }, [open, task]);

  useEffect(() => {
    if (open) {
      setSaveError('');
      if (task) {
        setSubtasks([]);
        setForm({
          title: task.title,
          description: task.description || '',
          priority: task.priority,
          ceo_priority: ((task as any).ceo_priority as Priority) || '',
          status: task.status,
          assigned_to_id: task.assigned_to_id ? String(task.assigned_to_id) : '',
          reviewer_id: task.reviewer_id ? String(task.reviewer_id) : '',
          project_id: task.project_id ? String(task.project_id) : '',
          quarter_id: task.quarter_id ? String(task.quarter_id) : String(selectedQuarterId || ''),
          deadline: task.deadline || '',
          start_date: task.start_date || '',
          estimated_hours: task.estimated_hours ? String(task.estimated_hours) : '',
          parent_id: task.parent_id ? String(task.parent_id) : '',
        });
      } else if (parentTask) {
        setSubtasks([]);
        setForm({
          title: '',
          description: '',
          priority: 'medium',
          ceo_priority: '',
          status: defaultStatus || 'todo',
          assigned_to_id: '',
          reviewer_id: '',
          project_id: parentTask.project_id ? String(parentTask.project_id) : '',
          quarter_id: parentTask.quarter_id ? String(parentTask.quarter_id) : String(selectedQuarterId || ''),
          deadline: '',
          start_date: '',
          estimated_hours: '',
          parent_id: String(parentTask.id),
        });
      } else {
        setSubtasks([]);
        setForm({
          title: '',
          description: '',
          priority: 'medium',
          ceo_priority: '',
          status: defaultStatus || 'todo',
          assigned_to_id: '',
          reviewer_id: '',
          project_id: '',
          quarter_id: String(selectedQuarterId || ''),
          deadline: '',
          start_date: '',
          estimated_hours: '',
          parent_id: '',
        });
      }
    }
  }, [open, task, parentTask, selectedQuarterId, defaultStatus]);

  const addSubtask = () => {
    setSubtasks(prev => [
      ...prev,
      {
        title: '',
        assigned_to_id: '',
        priority: 'medium',
        estimated_hours: '',
        start_date: form.start_date || todayStr(),
        deadline: form.deadline || todayStr(),
        status: 'todo',
        description: '',
      }
    ]);
  };

  const removeSubtask = (idx: number) => {
    setSubtasks(prev => prev.filter((_, i) => i !== idx));
  };

  const updateSubtaskField = (idx: number, field: keyof FormSubtask, val: string) => {
    setSubtasks(prev => prev.map((st, i) => i === idx ? { ...st, [field]: val } : st));
  };

  const applySuggestedTemplate = () => {
    const titleLower = form.title.toLowerCase();
    let names = ["Requirements Analysis", "System Design", "Core Development", "Code Review & Refactoring", "QA Testing & Validation"];
    
    if (titleLower.includes("dashboard") || titleLower.includes("analytics")) {
      names = ["Frontend UI", "Backend Logic", "API Integration", "Testing", "Documentation"];
    } else if (titleLower.includes("auth") || titleLower.includes("login") || titleLower.includes("security")) {
      names = ["Database Schema Setup", "JWT / Password Hashing", "Role Permissions Integration", "API Endpoint Security", "E2E Tests"];
    } else if (titleLower.includes("database") || titleLower.includes("schema") || titleLower.includes("migration")) {
      names = ["Schema Design", "Index Optimization", "Backup Automation", "Data Seeding Script", "Migration Verification"];
    } else if (titleLower.includes("report") || titleLower.includes("export")) {
      names = ["Data Extraction Queries", "Excel / PDF Exporter", "Client UI Download Card", "Unit Testing", "Performance Audit"];
    }

    const newSubtasks = names.map(name => ({
      title: name,
      assigned_to_id: form.assigned_to_id || '',
      priority: 'medium',
      estimated_hours: '4',
      start_date: form.start_date || todayStr(),
      deadline: form.deadline || todayStr(),
      status: 'todo',
      description: '',
    }));
    
    setSubtasks(newSubtasks);
  };

  const initialCeoPriority: Priority | '' = ((task as any)?.ceo_priority as Priority) || '';
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const { ceo_priority: formCeoPriority, ...formRest } = form;
    const sendCeoPriority = isCeo && (!isEdit || formCeoPriority !== initialCeoPriority);
    setSaving(true);
    setSaveError('');
    try {
      await onSave({
        ...formRest,
        ...(sendCeoPriority ? { ceo_priority: formCeoPriority || null } : {}),
        assigned_to_id: form.assigned_to_id ? Number(form.assigned_to_id) : 0,
        reviewer_id: form.reviewer_id ? Number(form.reviewer_id) : 0,
        project_id: form.project_id ? Number(form.project_id) : 0,
        quarter_id: form.quarter_id ? Number(form.quarter_id) : 0,
        estimated_hours: form.estimated_hours ? Number(form.estimated_hours) : 0,
        parent_id: form.parent_id ? Number(form.parent_id) : 0,
        description: form.description || '',
        start_date: form.start_date || '',
        deadline: form.deadline || '',
        cos_objective_id: objectiveId,
        cos_objective_prev: objectivePrev,
        cos_feature_id: featureId,
        cos_feature_prev: featurePrev,
        subtasks: subtasks.map(({ ceo_priority: stCeoPrio, ...st }) => ({
          ...st,
          ...(isCeo && stCeoPrio ? { ceo_priority: stCeoPrio } : {}),
          assigned_to_id: st.assigned_to_id ? Number(st.assigned_to_id) : 0,
          estimated_hours: st.estimated_hours ? Number(st.estimated_hours) : 0,
        }))
      });
      onClose();
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to save task changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className={cn("max-h-[85vh] overflow-y-auto font-sans text-left transition-all duration-300", subtasks.length > 0 ? "max-w-2xl" : "max-w-md")}>
        <DialogHeader>
          <DialogTitle className="text-sm font-bold">{isEdit ? 'Edit Task' : (form.parent_id ? (parentTask?.parent_id ? `Add Sub-subtask under "${parentTask.title}"` : (parentTask ? `Add Subtask under "${parentTask.title}"` : 'Create New Subtask')) : 'Create New Task')}</DialogTitle>
          <DialogDescription>{isEdit ? 'Update task details below.' : (form.parent_id ? 'Fill in the details to create a new subtask.' : 'Fill in the details to create a new task.')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3 pt-2 text-xs">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-text-secondary uppercase">Title *</label>
            <Input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Task title..." className="text-xs" required />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-text-secondary uppercase">Description</label>
            <MentionTextarea
              value={form.description}
              onChange={val => setForm(f => ({ ...f, description: val }))}
              users={allUsers}
              rows={3}
              placeholder="Task details... Type @ to tag teammates"
              className="w-full text-xs"
            />
          </div>
          {(isCeo || isEdit) && (
            <div className={isCeo && isEdit ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
              {isCeo && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-text-secondary uppercase">Priority (CEO Only)</label>
                  <select value={form.ceo_priority} onChange={e => setForm(f => ({ ...f, ceo_priority: e.target.value as any }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none">
                    <option value="">None (Normal)</option>
                    {PRIORITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              )}
              {isEdit && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-text-secondary uppercase">Status</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none">
                    {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Assignee</label>
              <select value={form.assigned_to_id} onChange={e => setForm(f => ({ ...f, assigned_to_id: e.target.value }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none">
                <option value="">Unassigned</option>
                {allUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Reviewer</label>
              <select value={form.reviewer_id} onChange={e => setForm(f => ({ ...f, reviewer_id: e.target.value }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none">
                <option value="">None</option>
                {allUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Project</label>
              <select value={form.project_id} onChange={e => setForm(f => ({ ...f, project_id: e.target.value }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none">
                <option value="">None</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Quarter</label>
              <select value={form.quarter_id} onChange={e => setForm(f => ({ ...f, quarter_id: e.target.value }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none">
                <option value="">None</option>
                {quarters.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}
              </select>
            </div>
          </div>
          <ObjectiveSelect objectives={objectives} quarterShort={objectivesQuarter} value={objectiveId}
            onChange={v => {
              setObjectiveId(v);
              const tq = objectives.find(o => String(o.id) === v)?.task_quarter_id;
              if (tq) setForm(f => ({ ...f, quarter_id: String(tq) }));
            }}
            className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none normal-case" />
          {objectiveId && (() => {
            const chosenObj = objectives.find(o => String(o.id) === objectiveId);
            const nextCode = chosenObj?.next_full_code || chosenObj?.next_task_code;
            if (!chosenObj || !nextCode) return null;
            return (
              <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 normal-case">
                <span className="font-mono px-1.5 py-0.5 rounded bg-indigo-500/10">{nextCode}</span>
                <span>Will be numbered {nextCode} under {chosenObj.department.short_code ? `##${chosenObj.department.short_code}` : chosenObj.department.name}</span>
              </div>
            );
          })()}
          {allTasks.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Parent Task (Optional — Make Subtask Of)</label>
              <select
                value={form.parent_id}
                onChange={e => setForm(f => ({ ...f, parent_id: e.target.value }))}
                className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none normal-case"
              >
                <option value="">None (Top-level Task)</option>
                {(() => {
                  const excluded = new Set<number>();
                  const collectDesc = (t: WCTask) => {
                    excluded.add(t.id);
                    (t.subtasks || []).forEach((s: any) => collectDesc(s));
                  };
                  if (task) collectDesc(task);
                  const opts: { id: number; label: string }[] = [];
                  const walk = (arr: any[], depth = 0) => {
                    for (const item of arr) {
                      if (!excluded.has(item.id)) {
                        opts.push({ id: item.id, label: `${'↳ '.repeat(depth)}${item.title}` });
                        if (item.subtasks?.length) walk(item.subtasks, depth + 1);
                      }
                    }
                  };
                  walk(allTasks);
                  return opts.map(o => <option key={o.id} value={o.id}>{o.label}</option>);
                })()}
              </select>
            </div>
          )}
          <FeatureSelect features={features} value={featureId} onChange={setFeatureId}
            className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none normal-case" />
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Start Date</label>
              <Input type="date" value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} className="text-[11px]" />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Deadline</label>
              <Input
                type="date"
                value={form.deadline}
                title={isEdit && Boolean(task?.deadline) ? 'Changing an existing deadline asks you why, and goes on the timeline' : 'Set the deadline'}
                onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))}
                className="text-[11px]"
              />
              {isEdit && Boolean(task?.deadline) && form.deadline && form.deadline !== task!.deadline!.slice(0, 10) && (
                <p className="text-[10px] normal-case text-accent-orange font-medium">After you save, you will be asked why the date moved.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Est. Hours</label>
              <Input type="number" value={form.estimated_hours} onChange={e => setForm(f => ({ ...f, estimated_hours: e.target.value }))} placeholder="0" className="text-[11px]" min="0" step="0.5" />
            </div>
          </div>

          {!isEdit && !form.parent_id && (
            <div className="space-y-3 pt-3 border-t border-border-subtle/50 mt-4 text-left">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold text-text-secondary uppercase tracking-wider">Subtasks ({subtasks.length})</h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={applySuggestedTemplate}
                    disabled={!form.title.trim()}
                    className="text-[9px] font-bold text-accent-purple hover:underline disabled:opacity-40"
                  >
                    + Auto Suggest Template
                  </button>
                  <button
                    type="button"
                    onClick={addSubtask}
                    className="text-[9px] font-bold text-accent-blue hover:underline flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Add Subtask
                  </button>
                </div>
              </div>

              <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
                {subtasks.map((st, idx) => (
                  <div key={idx} className="bg-background-primary border border-border-subtle p-3 rounded-lg space-y-2 relative">
                    <button
                      type="button"
                      onClick={() => removeSubtask(idx)}
                      className="absolute top-2 right-2 text-text-muted hover:text-accent-red"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                    <div className="grid grid-cols-2 gap-2 pr-6">
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-text-secondary uppercase">Subtask Name *</label>
                        <Input
                          type="text"
                          value={st.title}
                          onChange={e => updateSubtaskField(idx, 'title', e.target.value)}
                          placeholder="Subtask title..."
                          className="h-7 text-[10px]"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-text-secondary uppercase">Assignee</label>
                        <select
                          value={st.assigned_to_id}
                          onChange={e => updateSubtaskField(idx, 'assigned_to_id', e.target.value)}
                          className="w-full h-7 bg-background-secondary border border-border-subtle rounded px-2 text-[10px] text-text-primary outline-none"
                        >
                          <option value="">Unassigned</option>
                          {allUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className={isCeo ? 'grid grid-cols-4 gap-2' : 'grid grid-cols-3 gap-2'}>
                      {isCeo && (
                        <div className="space-y-1">
                          <label className="text-[9px] font-bold text-text-secondary uppercase">CEO Priority</label>
                          <select
                            value={st.ceo_priority || ''}
                            onChange={e => updateSubtaskField(idx, 'ceo_priority', e.target.value)}
                            className="w-full h-7 bg-background-secondary border border-border-subtle rounded px-1.5 text-[10px] text-text-primary outline-none"
                          >
                            <option value="">None</option>
                            {PRIORITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        </div>
                      )}
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-text-secondary uppercase">Est. Hours</label>
                        <Input
                          type="number"
                          value={st.estimated_hours}
                          onChange={e => updateSubtaskField(idx, 'estimated_hours', e.target.value)}
                          placeholder="0"
                          className="h-7 text-[10px]"
                          min="0"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-text-secondary uppercase">Start Date</label>
                        <Input
                          type="date"
                          value={st.start_date}
                          onChange={e => updateSubtaskField(idx, 'start_date', e.target.value)}
                          className="h-7 text-[9px] px-1"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold text-text-secondary uppercase">Deadline</label>
                        <Input
                          type="date"
                          value={st.deadline}
                          onChange={e => updateSubtaskField(idx, 'deadline', e.target.value)}
                          className="h-7 text-[9px] px-1"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                {subtasks.length === 0 && (
                  <div className="text-center py-4 text-[10px] text-text-muted border border-dashed border-border-subtle rounded-lg">
                    No subtasks added yet. Click &quot;+ Add Subtask&quot; or &quot;Auto Suggest Template&quot;.
                  </div>
                )}
              </div>
            </div>
          )}

          {saveError && (
            <div className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-3 py-2 text-[11px] font-medium text-accent-red">
              {saveError}
            </div>
          )}

          <DialogFooter className="pt-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 border border-border-subtle text-text-secondary hover:text-text-primary text-[10px] font-bold rounded transition-all">Cancel</button>
            <button type="submit" disabled={saving || !form.title.trim()} className="px-3 py-1.5 bg-accent-blue hover:bg-accent-blue-hover text-white text-[10px] font-bold rounded shadow transition-all flex items-center gap-1 disabled:opacity-50">
              {saving && <Loader2 className="w-3 h-3 animate-spin" />}
              {isEdit ? 'Save Changes' : 'Create Task'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Transfer Task Dialog ────────────────────────────────────────────────── */

function TransferDialog({
  task,
  open,
  onClose,
  onSave,
  allUsers,
}: {
  task: WCTask | null;
  open: boolean;
  onClose: () => void;
  onSave: (taskId: number, payload: any) => Promise<void>;
  allUsers: UserType[];
}) {
  const [form, setForm] = useState({
    to_user_id: '',
    reason: '',
    current_progress: '',
    remaining_work: '',
    new_deadline: '',
    transfer_notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        to_user_id: '',
        reason: '',
        current_progress: task?.progress ? String(task.progress) : '',
        remaining_work: '',
        new_deadline: task?.deadline || '',
        transfer_notes: '',
      });
    }
  }, [open, task]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !form.to_user_id || !form.reason.trim()) return;
    onSave(task.id, {
      to_user_id: Number(form.to_user_id),
      reason: form.reason,
      current_progress: form.current_progress ? Number(form.current_progress) : undefined,
      remaining_work: form.remaining_work || undefined,
      new_deadline: form.new_deadline || undefined,
      transfer_notes: form.transfer_notes || undefined,
    }).catch(console.error);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md font-sans text-left">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold">Transfer Task</DialogTitle>
          <DialogDescription>{task ? `Transfer "${task.title}" to another team member.` : ''}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3 pt-2 text-xs">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-text-secondary uppercase">Transfer To *</label>
            <select value={form.to_user_id} onChange={e => setForm(f => ({ ...f, to_user_id: e.target.value }))} className="w-full h-9 bg-background-secondary border border-border-subtle rounded-md px-2 text-[11px] text-text-primary outline-none" required>
              <option value="">Select user...</option>
              {allUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-text-secondary uppercase">Reason *</label>
            <Textarea value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} rows={2} placeholder="Why is this being transferred?" className="text-[11px]" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">Current Progress %</label>
              <Input type="number" value={form.current_progress} onChange={e => setForm(f => ({ ...f, current_progress: e.target.value }))} placeholder="0" className="text-[11px]" min="0" max="100" />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-text-secondary uppercase">New Deadline</label>
              <Input type="date" value={form.new_deadline} onChange={e => setForm(f => ({ ...f, new_deadline: e.target.value }))} className="text-[11px]" />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-text-secondary uppercase">Remaining Work</label>
            <Textarea value={form.remaining_work} onChange={e => setForm(f => ({ ...f, remaining_work: e.target.value }))} rows={2} placeholder="What's left to do?" className="text-[11px]" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-text-secondary uppercase">Transfer Notes</label>
            <Textarea value={form.transfer_notes} onChange={e => setForm(f => ({ ...f, transfer_notes: e.target.value }))} rows={2} placeholder="Additional context..." className="text-[11px]" />
          </div>

          <DialogFooter className="pt-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 border border-border-subtle text-text-secondary hover:text-text-primary text-[10px] font-bold rounded transition-all">Cancel</button>
            <button type="submit" disabled={saving || !form.to_user_id || !form.reason.trim()} className="px-3 py-1.5 bg-accent-orange hover:bg-accent-orange-hover text-white text-[10px] font-bold rounded shadow transition-all flex items-center gap-1 disabled:opacity-50">
              {saving && <Loader2 className="w-3 h-3 animate-spin" />}
              Transfer Task
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Performance View ────────────────────────────────────────────────────── */

function PerformanceView({
  perf,
  loading,
  allUsers,
}: {
  perf: WCPerformance | null;
  loading: boolean;
  allUsers: UserType[];
}) {
  if (loading) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-accent-blue" /></div>;
  if (!perf) return <div className="text-center py-12 text-[11px] text-text-muted">No performance data available</div>;

  const { user: perfUser, stats, tasks } = perf;
  const user = (allUsers.find(u => Number(u.id) === Number(perfUser.id)) || perfUser) as any;

  return (
    <div className="space-y-4 font-sans text-xs">
      
      {/* Profile Header and Contact Card */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-background-secondary border border-border-subtle rounded-xl p-4">
        <div className="flex items-center gap-4">
          {user.avatar ? (
            <img src={user.avatar} className="w-14 h-14 rounded-full object-cover border border-border-subtle flex-shrink-0" alt={user.name} />
          ) : (
            <div className="w-14 h-14 rounded-full bg-accent-blue text-white flex items-center justify-center text-xl font-bold flex-shrink-0">{user.name.charAt(0)}</div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-text-primary truncate">{user.name}</h3>
            <p className="text-[11px] text-text-secondary font-semibold mt-0.5">{user.role || 'Team Member'} {user.department ? `· ${user.department}` : ''}</p>
            {user.username && <p className="text-[9px] text-text-muted mt-0.5">@{user.username}</p>}
          </div>
        </div>

        {/* Contact and Social details */}
        <div className="flex flex-col gap-1.5 text-[10px] text-text-secondary font-medium md:text-right border-t md:border-t-0 border-border-subtle/50 pt-2 md:pt-0 flex-shrink-0">
          {user.email && (
            <div className="flex items-center md:justify-end gap-1.5">
              <Mail className="w-3.5 h-3.5 text-text-muted" />
              <a href={`mailto:${user.email}`} className="hover:underline hover:text-text-primary transition-colors">{user.email}</a>
            </div>
          )}
          {user.phone && (
            <div className="flex items-center md:justify-end gap-1.5">
              <Phone className="w-3.5 h-3.5 text-text-muted" />
              <a href={`tel:${user.phone}`} className="hover:underline hover:text-text-primary transition-colors">{user.phone}</a>
            </div>
          )}
          <div className="flex items-center md:justify-end gap-2 mt-1">
            {user.github && (
              <a href={user.github} target="_blank" rel="noopener noreferrer" className="p-1 rounded bg-background-primary border border-border-subtle hover:text-text-primary hover:border-text-muted transition-all" title="GitHub Profile">
                <Github className="w-3.5 h-3.5" />
              </a>
            )}
            {user.linkedin && (
              <a href={user.linkedin} target="_blank" rel="noopener noreferrer" className="p-1 rounded bg-background-primary border border-border-subtle hover:text-text-primary hover:border-text-muted transition-all" title="LinkedIn Profile">
                <Linkedin className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* User Skills list */}
      {user.skills && user.skills.length > 0 && (
        <div className="bg-background-secondary border border-border-subtle rounded-xl p-4 text-left">
          <h4 className="text-[10px] font-bold text-text-secondary uppercase tracking-wider mb-2">Core Skills & Expertise</h4>
          <div className="flex flex-wrap gap-1.5">
            {user.skills.map((skill: string, index: number) => (
              <span key={index} className="px-2.5 py-1 bg-background-primary border border-border-subtle rounded-md text-[10px] font-bold text-text-secondary select-none">
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Stats metrics */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
        {[
          { label: 'Total', value: stats.totalTasks, accent: 'text-accent-blue' },
          { label: 'Completed', value: stats.completedTasks, accent: 'text-accent-green' },
          { label: 'Overdue', value: stats.overdueTasks, accent: 'text-accent-red' },
          { label: 'Completion', value: `${stats.completionPct}%`, accent: 'text-accent-green' },
          { label: 'Transferred Out', value: stats.transfersOut, accent: 'text-accent-orange' },
          { label: 'Transferred In', value: stats.transfersIn, accent: 'text-accent-blue' },
        ].map((s, i) => (
          <div key={i} className="bg-background-secondary border border-border-subtle rounded-lg p-3 text-center">
            <div className={cn("text-lg font-extrabold", s.accent)}>{s.value}</div>
            <div className="text-[9px] font-semibold text-text-muted uppercase">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Tasks table */}
      <div className="bg-background-secondary border border-border-subtle rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border-subtle text-[10px] font-bold text-text-muted uppercase tracking-wider">Recent Tasks</div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-[10px] uppercase font-bold text-text-muted">Task</TableHead>
              <TableHead className="text-[10px] uppercase font-bold text-text-muted">Status</TableHead>
              <TableHead className="text-[10px] uppercase font-bold text-text-muted">Priority</TableHead>
              <TableHead className="text-[10px] uppercase font-bold text-text-muted">Deadline</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.slice(0, 20).map(t => (
              <TableRow key={t.id}>
                <TableCell className="text-[11px] font-bold">{t.title}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <div className={cn("w-1.5 h-1.5 rounded-full", getStatusDot(t.status))} />
                    <span className="text-[11px] font-semibold">{getStatusLabel(t.status)}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <PriorityBadge p={(t as any).ceo_priority} />
                </TableCell>
                <TableCell className="text-[11px] text-text-muted font-bold">{t.deadline || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

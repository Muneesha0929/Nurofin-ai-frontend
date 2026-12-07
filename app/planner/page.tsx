'use client';
import { useSearchParams } from 'next/navigation';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { cn } from '@/utils/cn';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar as CalendarIcon,
  Clock,
  Plus,
  Video,
  BellRing,
  Trash2,
  CalendarDays,
  Search,
  Users,
  Link2,
  Unlink,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Lock,
  Globe,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Sunrise,
  Moon,
  ChevronUp,
  ChevronDown,
  MessageCircle,
  X,
  Calendar,
  Repeat
} from 'lucide-react';
import { meetingsService } from '@/services/meetings';
import { plannerService, PlannerUser, ScheduleEvent } from '@/services/planner';
import { tasksService } from '@/services/tasks';
import { workcenterService, TaskComment } from '@/services/workcenter';
import { projectsService } from '@/services/projects';
import { issuesService } from '@/services/issues';
import { departmentTargetsService, TaskLinkInfo } from '@/services/departmentTargets';
import { prioritiesService } from '@/services/timeline';
import { CodeChip } from '@/components/timeline/CodeChip';
import { PriorityBadge } from '@/components/timeline/PriorityChip';
import { formatPushedRange, stripTaskCodePrefix, formatDeptTaskCode } from '@/components/targets/ui';
import {
  TimelineScheduleGrid,
  TimelineTaskItem,
  TimelineMeetingItem,
  TimelineColumn,
} from '@/components/calendar/TimelineScheduleGrid';
import { useStore } from '@/store';
import { Task } from '@/types';
import { CompleteTaskModal } from '@/components/CompleteTaskModal';

export default function PlannerPage() {
  const { userProfile, searchQuery: globalSearchQuery } = useStore();
  const currentUserId = parseInt(userProfile.id || '0');
  const isAdmin = ['super_admin', 'ceo'].includes((userProfile.role || '').toLowerCase());

  const [teammates, setTeammates] = useState<PlannerUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number>(currentUserId);
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>([]);
  const [teamScheduleEvents, setTeamScheduleEvents] = useState<ScheduleEvent[]>([]);
  const [localEvents, setLocalEvents] = useState<any[]>([]);
  const [allLocalEvents, setAllLocalEvents] = useState<any[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [taskLinksMap, setTaskLinksMap] = useState<Record<string, TaskLinkInfo>>({});
  const [priorityByTaskId, setPriorityByTaskId] = useState<Record<number, string>>({});
  const [calendarStatusFilter, setCalendarStatusFilter] = useState<'all' | 'open' | 'completed'>('all');
  const [monthDayModalDate, setMonthDayModalDate] = useState<string | null>(null);
  
  const searchParams = useSearchParams();
  const [viewTeamSchedule, setViewTeamSchedule] = useState(searchParams.get('view') === 'team' || isAdmin);
  const [showPrevDayPopup, setShowPrevDayPopup] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [tasksLoading, setTasksLoading] = useState(false);

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [activeTab, setActiveTab] = useState('day');

  // Event Form State
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventStartDate, setNewEventStartDate] = useState('');
  const [newEventEndDate, setNewEventEndDate] = useState('');
  const [newEventStartTime, setNewEventStartTime] = useState('');
  const [newEventEndTime, setNewEventEndTime] = useState('');
  const [showParticipants, setShowParticipants] = useState(false);
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);
  const [taskDetailsOpen, setTaskDetailsOpen] = useState(false);
  const [selectedTaskDetails, setSelectedTaskDetails] = useState<any>(null);
  const [taskDetailsComments, setTaskDetailsComments] = useState<TaskComment[]>([]);
  const [loadingTaskComments, setLoadingTaskComments] = useState(false);

  useEffect(() => {
    const tid = selectedTaskDetails?.id ? Number(selectedTaskDetails.id) : 0;
    if (!taskDetailsOpen || !tid || tid <= 0) {
      setTaskDetailsComments([]);
      return;
    }
    let alive = true;
    setLoadingTaskComments(true);
    workcenterService.getComments(tid)
      .then(list => { if (alive) setTaskDetailsComments(Array.isArray(list) ? list : []); })
      .catch(() => { if (alive) setTaskDetailsComments([]); })
      .finally(() => { if (alive) setLoadingTaskComments(false); });
    return () => { alive = false; };
  }, [taskDetailsOpen, selectedTaskDetails?.id]);
  const [newEventType, setNewEventType] = useState('meeting');
  const [newEventOpen, setNewEventOpen] = useState(false);
  const [newEventRecurrence, setNewEventRecurrence] = useState<'none' | 'daily' | 'weekdays' | 'weekly' | 'custom'>('none');
  const [newEventDays, setNewEventDays] = useState<string[]>(['mon', 'wed', 'fri']);
  const [newEventRepeatWeeks, setNewEventRepeatWeeks] = useState<number>(2);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [isSchedulingTask, setIsSchedulingTask] = useState(false);
  const [unscheduledSlotOpen, setUnscheduledSlotOpen] = useState(false);
  const [unscheduledSlotHour, setUnscheduledSlotHour] = useState<number | null>(null);
  const [conflictData, setConflictData] = useState<{message: string, alternative_times: any[]} | null>(null);
  const [newEventParticipantIds, setNewEventParticipantIds] = useState<number[]>([]);
  const [newEventParticipants, setNewEventParticipants] = useState<number[]>([]);
  const [newEventProjectId, setNewEventProjectId] = useState<string>('none');
  const [newEventTaskId, setNewEventTaskId] = useState<string>('none');
  const [mobileTeamListOpen, setMobileTeamListOpen] = useState(false);
  
  // Task Form State
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('medium');
  const [newTaskStartDate, setNewTaskStartDate] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskOpen, setNewTaskOpen] = useState(false);

  // Task Schedule Form State
  const [scheduleTaskOpen, setScheduleTaskOpen] = useState(false);
  const [taskPushOpen, setTaskPushOpen] = useState(false);
  const [taskPushDate, setTaskPushDate] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskScheduleDate, setTaskScheduleDate] = useState('');
  const [taskScheduleStartTime, setTaskScheduleStartTime] = useState('09:00');
  const [taskScheduleEndTime, setTaskScheduleEndTime] = useState('10:00');
  const [scheduleTaskConflictData, setScheduleTaskConflictData] = useState<any>(null);

  const [completeTaskOpen, setCompleteTaskOpen] = useState(false);
  const [taskExtendedTime, setTaskExtendedTime] = useState('');
  const [dragOverHour, setDragOverHour] = useState<number | null>(null);
  const [overlapAlertMessage, setOverlapAlertMessage] = useState<string | null>(null);

  const isOwnSchedule = selectedUserId === currentUserId;

  const hierarchicalRelatedTasks = useMemo(() => {
    // 1. Filter tasks by selected project if specified
    const projectTasks = allTasks.filter((t: any) => {
      if (newEventProjectId === 'none') return true;
      if (String(t.projectId) === String(newEventProjectId)) return true;
      // Inherit project from parent if not explicitly set
      let curr = t;
      while (curr && curr.parentId) {
        const parent = allTasks.find((p: any) => String(p.id) === String(curr.parentId));
        if (parent && String(parent.projectId) === String(newEventProjectId)) return true;
        curr = parent;
      }
      return false;
    });

    const taskMap = new Map<string, any>();
    projectTasks.forEach((t: any) => taskMap.set(String(t.id), t));

    // Helper to get sort weight (recent first)
    const getSortWeight = (t: any): number => {
      if (t.createdAt) {
        const ts = new Date(t.createdAt).getTime();
        if (!isNaN(ts)) return ts;
      }
      const numId = parseInt(t.id, 10);
      return isNaN(numId) ? 0 : numId;
    };

    // Group children by parentId
    const childrenByParent = new Map<string, any[]>();
    const rootTasks: any[] = [];

    projectTasks.forEach((t: any) => {
      const pid = t.parentId ? String(t.parentId) : null;
      if (pid && taskMap.has(pid)) {
        if (!childrenByParent.has(pid)) {
          childrenByParent.set(pid, []);
        }
        childrenByParent.get(pid)!.push(t);
      } else {
        rootTasks.push(t);
      }
    });

    // Sort root tasks: recent to oldest (descending)
    rootTasks.sort((a, b) => getSortWeight(b) - getSortWeight(a));

    // Sort children for each parent: recent to oldest
    childrenByParent.forEach((children) => {
      children.sort((a, b) => getSortWeight(b) - getSortWeight(a));
    });

    // Flatten tree: Main Task -> Subtask -> Sub-subtask -> ...
    const result: Array<{ id: string; displayTitle: string; depth: number }> = [];

    const traverse = (task: any, depth: number) => {
      const tid = String(task.id);
      let prefix = '';
      if (depth === 0) {
        prefix = '📌 ';
      } else if (depth === 1) {
        prefix = '    ↳ [Subtask] ';
      } else if (depth === 2) {
        prefix = '        ↳↳ [Sub-subtask] ';
      } else {
        prefix = '  '.repeat(depth * 2) + '↳ ';
      }

      const statusBadge = (task.status === 'completed' || task.status === 'done') ? ' (Completed)' : '';

      result.push({
        id: tid,
        displayTitle: `${prefix}${task.title}${statusBadge}`,
        depth
      });

      const children = childrenByParent.get(tid);
      if (children && children.length > 0) {
        children.forEach((child) => traverse(child, depth + 1));
      }
    };

    rootTasks.forEach((root) => traverse(root, 0));

    return result;
  }, [allTasks, newEventProjectId]);

  const getWeekStart = (date: Date): string => {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    return d.toISOString().split('T')[0];
  };

  const getWeekEnd = (date: Date): string => {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? 0 : 5);
    d.setDate(diff);
    return d.toISOString().split('T')[0];
  };

  const loadTeammates = async () => {
    try {
      const data = await plannerService.getUsers();
      setTeammates(data);
    } catch (error) {
      console.error('Failed to load teammates:', error);
    }
  };

  const loadProjects = async () => {
    try {
      const data = await projectsService.getProjects();
      setProjects(data);
    } catch (error) {
      console.error('Failed to load projects:', error);
    }
  };

  useEffect(() => {
    if (viewTeamSchedule && teammates.length > 0) {
      const fetchTeamSchedules = async () => {
        try {
          const start = new Date(selectedDate);
          start.setDate(start.getDate() - 30);
          const end = new Date(selectedDate);
          end.setDate(end.getDate() + 30);
          const startStr = start.toISOString().split('T')[0];
          const endStr = end.toISOString().split('T')[0];
          
          const promises = teammates.map(tm => plannerService.getSchedule(tm.id, startStr, endStr));
          const results = await Promise.all(promises);
          
          let allGoogleEvents: ScheduleEvent[] = [];
          results.forEach((res, index) => {
            if (res.schedule) {
              const userGoogleEvents = res.schedule
                .filter((e: any) => e.source === 'google_calendar')
                .map((e: any) => ({ ...e, owner_id: teammates[index].id }));
              allGoogleEvents = [...allGoogleEvents, ...userGoogleEvents];
            }
          });
          setTeamScheduleEvents(allGoogleEvents);
        } catch (error) {
          console.error('Failed to load team schedules', error);
        }
      };
      fetchTeamSchedules();
    }
  }, [viewTeamSchedule, teammates, selectedDate]);

  const loadSchedule = useCallback(async () => {
    try {
      setScheduleLoading(true);
      setLoading(true);
      const start = new Date(selectedDate);
      start.setDate(start.getDate() - 30);
      const end = new Date(selectedDate);
      end.setDate(end.getDate() + 30);
      
      const startStr = start.toISOString().split('T')[0];
      const endStr = end.toISOString().split('T')[0];
      const data = await plannerService.getSchedule(selectedUserId, startStr, endStr);
      setScheduleEvents((data.schedule || []).map((e: any) => e.source === 'google_calendar' ? { ...e, owner_id: selectedUserId } : e));

      const rawLocalData = await meetingsService.getMeetings();
      const localData = rawLocalData.map(e => ({ ...e, source: 'nurofin' }));
      setAllLocalEvents(localData);
      const filteredLocalData = localData.filter(m => 
        String(m.owner_id) === String(selectedUserId) || 
        (m.participants && m.participants.some(p => String(p.user_id) === String(selectedUserId)))
      );
      setLocalEvents(filteredLocalData);
    } catch (error) {
      console.error('Failed to load schedule:', error);
    } finally {
      setScheduleLoading(false);
      setLoading(false);
    }
  }, [selectedUserId, selectedDate, currentUserId]);
  
  const loadTasks = useCallback(async () => {
    try {
      setTasksLoading(true);
      const data = await tasksService.getTasks();
      setAllTasks(data);
      
      const userTasks = data.filter(t => 
        String(t.assignedTo?.id) === String(selectedUserId) ||
        String(t.assigneeId) === String(selectedUserId)
      );
      
      setTasks(userTasks);

      // Load objective links (codes & objective titles) and CEO priority mappings in parallel
      const ids = data.map(t => Number(t.id)).filter(id => Number.isFinite(id) && id > 0).slice(0, 500);
      if (ids.length > 0) {
        departmentTargetsService.taskLinks(ids).then(setTaskLinksMap).catch(() => {});
      }
      prioritiesService.mine().then(res => {
        const pMap: Record<number, string> = {};
        for (const it of res?.items || []) {
          if (it.task_id && it.task_id > 0) pMap[Number(it.task_id)] = it.priority;
        }
        setPriorityByTaskId(pMap);
      }).catch(() => {});
      departmentTargetsService.overview().then(ov => {
        const objPMap: Record<number, string> = {};
        const walk = (node: any, inherited?: string | null) => {
          if (!node) return;
          const eff = node.priority || inherited || null;
          if (eff) {
            const walkTs = (ts: any[]) => {
              for (const tk of ts || []) {
                if (tk?.id && !objPMap[Number(tk.id)]) objPMap[Number(tk.id)] = eff;
                if (Array.isArray(tk?.subtasks)) walkTs(tk.subtasks);
              }
            };
            walkTs(node.tasks || []);
          }
          for (const c of node.children || []) walk(c, eff);
        };
        for (const d of ov?.departments || []) {
          for (const o of d.objectives_tree || []) walk(o, null);
        }
        setPriorityByTaskId(prev => ({ ...objPMap, ...prev }));
      }).catch(() => {});
    } catch (error) {
      console.error('Failed to load tasks:', error);
    } finally {
      setTasksLoading(false);
    }
  }, [selectedUserId]);

  const handleCompleteTask = (e: React.MouseEvent, taskId: string | number) => {
    e.stopPropagation();
    setSelectedTaskId(String(taskId));
    setTaskExtendedTime('');
    setCompleteTaskOpen(true);
  };

  const submitCompleteTask = async (extendedTimeStr: string, completionDate: string) => {
    if (!selectedTaskId) return;
    try {
      const task = tasks.find(t => t.id === selectedTaskId);
      const extended_time = parseFloat(extendedTimeStr);
      
      if (task?.source === 'issue') {
        await issuesService.updateIssue(Number(selectedTaskId), { 
          status: 'resolved', 
          actual_completion_date: completionDate 
        } as any);
      } else {
        await tasksService.updateTask(selectedTaskId, {
          status: 'completed',
          extended_time: isNaN(extended_time) ? undefined : extended_time,
          actual_completion_date: completionDate,
        });
      }
      
      setCompleteTaskOpen(false);
      setSelectedTaskId(null);
      await loadTasks();
    } catch (error) {
      console.error('Failed to complete task:', error);
    }
  };

  useEffect(() => {
    loadTeammates();
    loadProjects();
    setNewEventStartDate(new Date().toISOString().split('T')[0]);
    setNewTaskDueDate(new Date().toISOString().split('T')[0]);
  }, []);

  // Synchronize selectedUserId when userProfile or teammates load
  useEffect(() => {
    if (currentUserId && (!selectedUserId || selectedUserId === 0)) {
      setSelectedUserId(currentUserId);
    }
  }, [currentUserId, selectedUserId]);

  useEffect(() => {
    if ((!selectedUserId || selectedUserId === 0) && teammates.length > 0) {
      const foundMe = teammates.find(t => t.id === currentUserId);
      setSelectedUserId(foundMe ? foundMe.id : teammates[0].id);
    }
  }, [teammates, currentUserId, selectedUserId]);

  useEffect(() => {
    if (selectedUserId && selectedUserId !== 0) {
      loadSchedule();
      if (teammates.length > 0) {
        loadTasks();
      }
    }
  }, [selectedUserId, loadSchedule, loadTasks, teammates]);

  const [availabilityWarnings, setAvailabilityWarnings] = useState<Record<string, string>>({});


  useEffect(() => {
    if (!newEventStartDate || !newEventStartTime) {
      setConflictData(null);
      return;
    }
    const controller = new AbortController();
    
    const checkAvailability = async () => {
      const computedEndTime = newEventEndTime || (() => {
        try {
          const parts = newEventStartTime.split(':');
          const endH = (parseInt(parts[0]) + 1).toString().padStart(2, '0');
          return `${endH}:${parts[1] || '00'}`;
        } catch(e) {
          return newEventStartTime;
        }
      })();
      
      const idsToCheck = Array.from(new Set([selectedUserId, ...newEventParticipants]));
      let foundConflict = false;
      let allAlternatives: any[] = [];
      let conflictMessages: string[] = [];
      
      for (const id of idsToCheck) {
        try {
          const res = await fetch(`/api/v1/users/${id}/availability?date=${newEventStartDate}&start_time=${newEventStartTime}&end_time=${computedEndTime}`, {
            headers: {
              'Authorization': `Bearer ${localStorage.getItem('auth_token') || ''}`
            },
            signal: controller.signal
          });
          const json = await res.json();
          if (json.data && json.data.is_busy) {
            foundConflict = true;
            const user = teammates.find((t: any) => t.id === id) || { full_name: id === currentUserId ? 'You' : 'Participant' };
            if (json.data.conflicts && json.data.conflicts.length > 0) {
              json.data.conflicts.forEach((c: any) => {
                const titleStr = c.title ? ` — ${c.title}` : '';
                conflictMessages.push(`${user.full_name} is busy from ${c.start_time} to ${c.end_time}${titleStr}`);
              });
            } else {
              conflictMessages.push(`${user.full_name} is busy: ${json.data.reasons.join(', ')}`);
            }
            if (json.data.alternative_times && json.data.alternative_times.length > 0 && allAlternatives.length === 0) {
              allAlternatives = json.data.alternative_times; 
            }
          }
        } catch (e: any) {
          if (e.name !== 'AbortError') console.error('Availability check failed', e);
        }
      }
      
      if (foundConflict) {
        setConflictData({
          message: `Overlap detected! ${conflictMessages.join('. ')}. Can we schedule it at another time?`,
          alternative_times: allAlternatives
        });
      } else {
        setConflictData(null);
      }
    };
    
    const timeoutId = setTimeout(() => {
      checkAvailability();
    }, 400);
    
    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [newEventStartDate, newEventStartTime, newEventEndTime, newEventParticipants, selectedUserId, teammates]);

  useEffect(() => {
    if (!taskScheduleDate || !taskScheduleStartTime) {
      setScheduleTaskConflictData(null);
      return;
    }
    const controller = new AbortController();
    
    const checkAvailability = async () => {
      const fallbackEnd = (() => {
        try {
          const parts = taskScheduleStartTime.split(':');
          const endH = (parseInt(parts[0]) + 1).toString().padStart(2, '0');
          return `${endH}:${parts[1] || '00'}`;
        } catch(e) {
          return taskScheduleStartTime;
        }
      })();
      let computedEndTime = taskScheduleEndTime || fallbackEnd;
      if (computedEndTime <= taskScheduleStartTime) {
        computedEndTime = fallbackEnd;
      }
      
      try {
        const excludeParam = selectedTaskId ? `&exclude_task_id=${selectedTaskId}` : '';
        const res = await fetch(`/api/v1/users/${selectedUserId}/availability?date=${taskScheduleDate}&start_time=${taskScheduleStartTime}&end_time=${computedEndTime}${excludeParam}`, {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('auth_token') || ''}`
          },
          signal: controller.signal
        });
        const json = await res.json();
        if (json.data && json.data.is_busy) {
          let conflictMsgs: string[] = [];
          if (json.data.conflicts && json.data.conflicts.length > 0) {
            json.data.conflicts.forEach((c: any) => {
              const titleStr = c.title ? ` — ${c.title}` : '';
              conflictMsgs.push(`You are busy from ${c.start_time} to ${c.end_time}${titleStr}`);
            });
          } else {
            conflictMsgs.push(`You are busy: ${json.data.reasons.join(', ')}`);
          }
          setScheduleTaskConflictData({
            message: `Overlap detected! ${conflictMsgs.join('. ')}. Can we schedule it at another time?`,
            alternative_times: json.data.alternative_times || []
          });
        } else {
          setScheduleTaskConflictData(null);
        }
      } catch (e: any) {
        if (e.name !== 'AbortError') console.error('Availability check failed', e);
      }
    };
    
    const timeoutId = setTimeout(() => {
      checkAvailability();
    }, 400);
    
    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [taskScheduleDate, taskScheduleStartTime, taskScheduleEndTime, selectedUserId, selectedTaskId]);

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle || !newEventStartDate || !newEventEndDate || !newEventStartTime || !newEventEndTime) {
      alert("Please fill in all required fields (title, start date, end date, start time, end time).");
      return;
    }
    if (newEventType === 'meeting' && newEventParticipants.length === 0) {
      alert("Please select at least one participant for the meeting.");
      setShowParticipants(true);
      return;
    }
    if (conflictData) {
      alert("Please resolve the scheduling conflict by selecting an alternative time before adding the event.");
      return;
    }
    try {
      // Calculate all recurrence dates if repeating (Google Meet style)
      const datesToSchedule: string[] = [newEventStartDate];
      const maxDays = newEventRepeatWeeks * 7;
      const startDt = new Date(newEventStartDate + 'T12:00:00');

      if (newEventRecurrence === 'daily') {
        for (let i = 1; i < maxDays; i++) {
          const nextD = new Date(startDt);
          nextD.setDate(startDt.getDate() + i);
          datesToSchedule.push(nextD.toISOString().split('T')[0]);
        }
      } else if (newEventRecurrence === 'weekdays') {
        for (let i = 1; i < maxDays; i++) {
          const nextD = new Date(startDt);
          nextD.setDate(startDt.getDate() + i);
          const day = nextD.getDay();
          if (day >= 1 && day <= 5) {
            datesToSchedule.push(nextD.toISOString().split('T')[0]);
          }
        }
      } else if (newEventRecurrence === 'weekly') {
        for (let i = 1; i < newEventRepeatWeeks; i++) {
          const nextD = new Date(startDt);
          nextD.setDate(startDt.getDate() + (i * 7));
          datesToSchedule.push(nextD.toISOString().split('T')[0]);
        }
      } else if (newEventRecurrence === 'custom') {
        const dayMap: { [k: string]: number } = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
        const selectedNums = newEventDays.map(d => dayMap[d.toLowerCase()]);
        for (let i = 1; i < maxDays; i++) {
          const nextD = new Date(startDt);
          nextD.setDate(startDt.getDate() + i);
          if (selectedNums.includes(nextD.getDay())) {
            datesToSchedule.push(nextD.toISOString().split('T')[0]);
          }
        }
      }

      if (newEventType === 'task') {
        for (const d of datesToSchedule) {
          await tasksService.createTask({
            title: newEventTitle,
            description: newEventRecurrence !== 'none' ? `[Recurring Task: ${newEventRecurrence}]` : '',
            status: 'in_progress',
            priority: 'medium',
            startDate: d,
            dueDate: d,
            scheduledDate: d,
            scheduledStartTime: newEventStartTime,
            scheduledEndTime: newEventEndTime,
            assigneeId: selectedUserId.toString(),
            projectId: newEventTaskId !== 'none' ? (allTasks.find(t => String(t.id) === newEventTaskId)?.projectId || (newEventProjectId !== 'none' ? newEventProjectId : undefined)) : (newEventProjectId !== 'none' ? newEventProjectId : undefined),
            parentId: newEventTaskId !== 'none' ? newEventTaskId : undefined
          } as any);
        }
        await loadTasks();
      } else {
        const createdEvents: any[] = [];
        for (const d of datesToSchedule) {
          const newEvent = await meetingsService.createMeeting({
            title: newEventTitle,
            date: d,
            time: newEventStartTime,
            end_time: newEventEndTime,
            type: newEventType,
            participant_ids: newEventParticipants,
            participants: newEventParticipants.map(String) as any,
            project_id: newEventTaskId !== 'none' ? (allTasks.find(t => String(t.id) === newEventTaskId)?.projectId || (newEventProjectId !== 'none' ? newEventProjectId : undefined)) : (newEventProjectId !== 'none' ? newEventProjectId : undefined),
            task_id: newEventTaskId !== 'none' ? newEventTaskId : undefined,
            is_recurring: newEventRecurrence !== 'none',
            recurrence_rule: newEventRecurrence === 'custom' ? `custom:${newEventDays.join(',')}` : newEventRecurrence,
          });
          createdEvents.push(newEvent);

          if (newEventTaskId !== 'none') {
            const parentTask = allTasks.find(t => String(t.id) === newEventTaskId);
            const resolvedProjectId = parentTask?.projectId || (newEventProjectId !== 'none' ? newEventProjectId : undefined);

            await tasksService.createTask({
              title: newEventTitle,
              description: `[${newEventType.toUpperCase()}] Scheduled in Planner`,
              status: 'in_progress',
              priority: 'medium',
              startDate: d,
              dueDate: d,
              scheduledDate: d,
              scheduledStartTime: newEventStartTime,
              scheduledEndTime: newEventEndTime,
              assigneeId: selectedUserId.toString(),
              projectId: resolvedProjectId,
              parentId: newEventTaskId,
              meetingId: newEvent?.id
            } as any);
          }
        }

        if (newEventTaskId !== 'none') {
          await tasksService.updateTask(newEventTaskId, {
            scheduledDate: newEventStartDate,
            scheduledStartTime: newEventStartTime,
            scheduledEndTime: newEventEndTime,
          });
          await loadTasks();
        }
        setLocalEvents([...localEvents, ...createdEvents.map(ev => ({ ...ev, source: 'nurofin' }))]);
      }
      setNewEventTitle('');
      setNewEventParticipants([]);
      setNewEventRecurrence('none');
      setNewEventOpen(false);
      loadSchedule();
    } catch (error: any) {
      if (error?.detail?.alternative_times) {
        setConflictData(error.detail);
      } else {
        console.error('Failed to create event:', error);
      }
    } finally {
      setIsCreatingEvent(false);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle) return;
    try {
      await tasksService.createTask({
        title: newTaskTitle,
        description: newTaskDescription,
        status: 'in_progress',
        priority: newTaskPriority,
        startDate: newTaskStartDate,
        dueDate: newTaskDueDate,
        assigneeId: selectedUserId.toString()
      } as any);
      
      setNewTaskTitle('');
      setNewTaskDescription('');
      setNewTaskOpen(false);
      loadTasks();
    } catch (error) {
      console.error('Failed to assign task:', error);
    }
  };

  const handlePushTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTaskId || !taskPushDate) return;
    const prevTasks = tasks;
    const prevAllTasks = allTasks;
    const applyLocal = (list: Task[]) =>
      list.map(t =>
        String(t.id) === String(selectedTaskId)
          ? {
              ...t,
              dueDate: taskPushDate,
              scheduledDate: taskPushDate,
              pushed_to_next_day: false,
            }
          : t
      );
    setTasks(applyLocal);
    setAllTasks(applyLocal);
    try {
      await tasksService.updateTask(String(selectedTaskId), {
        dueDate: taskPushDate,
        scheduledDate: taskPushDate,
        pushed_to_next_day: false,
      });

      setTaskPushOpen(false);
      setSelectedTaskId(null);
      await loadTasks();
      await loadSchedule();
    } catch (error) {
      console.error('Failed to push task:', error);
      setTasks(prevTasks);
      setAllTasks(prevAllTasks);
      alert('Failed to push task to selected date. Please try again.');
    }
  };

  const handlePushTaskToFlexibleOrUnscheduled = async (taskId: string, clearDate: boolean) => {
    const task = tasks.find(t => String(t.id) === String(taskId))
      || allTasks.find(t => String(t.id) === String(taskId));
    if (!task) return;
    if (Number(taskId) < 0) return;
    const prevTasks = tasks;
    const prevAllTasks = allTasks;
    const keepDate = task.scheduledDate || (task.dueDate ? task.dueDate.slice(0, 10) : formatDateStr(selectedDate));
    const applyLocal = (list: Task[]) =>
      list.map(t =>
        String(t.id) === String(taskId)
          ? {
              ...t,
              scheduledDate: clearDate ? undefined : keepDate,
              scheduledStartTime: undefined,
              scheduledEndTime: undefined,
              pushed_to_next_day: false,
            }
          : t
      );
    setTasks(applyLocal);
    setAllTasks(applyLocal);
    try {
      await tasksService.updateTask(String(taskId), {
        scheduledDate: clearDate ? null : keepDate,
        scheduledStartTime: null,
        scheduledEndTime: null,
        pushed_to_next_day: false,
      });
      setTaskPushOpen(false);
      setSelectedTaskId(null);
      await loadTasks();
      await loadSchedule();
    } catch (error) {
      console.error('Failed to move task to not scheduled:', error);
      setTasks(prevTasks);
      setAllTasks(prevAllTasks);
      alert('Failed to move task to Not Scheduled. Please try again.');
    }
  };

  const handleScheduleTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTaskId || !taskScheduleDate || !taskScheduleStartTime) return;
    const computedEnd = taskScheduleEndTime || (() => {
      try {
        const parts = taskScheduleStartTime.split(':');
        const endH = (parseInt(parts[0], 10) + 1).toString().padStart(2, '0');
        return `${endH}:${parts[1] || '00'}`;
      } catch (e) {
        return '11:00';
      }
    })();

    if (scheduleTaskConflictData) {
      const proceed = window.confirm(`Scheduling Notice: ${scheduleTaskConflictData.message || 'There may be a scheduling conflict.'}\n\nDo you want to save this schedule anyway?`);
      if (!proceed) return;
    }
    if (isSchedulingTask) return;
    setIsSchedulingTask(true);
    try {
      const task = tasks.find(t => String(t.id) === String(selectedTaskId)) || allTasks.find(t => String(t.id) === String(selectedTaskId));
      
      if (task?.source === 'issue') {
        await issuesService.updateIssue(Number(selectedTaskId), {
          scheduled_date: taskScheduleDate,
          scheduled_start_time: taskScheduleStartTime,
          scheduled_end_time: computedEnd
        } as any);
      } else {
        await tasksService.updateTask(selectedTaskId, {
          scheduledDate: taskScheduleDate,
          scheduledStartTime: taskScheduleStartTime,
          scheduledEndTime: computedEnd
        });
      }
      
      setScheduleTaskOpen(false);
      setSelectedTaskId(null);
      setScheduleTaskConflictData(null);
      await loadTasks();
      await loadSchedule();
    } catch (error) {
      console.error('Failed to schedule task:', error);
      alert('Failed to save task schedule. Please try again.');
    } finally {
      setIsSchedulingTask(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await meetingsService.deleteMeeting(id);
      setLocalEvents(localEvents.filter(e => e.id !== id));
      loadSchedule();
    } catch (error) {
      console.error('Failed to delete event:', error);
    }
  };

  const handleConnectGoogle = async () => {
    try {
      const redirectUri = `${window.location.origin}/planner/google/callback`;
      const authUrl = await plannerService.getGoogleLoginUrl(redirectUri);
      window.location.href = authUrl;
    } catch (error) {
      console.error('Failed to get Google login URL:', error);
    }
  };

  const handleDisconnectGoogle = async () => {
    try {
      await plannerService.disconnectGoogle();
      loadTeammates();
      loadSchedule();
    } catch (error) {
      console.error('Failed to disconnect Google Calendar:', error);
    }
  };

  
  const handleConnectOutlook = async () => {
    try {
      const redirectUri = `${window.location.origin}/planner/outlook/callback`;
      const authUrl = await plannerService.getOutlookLoginUrl(redirectUri);
      window.location.href = authUrl;
    } catch (error) {
      console.error('Failed to get Outlook login URL:', error);
    }
  };

  const handleDisconnectOutlook = async () => {
    try {
      await plannerService.disconnectOutlook();
      loadTeammates();
      loadSchedule();
    } catch (error) {
      console.error('Failed to disconnect Outlook Calendar:', error);
    }
  };

  const getMonthStart = (date: Date): string => {
    const d = new Date(date.getFullYear(), date.getMonth(), 1);
    return d.toISOString().split('T')[0];
  };

  const getMonthEnd = (date: Date): string => {
    const d = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return d.toISOString().split('T')[0];
  };

  const navigateWeek = (direction: number) => {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + direction * 7);
    setSelectedDate(newDate);
  };

  const navigateMonth = (direction: number) => {
    const newMonth = new Date(currentMonth);
    newMonth.setMonth(newMonth.getMonth() + direction);
    setCurrentMonth(newMonth);
  };

  const getDaysInMonth = (date: Date): Date[] => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDate = new Date(firstDay);
    const dayOfWeek = startDate.getDay();
    startDate.setDate(startDate.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));

    const days: Date[] = [];
    const current = new Date(startDate);
    while (days.length < 42) {
      days.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    return days;
  };

  const formatDateStr = (date: Date): string => {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
  };

  const prevSelectedDateRef = useRef(selectedDate.getTime());
  const hasInitializedPopup = useRef(false);

  // Drag Auto-Scroll: Continuously scrolls the main content window & timeline container when dragging near screen edges
  // GUARANTEE: Never scrolls the left sidebar nav element and NEVER sticks across hour borders!
  useEffect(() => {
    let scrollRafId: number | null = null;
    let scrollVelocity = 0;

    const performScroll = () => {
      if (scrollVelocity !== 0) {
        // 1. Scroll window directly
        window.scrollBy({ top: scrollVelocity, behavior: 'auto' });

        // 2. Direct scroll on documentElement and body
        if (document.documentElement) {
          document.documentElement.scrollTop += scrollVelocity;
        }
        if (document.body) {
          document.body.scrollTop += scrollVelocity;
        }

        // 3. Scroll the main layout container and any inner timeline containers
        const mainEl = document.querySelector('main');
        if (mainEl) {
          mainEl.scrollTop += scrollVelocity;

          // Only scroll inner containers strictly inside main (e.g. team schedule timeline)
          const innerScrollables = mainEl.querySelectorAll<HTMLElement>('.overflow-y-auto');
          innerScrollables.forEach(c => {
            c.scrollTop += scrollVelocity;
          });
        }

        scrollRafId = requestAnimationFrame(performScroll);
      } else {
        scrollRafId = null;
      }
    };

    const handleWindowDragOver = (e: DragEvent) => {
      e.preventDefault();
      const mainEl = document.querySelector('main');
      if (!mainEl) return;
      const mainRect = mainEl.getBoundingClientRect();

      // If cursor is over the left sidebar (left of main content area), NEVER scroll!
      if (e.clientX < mainRect.left) {
        scrollVelocity = 0;
        return;
      }

      const edgeThreshold = 200; // Generous 200px threshold for immediate, smooth response
      const viewportHeight = window.innerHeight;

      if (e.clientY < edgeThreshold) {
        // Dragging near top edge -> scroll up
        const intensity = (edgeThreshold - Math.max(0, e.clientY)) / edgeThreshold;
        scrollVelocity = -Math.max(10, Math.round(intensity * 40));
        if (!scrollRafId) scrollRafId = requestAnimationFrame(performScroll);
      } else if (e.clientY > viewportHeight - edgeThreshold) {
        // Dragging near bottom edge -> scroll down
        const intensity = (e.clientY - (viewportHeight - edgeThreshold)) / edgeThreshold;
        scrollVelocity = Math.max(10, Math.round(intensity * 40));
        if (!scrollRafId) scrollRafId = requestAnimationFrame(performScroll);
      } else {
        scrollVelocity = 0;
      }
    };

    const stopScroll = () => {
      scrollVelocity = 0;
      if (scrollRafId) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
    };

    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('dragend', stopScroll);
    window.addEventListener('drop', stopScroll);

    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('dragend', stopScroll);
      window.removeEventListener('drop', stopScroll);
      if (scrollRafId) cancelAnimationFrame(scrollRafId);
    };
  }, []);

  useEffect(() => {
    const handleGlobalTaskCreated = () => {
      loadTasks();
      loadSchedule();
    };
    window.addEventListener('task:created', handleGlobalTaskCreated);
    return () => window.removeEventListener('task:created', handleGlobalTaskCreated);
  }, [loadTasks, loadSchedule]);

  useEffect(() => {
    if (activeTab !== 'day' || tasks.length === 0) return;
    
    if (!hasInitializedPopup.current || prevSelectedDateRef.current !== selectedDate.getTime()) {
      hasInitializedPopup.current = true;
      prevSelectedDateRef.current = selectedDate.getTime();
      
      const selectedDateStr = formatDateStr(selectedDate);
      
      const prevDayDate = new Date(selectedDate);
      prevDayDate.setDate(prevDayDate.getDate() - 1);
      const prevDayStr = formatDateStr(prevDayDate);

      const hasOverdue = tasks.some(t => {
        if (t.status === 'completed') return false;
        const taskDateStr = t.scheduledDate || (t.dueDate ? t.dueDate.split('T')[0] : null);
        return taskDateStr && taskDateStr < selectedDateStr;
      });
      
      const hasCompletedYesterday = tasks.some(t => {
        if (t.status !== 'completed') return false;
        if (t.actual_completion_date) {
          return t.actual_completion_date.split('T')[0] === prevDayStr;
        }
        const tDate = t.scheduledDate || (t.dueDate ? t.dueDate.split('T')[0] : null);
        return tDate === prevDayStr;
      });
      
      if (hasOverdue || hasCompletedYesterday) {
        setShowPrevDayPopup(true);
      } else {
        setShowPrevDayPopup(false);
      }
    }
  }, [tasks, selectedDate, activeTab]);

  const getEventBadge = (source: string, type: string, e?: any) => {
    if (e && e.pushed_to_next_day) return 'text-amber-500 bg-amber-500/10 border-amber-500/30';
    if (e && e.extended_time) return 'text-red-500 bg-red-500/10 border-red-500/30';
    if (source === 'google_calendar') return 'text-[#4285F4] bg-[#4285F4]/10 border-[#4285F4]/20';
    if (source === 'nurofin_task' || type === 'task') return 'text-accent-purple bg-accent-purple/10 border-accent-purple/20';
    switch (type) {
      case 'meeting': return 'text-accent-blue bg-accent-blue/10 border-accent-blue/20';
      case 'event': return 'text-accent-green bg-accent-green/10 border-accent-green/20';
      case 'reminder': return 'text-accent-orange bg-accent-orange/10 border-accent-orange/20';
      default: return 'text-text-secondary bg-background-secondary border-border-subtle';
    }
  };

  const getEventIcon = (source: string, type: string) => {
    if (source === 'google_calendar') return <Globe className="w-3.5 h-3.5 text-[#4285F4]" />;
    if (source === 'nurofin_task' || type === 'task') return <Briefcase className="w-3.5 h-3.5 text-accent-purple" />;
    switch (type) {
      case 'meeting': return <Video className="w-3.5 h-3.5 text-accent-blue" />;
      case 'event': return <CalendarDays className="w-3.5 h-3.5 text-accent-green" />;
      case 'reminder': return <BellRing className="w-3.5 h-3.5 text-accent-orange" />;
      default: return <Clock className="w-3.5 h-3.5 text-text-secondary" />;
    }
  };

  const getSelectedUser = () => teammates.find(u => u.id === selectedUserId);

  const effectivePlannerSearch = (searchQuery || globalSearchQuery || '').toLowerCase();
  const filteredTeammates = teammates.filter(u =>
    u.full_name.toLowerCase().includes(effectivePlannerSearch) ||
    u.email.toLowerCase().includes(effectivePlannerSearch) ||
    (u.department && u.department.toLowerCase().includes(effectivePlannerSearch))
  );

  const todayStr = formatDateStr(new Date());
  const weekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const weekDayNums = [1, 2, 3, 4, 5, 6, 0];
  const dailyHours = Array.from({ length: 15 }, (_, i) => i + 9);
  
  const timeOptions = Array.from({ length: 48 }, (_, i) => {
    const hour = Math.floor(i / 2);
    const min = i % 2 === 0 ? '00' : '30';
    const val = `${hour.toString().padStart(2, '0')}:${min}`;
    const ampm = hour >= 12 ? 'PM' : 'AM';
    let h = hour % 12;
    if (h === 0) h = 12;
    const label = `${h}:${min} ${ampm}`;
    return { value: val, label };
  });

  // Open tasks that were auto-pushed from an earlier day and not planned again.
  const hiddenPushedTasks = (viewTeamSchedule ? allTasks : tasks).filter(t => {
    const done = t.status === 'completed' || t.status === 'done';
    if (done || !t.pushed_to_next_day) return false;
    return viewTeamSchedule || String(t.assignedTo?.id || t.assigneeId) === String(selectedUserId);
  });

  const getEventsForDate = (dateStr: string, statusOverride?: 'all' | 'open' | 'completed') => {
    const effectiveViewTeam = viewTeamSchedule;
    const statusMode = statusOverride ?? calendarStatusFilter;
    let local = localEvents.filter(e => e.date === dateStr);
    let currentTasks = tasks;
    let currentGoogleSource = scheduleEvents;
    
    if (viewTeamSchedule) {
      local = allLocalEvents.filter(e => e.date === dateStr);
      currentTasks = allTasks;
      currentGoogleSource = teamScheduleEvents.length > 0 ? teamScheduleEvents : scheduleEvents;
    }

    const googleRaw = currentGoogleSource.filter(e => {
      if (e.source === 'google_calendar' && e.start) {
        return e.start.startsWith(dateStr);
      }
      return false;
    });

    const uniqueGoogle: any[] = [];
    const googleKeys = new Set();
    googleRaw.forEach((e: any) => {
      const key = e.id || `${e.title}-${e.start}`;
      if (!googleKeys.has(key)) {
        googleKeys.add(key);
        uniqueGoogle.push(e);
      }
    });

    const projectNameById = new Map<string, string>();
    projects.forEach((p: any) => { if (p?.id) projectNameById.set(String(p.id), p.name); });
    const teammateNameById = new Map<string, string>();
    teammates.forEach(tm => teammateNameById.set(String(tm.id), tm.full_name));

    const scheduledTasks = currentTasks
      .filter(t => {
        const isTargetUser = effectiveViewTeam || String(t.assignedTo?.id || t.assigneeId) === String(selectedUserId);
        if (!isTargetUser) return false;
        const done = t.status === 'completed' || t.status === 'done';
        if (statusMode === 'open' && done) return false;
        if (statusMode === 'completed' && !done) return false;

        if (done) {
          if (t.actual_completion_date) {
            return t.actual_completion_date.startsWith(dateStr);
          }
          return t.scheduledDate === dateStr || !!(!t.scheduledDate && t.dueDate && t.dueDate.startsWith(dateStr));
        }
        const sched = (t.scheduledDate || '').slice(0, 10);
        const due = (t.dueDate || '').slice(0, 10);
        return (sched || due) === dateStr;
      })
      .map(t => {
        const done = t.status === 'completed' || t.status === 'done';
        const isPushedLeftover = !done && Boolean(t.pushed_to_next_day);
        let taskDate = t.scheduledDate || (t.dueDate ? t.dueDate.split('T')[0] : dateStr);
        if (done && t.actual_completion_date) {
          taskDate = t.actual_completion_date.split('T')[0];
        }
        const link = taskLinksMap[String(t.id)];
        const rawCode = link?.full_code || link?.objective_full_code || null;
        const objectiveCode = rawCode ? formatDeptTaskCode(rawCode) : null;
        const projectName = t.projectName || (t.projectId ? projectNameById.get(String(t.projectId)) : null) || link?.project_name || null;
        const assigneeId = t.assignedTo?.id || t.assigneeId;
        const assigneeName = (t.assignedTo?.name && t.assignedTo.name !== 'Unassigned' ? t.assignedTo.name : null) || (assigneeId ? teammateNameById.get(String(assigneeId)) : null) || null;
        const ceoPriority = (t as any).ceo_priority || priorityByTaskId[Number(t.id)] || null;
        return {
          id: t.id,
          title: t.title,
          cleanTitle: stripTaskCodePrefix(t.title, rawCode),
          description: t.description,
          date: taskDate,
          start_time: isPushedLeftover ? undefined : t.scheduledStartTime,
          end_time: isPushedLeftover ? undefined : t.scheduledEndTime,
          assigned_to: assigneeId,
          assignee_name: assigneeName,
          objectiveCode,
          objectiveTitle: link?.title || null,
          departmentCode: link?.department ? (link.department.short_code || link.department.name) : null,
          projectName,
          ceoPriority,
          source: 'nurofin_task',
          type: 'task',
          priority: t.priority,
          status: t.status,
          extended_time: t.extended_time,
          pushed_to_next_day: t.pushed_to_next_day,
          pushed_from_date: (t as any).pushed_from_date ?? null,
          pushed_to_date: (t as any).pushed_to_date ?? null,
          meetingId: t.meetingId,
        };
      });

    const localMapped = local.map(e => ({ ...e, source: 'nurofin' }));
    const finalLocal: any[] = [];
    localMapped.forEach(e => {
      if (e.type === 'google_event' || e.type === 'GOOGLE_EVENT') {
        const exists = uniqueGoogle.some(g => g.title?.toLowerCase().trim() === e.title?.toLowerCase().trim());
        if (!exists) {
          finalLocal.push(e);
        }
      } else {
        finalLocal.push(e);
      }
    });

    const meetingIdsInLocal = new Set(finalLocal.map(m => String(m.id)));
    const filteredTasks = scheduledTasks.filter(t => !t.meetingId || !meetingIdsInLocal.has(String(t.meetingId)));

    return [...finalLocal, ...uniqueGoogle, ...filteredTasks].sort((a, b) => {
      const timeA = a.start_time || (a.start ? a.start.split('T')[1] : '00:00');
      const timeB = b.start_time || (b.start ? b.start.split('T')[1] : '00:00');
      return String(timeA).localeCompare(String(timeB));
    });
  };

  const getPeriodStats = (dates: string[]) => {
    const taskSeen = new Map<string, boolean>();
    let meetingsCount = 0;
    for (const d of dates) {
      const evts = getEventsForDate(d, 'all');
      for (const e of evts) {
        if (e.source === 'nurofin_task') {
          const done = e.status === 'completed' || e.status === 'done';
          const prev = taskSeen.get(String(e.id));
          taskSeen.set(String(e.id), Boolean(prev || done));
        } else {
          meetingsCount += 1;
        }
      }
    }
    let finished = 0;
    let left = 0;
    taskSeen.forEach(done => { if (done) finished += 1; else left += 1; });
    return { total: taskSeen.size, finished, left, meetings: meetingsCount };
  };

  // Returns the hour (0-23) for an event, or null if it can't be determined
  const getEventHour = (e: any): number | null => {
    if (e.source === 'google_calendar' && e.start) {
      return new Date(e.start).getHours();
    }
    // Meetings from meetingsService use 'time' field; tasks use 'start_time'
    const timeStr = e.start_time || e.time;
    if (timeStr) {
      const parsed = parseInt(String(timeStr).split(':')[0]);
      return isNaN(parsed) ? null : parsed;
    }
    return null;
  };

  const getEventEndHour = (e: any): number | null => {
    if (e.source === 'google_calendar' && e.end) {
      return new Date(e.end).getHours();
    }
    if (e.end_time) {
      let parsed = parseInt(e.end_time.split(':')[0]);
      if (isNaN(parsed)) return null;
      if (e.extended_time && !isNaN(parseFloat(e.extended_time))) {
        parsed += Math.floor(parseFloat(e.extended_time));
      }
      return parsed;
    }
    return null;
  };

  const getEventTimeLabel = (e: any): string => {
    if (e.source === 'google_calendar' && e.start) {
      return new Date(e.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return e.start_time || '';
  };

  const formatAmPm = (hourNum: number) => {
    const ampm = hourNum >= 12 ? 'PM' : 'AM';
    let h = hourNum % 12;
    if (h === 0) h = 12;
    return `${h}:00 ${ampm}`;
  };

  const handleDropOnHour = async (hourNum: number, e: React.DragEvent) => {
    e.preventDefault();
    setDragOverHour(null);
    const rawData = e.dataTransfer.getData('application/json');
    if (!rawData) return;
    try {
      const { id, source, title } = JSON.parse(rawData);
      if (!id) return;

      const dateStr = formatDateStr(selectedDate);
      const startHour = hourNum;
      const endHour = (startHour + 1) % 24;
      const startStr = `${startHour.toString().padStart(2, '0')}:00`;
      const endStr = `${endHour.toString().padStart(2, '0')}:00`;

      // Check for overlap in this hour slot
      const currentDayEvents = getEventsForDate(dateStr);
      const overlapping = currentDayEvents.filter(ev => {
        if (String(ev.id) === String(id)) return false;
        const startH = getEventHour(ev);
        const endH = getEventEndHour(ev);
        if (startH === null) return false;
        if (endH !== null && endH > startH) {
          return hourNum >= startH && hourNum < endH;
        }
        return startH === hourNum;
      });

      if (overlapping.length > 0) {
        const titles = overlapping.map(o => `"${o.title}"`).join(', ');
        setOverlapAlertMessage(`⚠️ Overlapping Schedule: ${titles} is already scheduled at ${formatAmPm(hourNum)}. "${title}" has been moved here with an overlapping time.`);
      } else {
        setOverlapAlertMessage(null);
      }

      if (source === 'issue' || source === 'nurofin_issue') {
        await issuesService.updateIssue(Number(id), {
          scheduled_date: dateStr,
          scheduled_start_time: startStr,
          scheduled_end_time: endStr
        } as any);
      } else {
        await tasksService.updateTask(id, {
          scheduledDate: dateStr,
          scheduledStartTime: startStr,
          scheduledEndTime: endStr
        });
      }

      await loadTasks();
      await loadSchedule();
    } catch (err) {
      console.error('Failed to handle task drop:', err);
    }
  };

  const selectedUserInfo = getSelectedUser();

  const getDiffFromMonday = (currentDay: number, targetDay: number) => {
    const cur = currentDay === 0 ? 7 : currentDay;
    const target = targetDay === 0 ? 7 : targetDay;
    return target - cur;
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.05
      }
    }
  };
  
  const itemVariants = {
    hidden: { opacity: 0, y: 10 },
    show: { opacity: 1, y: 0 }
  };

  return (
    <>
      <div className="flex flex-col lg:flex-row gap-5 w-full font-sans text-text-primary">
        {/* Mobile Teammate Selector Pill / Bar */}
        <div className="block lg:hidden bg-surface-card border border-border-subtle rounded-xl p-3 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-accent-blue/20 flex items-center justify-center text-xs font-bold text-accent-blue flex-shrink-0 overflow-hidden">
                {selectedUserInfo?.profile_picture ? (
                  <img src={selectedUserInfo.profile_picture} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span>{selectedUserInfo?.full_name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'U'}</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-text-primary truncate">{selectedUserInfo?.full_name || 'Team'}</p>
                <p className="text-[10px] text-text-muted capitalize">{isOwnSchedule ? 'Your Schedule' : selectedUserInfo?.role || 'Member'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileTeamListOpen(!mobileTeamListOpen)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-background-secondary hover:bg-surface-hover border border-border-subtle rounded-lg text-xs font-bold text-text-secondary cursor-pointer shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-accent-blue" />
              <span>{mobileTeamListOpen ? 'Close' : 'Switch Team'}</span>
              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", mobileTeamListOpen && "rotate-180")} />
            </button>
          </div>

          {/* Expandable Teammates list on mobile */}
          {mobileTeamListOpen && (
            <div className="mt-3 pt-3 border-t border-border-subtle/60 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  type="text"
                  placeholder="Search teammates..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full h-8 bg-background-primary border border-border-subtle rounded-lg pl-8 pr-3 text-xs text-text-primary outline-none"
                />
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1 p-1">
                {filteredTeammates.map(user => (
                  <button
                    key={user.id}
                    onClick={() => {
                      setSelectedUserId(user.id);
                      setMobileTeamListOpen(false);
                    }}
                    className={cn(
                      "w-full p-2 flex items-center gap-2.5 rounded-lg text-left text-xs transition-colors",
                      selectedUserId === user.id ? "bg-accent-blue/15 text-accent-blue font-bold" : "hover:bg-surface-hover text-text-primary"
                    )}
                  >
                    <div className="w-6 h-6 rounded-full bg-accent-blue/20 flex items-center justify-center text-[10px] font-bold shrink-0 overflow-hidden">
                      {user.profile_picture ? (
                        <img src={user.profile_picture} alt="" className="w-full h-full object-cover" />
                      ) : (
                        user.full_name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <span className="truncate flex-1">{user.full_name}</span>
                    {user.id === currentUserId && <span className="text-[9px] bg-accent-blue/10 text-accent-blue px-1.5 py-0.5 rounded">You</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Teammate Sidebar (Desktop) */}
        <div className="hidden lg:flex w-72 shrink-0 bg-surface-card border border-border-subtle rounded-xl shadow-sm flex-col overflow-hidden">
        <div className="p-5 border-b border-border-subtle bg-background-secondary/50">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-accent-blue" /> Team
            </h3>
            <div className="flex items-center gap-1.5 flex-wrap">
              {selectedUserInfo?.google_connected && isOwnSchedule && (
                <button
                  onClick={handleDisconnectGoogle}
                  className="text-[10px] text-accent-red hover:text-accent-red/80 flex items-center gap-1 font-medium bg-accent-red/10 px-2 py-0.5 rounded transition-colors"
                  title="Disconnect Google Calendar"
                >
                  <Unlink className="w-3 h-3" /> Disconnect Google
                </button>
              )}
              {selectedUserInfo?.outlook_connected && isOwnSchedule && (
                <button
                  onClick={handleDisconnectOutlook}
                  className="text-[10px] text-accent-red hover:text-accent-red/80 flex items-center gap-1 font-medium bg-accent-red/10 px-2 py-0.5 rounded transition-colors"
                  title="Disconnect Outlook Calendar"
                >
                  <Unlink className="w-3 h-3" /> Disconnect Outlook
                </button>
              )}
            </div>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              placeholder="Search teammates..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full h-9 bg-background-primary/80 backdrop-blur border border-border-subtle rounded-lg pl-9 pr-3 text-xs text-text-primary focus:border-accent-blue outline-none transition-all shadow-sm focus:shadow-md"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          <AnimatePresence>
            {filteredTeammates.map((user, idx) => (
              <motion.button
                key={user.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.03 }}
                onClick={() => setSelectedUserId(user.id)}
                className={cn(
                  "w-full p-2 flex items-center gap-3 rounded-lg text-left transition-all duration-200 border border-transparent group",
                  selectedUserId === user.id
                    ? "bg-accent-blue/10 border-accent-blue/30 shadow-sm"
                    : "hover:bg-surface-hover hover:border-border-subtle"
                )}
              >
                <div className="w-9 h-9 rounded-full bg-accent-blue/20 flex items-center justify-center text-xs font-bold text-accent-blue flex-shrink-0 overflow-hidden shadow-sm relative">
                  {user.profile_picture ? (
                    <img 
                      src={user.profile_picture} 
                      alt={user.full_name} 
                      className="w-full h-full object-cover" 
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                      }}
                    />
                  ) : null}
                  <span className={user.profile_picture ? "hidden" : ""}>
                    {user.full_name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                  {user.id === currentUserId && (
                    <div className="absolute inset-0 border-2 border-accent-blue rounded-full"></div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={cn(
                    "text-xs font-semibold truncate transition-colors",
                    selectedUserId === user.id ? "text-accent-blue" : "text-text-primary group-hover:text-text-primary"
                  )}>
                    {user.full_name}
                  </p>
                  <p className="text-[10px] text-text-muted truncate capitalize">{user.role || 'Member'}</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {String(user.id) !== String(userProfile?.id) && (
                    <a href={`/team-chat?createDirectChat=${user.id}`} onClick={(e) => e.stopPropagation()} className="bg-white/10 hover:bg-white/30 p-1.5 rounded-full text-text-secondary hover:text-accent-blue transition-colors group-hover:opacity-100 opacity-0" title="Direct Message">
                      <MessageCircle className="w-3 h-3" />
                    </a>
                  )}
                  {user.google_connected && (
                    <span title="Google Calendar connected" className="bg-white/10 p-1 rounded-full">
                      <Globe className="w-3 h-3 text-[#4285F4]" />
                    </span>
                  )}
                  {user.outlook_connected && (
                    <span title="Outlook Calendar connected" className="bg-white/10 p-1 rounded-full">
                      <Calendar className="w-3 h-3 text-[#0078D4]" />
                    </span>
                  )}
                </div>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>

        {/* Outlook Calendar Section */}
        {isOwnSchedule && (
          selectedUserInfo?.outlook_connected ? (
            <div className="p-3 border-t border-border-subtle bg-[#0078D4]/10 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Calendar className="w-4 h-4 text-[#0078D4] flex-shrink-0" />
                <div className="truncate">
                  <p className="text-xs font-semibold text-text-primary">Outlook Connected</p>
                  <p className="text-[10px] text-text-muted">Calendar synced</p>
                </div>
              </div>
              <button
                onClick={handleDisconnectOutlook}
                className="text-[11px] font-medium text-accent-red hover:text-accent-red/80 flex items-center gap-1 px-2 py-1 rounded hover:bg-accent-red/10 transition-colors flex-shrink-0"
                title="Disconnect Outlook Calendar"
              >
                <Unlink className="w-3 h-3" /> Disconnect
              </button>
            </div>
          ) : (
            <div className="p-4 border-t border-border-subtle bg-background-secondary/80">
              <button
                onClick={handleConnectOutlook}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-[#0078D4] hover:bg-[#106EBE] text-white text-xs font-bold rounded-lg transition-all shadow-md hover:shadow-lg transform hover:-translate-y-0.5"
              >
                <Link2 className="w-3.5 h-3.5" /> Connect Outlook Calendar
              </button>
            </div>
          )
        )}

        {/* Google Calendar Section */}
        {isOwnSchedule && (
          selectedUserInfo?.google_connected ? (
            <div className="p-3 border-t border-border-subtle bg-[#4285F4]/10 flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Globe className="w-4 h-4 text-[#4285F4] flex-shrink-0" />
                <div className="truncate">
                  <p className="text-xs font-semibold text-text-primary">Google Connected</p>
                  <p className="text-[10px] text-text-muted">Calendar synced</p>
                </div>
              </div>
              <button
                onClick={handleDisconnectGoogle}
                className="text-[11px] font-medium text-accent-red hover:text-accent-red/80 flex items-center gap-1 px-2 py-1 rounded hover:bg-accent-red/10 transition-colors flex-shrink-0"
                title="Disconnect Google Calendar"
              >
                <Unlink className="w-3 h-3" /> Disconnect
              </button>
            </div>
          ) : (
            <div className="p-4 border-t border-border-subtle bg-background-secondary/80">
              <button
                onClick={handleConnectGoogle}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-[#4285F4] hover:bg-[#3367D6] text-white text-xs font-bold rounded-lg transition-all shadow-md hover:shadow-lg transform hover:-translate-y-0.5"
              >
                <Link2 className="w-3.5 h-3.5" /> Connect Google Calendar
              </button>
            </div>
          )
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col gap-6 relative">
        {/* Background ambient light */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-accent-blue/5 rounded-full blur-3xl pointer-events-none transform translate-x-1/2 -translate-y-1/2"></div>
        
        {scheduleEvents.some(e => e.source === 'google_error') && (
          <div className="bg-accent-red/10 border border-accent-red/30 p-4 rounded-xl shadow-sm flex items-center gap-3 z-10 relative">
            <AlertCircle className="w-5 h-5 text-accent-red flex-shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-accent-red tracking-tight">Google Calendar Disconnected</h4>
              <p className="text-xs text-text-secondary mt-0.5">Your Google Calendar connection expired or was revoked. Please reconnect to sync your events.</p>
            </div>
          </div>
        )}
        
        {/* Header */}
        <div className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 z-10">
          <div>
            <h2 className="text-xl font-extrabold flex items-center gap-2 text-text-primary tracking-tight">
              {selectedUserInfo?.full_name || 'Team'}&apos;s Workspace
              {isOwnSchedule && <span className="text-[10px] bg-accent-blue/20 text-accent-blue px-2.5 py-1 rounded-full font-bold shadow-sm uppercase tracking-wider">Your Schedule</span>}
              {!isOwnSchedule && <span title="Read-only view"><Lock className="w-4 h-4 text-text-muted" /></span>}
            </h2>
            <p className="text-xs text-text-secondary mt-1 flex items-center gap-1.5">
              {(selectedUserInfo?.google_connected || selectedUserInfo?.outlook_connected) ? (
                <CheckCircle2 className="w-3 h-3 text-accent-green" />
              ) : (
                <AlertCircle className="w-3 h-3 text-text-muted" />
              )}
              {(() => {
                const connected: string[] = [];
                if (selectedUserInfo?.google_connected) connected.push('Google Calendar');
                if (selectedUserInfo?.outlook_connected) connected.push('Outlook Calendar');
                if (connected.length > 0) {
                  return `Synced with ${connected.join(' & ')} + Nurofin`;
                }
                return 'Nurofin schedule only (no external calendars connected)';
              })()}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {activeTab === 'tasks' ? (
              (isAdmin || isOwnSchedule) && (
                <button 
                  onClick={() => setNewTaskOpen(!newTaskOpen)}
                  className="h-8 px-3 rounded flex items-center gap-1.5 bg-accent-purple text-white text-xs font-semibold hover:bg-accent-purple/90 transition-colors shadow-sm"
                >
                  <Briefcase className="w-4 h-4" /> Assign Task
                </button>
              )
            ) : (
              isOwnSchedule && (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setNewEventOpen(!newEventOpen)}
                  className="flex items-center gap-2 px-4 py-2 bg-accent-blue hover:bg-accent-blue-hover text-white text-xs font-bold rounded-lg shadow-md hover:shadow-lg transition-all"
                >
                  <Plus className="w-4 h-4" /> Add Event
                </motion.button>
              )
            )}
          </div>
        </div>

        {/* Add Event Form */}
        <AnimatePresence>
          {newEventOpen && isOwnSchedule && activeTab !== 'tasks' && (
            <motion.form 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              onSubmit={handleAddEvent} 
              className="bg-surface-card border-b border-border-subtle p-5 grid grid-cols-1 sm:grid-cols-6 gap-4 items-start text-xs shadow-inner overflow-hidden z-0"
            >
              {conflictData && (
                <div className="sm:col-span-6 bg-accent-red/10 border border-accent-red/30 rounded-lg p-3 mb-2">
                  <div className="flex items-start gap-2 text-accent-red mb-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    <p className="font-semibold text-xs leading-relaxed">{conflictData.message}</p>
                  </div>
                  {conflictData.alternative_times && conflictData.alternative_times.length > 0 && (
                    <div className="space-y-1.5 mt-2 pl-6">
                      <p className="text-[10px] font-bold text-text-secondary uppercase">Suggested Alternative Times:</p>
                      <div className="flex flex-wrap gap-2">
                        {conflictData.alternative_times.map((alt: any, idx: number) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setNewEventStartDate(alt.date);
                              setNewEventStartTime(alt.start_time);
                              setConflictData(null);
                            }}
                            className="px-2 py-1 bg-background-primary border border-border-subtle hover:border-accent-blue rounded text-xs transition-colors"
                          >
                            {alt.date} at {alt.start_time}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Event Title</label>
                <input
                  type="text"
                  placeholder="e.g. AWS Billing Review"
                  value={newEventTitle}
                  onChange={e => setNewEventTitle(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue focus:ring-1 focus:ring-accent-blue transition-all"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-1">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Start Date</label>
                <input
                  type="date"
                  value={newEventStartDate}
                  onChange={e => {
                    setNewEventStartDate(e.target.value);
                    if (!newEventEndDate || newEventEndDate < e.target.value) {
                      setNewEventEndDate(e.target.value);
                    }
                  }}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-1">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">End Date</label>
                <input
                  type="date"
                  value={newEventEndDate}
                  onChange={e => setNewEventEndDate(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-1">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Start Time</label>
                <select
                  value={newEventStartTime}
                  onChange={e => setNewEventStartTime(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                >
                  {timeOptions.map(opt => (
                    <option key={`ev-start-${opt.value}`} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-1">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">End Time</label>
                <select
                  value={newEventEndTime}
                  onChange={e => setNewEventEndTime(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                >
                  {timeOptions.map(opt => (
                    <option key={`ev-end-${opt.value}`} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Event Type</label>
                <select
                  value={newEventType}
                  onChange={e => {
                    const val = e.target.value;
                    setNewEventType(val);
                    if (val === "meeting") setShowParticipants(true);
                  }}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                >
                  <option value="meeting">Meeting</option>
                  <option value="reminder">Reminder</option>
                  <option value="event">Event</option>
                  <option value="task">Task</option>
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Project</label>
                <select
                  value={newEventProjectId}
                  onChange={e => {
                    setNewEventProjectId(e.target.value);
                    setNewEventTaskId('none');
                  }}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                >
                  <option value="none">None</option>
                  {projects.map((p: any) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Related Task</label>
                <select
                  value={newEventTaskId}
                  onChange={e => setNewEventTaskId(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                >
                  <option value="none">None (No related task)</option>
                  {hierarchicalRelatedTasks.map((t) => (
                    <option key={t.id} value={t.id} className={t.depth === 0 ? "font-bold text-text-primary" : t.depth === 1 ? "font-medium text-text-secondary" : "italic text-text-muted"}>
                      {t.displayTitle}
                    </option>
                  ))}
                </select>
              </div>

              {/* REPEAT / RECURRENCE (Google Meet Style) */}
              <div className="space-y-2.5 sm:col-span-6 bg-background-secondary/60 border border-border-subtle p-3.5 rounded-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5 text-accent-blue" />
                    <span>Repeat Schedule (Google Meet Style)</span>
                  </label>
                  <select
                    value={newEventRecurrence}
                    onChange={e => setNewEventRecurrence(e.target.value as any)}
                    className="px-2.5 py-1.5 bg-background-primary border border-border-subtle rounded-lg text-xs text-text-primary outline-none focus:border-accent-blue cursor-pointer"
                  >
                    <option value="none">Does not repeat</option>
                    <option value="daily">Daily (Every day)</option>
                    <option value="weekdays">Every weekday (Monday to Friday)</option>
                    <option value="weekly">Weekly on this day</option>
                    <option value="custom">Custom particular days...</option>
                  </select>
                </div>

                {newEventRecurrence === 'custom' && (
                  <div className="space-y-1.5 pt-2 border-t border-border-subtle/50">
                    <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider block">
                      Select Days of the Week:
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { key: 'mon', label: 'Mon' },
                        { key: 'tue', label: 'Tue' },
                        { key: 'wed', label: 'Wed' },
                        { key: 'thu', label: 'Thu' },
                        { key: 'fri', label: 'Fri' },
                        { key: 'sat', label: 'Sat' },
                        { key: 'sun', label: 'Sun' },
                      ].map(d => {
                        const isSelected = newEventDays.includes(d.key);
                        return (
                          <button
                            key={d.key}
                            type="button"
                            onClick={() => {
                              setNewEventDays(prev => 
                                isSelected ? prev.filter(k => k !== d.key) : [...prev, d.key]
                              );
                            }}
                            className={cn(
                              'w-9 h-7 rounded-lg text-xs font-semibold transition-all cursor-pointer border text-center',
                              isSelected
                                ? 'bg-accent-blue text-white border-accent-blue shadow-2xs font-bold'
                                : 'bg-background-primary border-border-subtle text-text-secondary hover:text-text-primary'
                            )}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {newEventRecurrence !== 'none' && (
                  <div className="flex items-center justify-between pt-2 border-t border-border-subtle/40 text-xs">
                    <span className="text-[11px] text-text-secondary font-medium">Repeat for:</span>
                    <select
                      value={newEventRepeatWeeks}
                      onChange={e => setNewEventRepeatWeeks(Number(e.target.value))}
                      className="px-2 py-1 bg-background-primary border border-border-subtle rounded-md text-[11px] text-text-primary outline-none cursor-pointer"
                    >
                      <option value={1}>1 week</option>
                      <option value={2}>2 weeks (Recommended)</option>
                      <option value={4}>4 weeks (1 Month)</option>
                      <option value={8}>8 weeks (2 Months)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-6">
                <button type="button" onClick={() => setShowParticipants(!showParticipants)} className="flex items-center gap-2 text-[10px] text-text-secondary font-bold uppercase tracking-wider hover:text-text-primary transition-colors">
                  {newEventType === "meeting" ? "Participants (Required for Meetings) *" : "Participants (Optional)"}
                  {showParticipants ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <AnimatePresence>
                  {showParticipants && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex flex-wrap gap-2 overflow-hidden pt-2">
                        {teammates.filter(tm => tm.id !== currentUserId).map(tm => {
                           const isSelected = newEventParticipants.includes(tm.id);
                           return (
                              <button
                                key={tm.id}
                                type="button"
                                onClick={() => {
                                   if (isSelected) {
                                      setNewEventParticipants(newEventParticipants.filter(id => id !== tm.id));
                                   } else {
                                      setNewEventParticipants([...newEventParticipants, tm.id]);
                                   }
                                }}
                                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${isSelected ? 'bg-accent-blue text-white' : 'bg-background-secondary text-text-secondary hover:bg-surface-hover border border-border-subtle'}`}
                              >
                                 {tm.email}
                              </button>
                           )
                        })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <div className="flex gap-2 justify-end h-10 items-center sm:col-span-6 mt-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setNewEventOpen(false)}
                  className="px-4 h-10 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-lg font-bold transition-all"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="px-6 h-10 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg shadow-md transition-all transform hover:-translate-y-0.5"
                >
                  Save Event
                </button>
              </div>
            </motion.form>
          )}
          
          {/* Add Task Form (Admin Only) */}
          {newTaskOpen && activeTab === 'tasks' && isAdmin && (
            <motion.form 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              onSubmit={handleAddTask} 
              className="bg-surface-card border-b border-border-subtle p-5 grid grid-cols-1 sm:grid-cols-6 gap-4 items-start text-xs shadow-inner overflow-hidden z-0"
            >
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Task Title</label>
                <input
                  type="text"
                  placeholder="e.g. Prepare Q3 Report"
                  value={newTaskTitle}
                  onChange={e => setNewTaskTitle(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-purple focus:ring-1 focus:ring-accent-purple transition-all"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Description</label>
                <input
                  type="text"
                  placeholder="Optional details..."
                  value={newTaskDescription}
                  onChange={e => setNewTaskDescription(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-purple transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Priority</label>
                <select
                  value={newTaskPriority}
                  onChange={e => setNewTaskPriority(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-purple transition-all"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Start Date</label>
                <input
                  type="date"
                  value={newTaskStartDate}
                  onChange={e => {
                    setNewTaskStartDate(e.target.value);
                    if (!newTaskDueDate || newTaskDueDate < e.target.value) {
                      setNewTaskDueDate(e.target.value);
                    }
                  }}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-purple transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Due Date</label>
                <input
                  type="date"
                  value={newTaskDueDate}
                  onChange={e => setNewTaskDueDate(e.target.value)}
                  className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-purple transition-all"
                />
              </div>
              <div className="flex gap-2 justify-end h-10 items-center sm:col-span-6 mt-2 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setNewTaskOpen(false)}
                  className="px-4 h-10 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-lg font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 h-10 bg-accent-purple hover:bg-accent-purple-light text-white font-bold rounded-lg shadow-md transition-all transform hover:-translate-y-0.5 flex items-center gap-2"
                >
                  <Briefcase className="w-4 h-4" /> Assign Task
                </button>
              </div>
            </motion.form>
          )}

          {/* Unscheduled Tasks Modal */}
          {unscheduledSlotOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -20 }}
                className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-xl w-full max-w-lg flex flex-col gap-5 relative z-[60]"
              >
                <h3 className="text-lg font-bold text-text-primary flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-accent-blue" /> Schedule Task ({unscheduledSlotHour != null ? `${unscheduledSlotHour % 12 === 0 ? 12 : unscheduledSlotHour % 12}:00 ${unscheduledSlotHour >= 12 ? 'PM' : 'AM'}` : ''})
                </h3>
                <p className="text-xs text-text-secondary">Select an unscheduled task to assign it to this time slot.</p>
                
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-2">
                  {tasks.filter(t => !t.scheduledDate && t.status !== 'completed' && t.status !== 'done').length === 0 ? (
                    <div className="text-center py-6 text-text-muted text-xs italic">
                      No unscheduled tasks available.
                    </div>
                  ) : (
                    tasks.filter(t => !t.scheduledDate && t.status !== 'completed' && t.status !== 'done').map(t => (
                      <div 
                        key={t.id}
                        onClick={async () => {
                          const dateStr = formatDateStr(selectedDate);
                          const startHour = unscheduledSlotHour || 0;
                          const endHour = startHour + 1;
                          const startStr = `${startHour.toString().padStart(2, '0')}:00`;
                          const endStr = `${endHour.toString().padStart(2, '0')}:00`;
                          
                          try {
                            if (t.source === 'issue') {
                              await issuesService.updateIssue(Number(t.id), {
                                scheduled_date: dateStr,
                                scheduled_start_time: startStr,
                                scheduled_end_time: endStr
                              } as any);
                            } else {
                              await tasksService.updateTask(t.id, {
                                scheduledDate: dateStr,
                                scheduledStartTime: startStr,
                                scheduledEndTime: endStr
                              });
                            }
                            setUnscheduledSlotOpen(false);
                            loadTasks();
                            loadSchedule();
                          } catch (err) {
                            console.error("Failed to quick-schedule task:", err);
                          }
                        }}
                        className="p-3 border border-border-subtle hover:border-accent-blue/50 bg-background-primary/50 hover:bg-accent-blue/5 rounded-lg cursor-pointer transition-all flex flex-col gap-1"
                      >
                        <div className="text-xs font-bold text-text-primary">{t.title}</div>
                        <div className="text-[10px] text-text-secondary flex gap-3">
                          <span className={t.priority === 'high' || t.priority === 'critical' ? 'text-accent-red font-semibold' : ''}>
                            Priority: {t.priority}
                          </span>
                          {t.is_issue && <span className="text-accent-orange font-semibold">Issue</span>}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                
                <div className="flex gap-2 justify-end h-10 items-center mt-2 border-t border-border-subtle pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setUnscheduledSlotOpen(false);
                      setUnscheduledSlotHour(null);
                    }}
                    className="px-4 h-10 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-lg font-bold transition-all text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {hiddenPushedTasks.length > 0 && (
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-xs normal-case">
            <span className="text-text-secondary">
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                {hiddenPushedTasks.length} pushed task{hiddenPushedTasks.length === 1 ? '' : 's'}
              </span>{' '}
              from earlier days {hiddenPushedTasks.length === 1 ? 'is' : 'are'} queued in <strong>Flexible / No Fixed Time Slot</strong> below until dragged to a time slot or planned.
            </span>
            {!viewTeamSchedule && (
              <a
                href="/dashboard?plan=1"
                className="shrink-0 px-3 py-1 rounded-lg bg-accent-blue hover:bg-accent-blue-hover text-white font-semibold"
              >
                Plan them in Plan My Day
              </a>
            )}
          </div>
        )}

        {/* Views */}
        <div className="flex flex-col relative z-0">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <TabsList className="bg-surface-card p-1 rounded-lg shadow-sm border border-border-subtle flex flex-nowrap overflow-x-auto scrollbar-none w-full sm:w-auto">
                <TabsTrigger value="day" className="rounded-md px-3 sm:px-4 py-1.5 data-[state=active]:bg-background-primary data-[state=active]:shadow-sm transition-all text-xs font-bold shrink-0">Daily</TabsTrigger>
                <TabsTrigger value="week" className="rounded-md px-3 sm:px-4 py-1.5 data-[state=active]:bg-background-primary data-[state=active]:shadow-sm transition-all text-xs font-bold shrink-0">Weekly</TabsTrigger>
                <TabsTrigger value="month" className="rounded-md px-3 sm:px-4 py-1.5 data-[state=active]:bg-background-primary data-[state=active]:shadow-sm transition-all text-xs font-bold shrink-0">Monthly</TabsTrigger>
                <TabsTrigger value="tasks" className="rounded-md px-3 sm:px-4 py-1.5 data-[state=active]:bg-background-primary data-[state=active]:shadow-sm transition-all text-xs font-bold flex items-center gap-1.5 shrink-0">
                  Tasks <span className="bg-accent-purple/20 text-accent-purple text-[9px] px-1.5 py-0.5 rounded-full leading-none">{tasks.length}</span>
                </TabsTrigger>
              </TabsList>
              
              <div className="flex items-center gap-2 w-full sm:w-auto">
                {activeTab === 'week' && (
                  <div className="flex items-center justify-between sm:justify-start bg-background-secondary rounded-lg border border-border-subtle p-1 shadow-sm w-full sm:w-auto">
                    <button onClick={() => navigateWeek(-1)} className="p-1.5 hover:bg-surface-hover rounded-md transition-colors cursor-pointer shrink-0">
                      <ChevronLeft className="w-4 h-4 text-text-primary" />
                    </button>
                    <span className="text-xs font-bold text-text-primary min-w-[150px] sm:min-w-[190px] text-center tracking-wide flex-1 sm:flex-initial">
                      {new Date(getWeekStart(selectedDate)).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})} - {new Date(getWeekEnd(selectedDate)).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'})}
                    </span>
                    <button onClick={() => navigateWeek(1)} className="p-1.5 hover:bg-surface-hover rounded-md transition-colors cursor-pointer shrink-0">
                      <ChevronRight className="w-4 h-4 text-text-primary" />
                    </button>
                  </div>
                )}
                {activeTab === 'month' && (
                  <div className="flex items-center justify-between sm:justify-start bg-background-secondary rounded-lg border border-border-subtle p-1 shadow-sm w-full sm:w-auto">
                    <button onClick={() => navigateMonth(-1)} className="p-1.5 hover:bg-surface-hover rounded-md transition-colors cursor-pointer shrink-0">
                      <ChevronLeft className="w-4 h-4 text-text-primary" />
                    </button>
                    <span className="text-xs font-bold text-text-primary min-w-[120px] sm:min-w-[150px] text-center tracking-wide flex-1 sm:flex-initial">
                      {currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                    </span>
                    <button onClick={() => navigateMonth(1)} className="p-1.5 hover:bg-surface-hover rounded-md transition-colors cursor-pointer shrink-0">
                      <ChevronRight className="w-4 h-4 text-text-primary" />
                    </button>
                  </div>
                )}
                {activeTab === 'day' && (
                  <div className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-2 bg-background-secondary px-2 py-1 rounded-lg border border-border-subtle shadow-sm w-full sm:w-auto">
                    <button 
                      onClick={() => {
                        const newDate = new Date(selectedDate);
                        newDate.setDate(newDate.getDate() - 1);
                        setSelectedDate(newDate);
                      }}
                      className="p-1 hover:bg-surface-hover rounded-md transition-colors cursor-pointer shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4 text-text-primary" />
                    </button>
                    <span className="text-xs sm:text-sm font-extrabold text-text-primary tracking-wide px-1 truncate text-center flex-1">
                      <span className="sm:hidden">{selectedDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                      <span className="hidden sm:inline">{selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
                      {formatDateStr(selectedDate) === todayStr && <span className="ml-1.5 text-[9px] sm:text-[10px] bg-accent-blue/10 text-accent-blue px-1.5 py-0.5 rounded uppercase font-bold">Today</span>}
                    </span>
                    <button 
                      onClick={() => {
                        const newDate = new Date(selectedDate);
                        newDate.setDate(newDate.getDate() + 1);
                        setSelectedDate(newDate);
                      }}
                      className="p-1 hover:bg-surface-hover rounded-md transition-colors cursor-pointer shrink-0"
                    >
                      <ChevronRight className="w-4 h-4 text-text-primary" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Period Summary Bar (Finished vs Still Left + Team Toggle across Daily/Weekly/Monthly) */}
            {activeTab !== 'tasks' && (() => {
              const periodDates: string[] =
                activeTab === 'day'
                  ? [formatDateStr(selectedDate)]
                  : activeTab === 'week'
                    ? weekDayNums.map(dayNum => {
                        const dd = new Date(selectedDate);
                        const diff = getDiffFromMonday(dd.getDay(), dayNum);
                        dd.setDate(dd.getDate() + diff);
                        return formatDateStr(dd);
                      })
                    : getDaysInMonth(currentMonth)
                        .filter(d => d.getMonth() === currentMonth.getMonth())
                        .map(formatDateStr);
              const stats = getPeriodStats(periodDates);
              const periodLabel = activeTab === 'day' ? 'Selected Day' : activeTab === 'week' ? 'This Week' : 'This Month';
              return (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-surface-card border border-border-subtle rounded-xl shadow-xs">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-text-secondary uppercase tracking-wider text-[10.5px]">{periodLabel}:</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-background-primary border border-border-subtle font-bold text-text-primary">
                      {stats.total} Tasks
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 font-bold text-emerald-600 dark:text-emerald-400">
                      ✓ {stats.finished} Finished
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 font-bold text-amber-600 dark:text-amber-400">
                      ⏳ {stats.left} Still Left
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/25 font-bold text-purple-600 dark:text-purple-400">
                      {stats.meetings} Events/Meetings
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center bg-background-primary border border-border-subtle rounded-lg p-0.5 text-[11px]">
                      {([
                        ['all', 'All'],
                        ['open', 'Still Left'],
                        ['completed', 'Finished'],
                      ] as const).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setCalendarStatusFilter(k)}
                          className={cn(
                            'px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors',
                            calendarStatusFilter === k ? 'bg-accent-blue text-white' : 'text-text-secondary hover:text-text-primary'
                          )}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewTeamSchedule(!viewTeamSchedule)}
                      className={cn(
                        'text-[10px] font-extrabold uppercase px-3 py-1.5 rounded-md border transition-all cursor-pointer',
                        viewTeamSchedule
                          ? 'bg-accent-blue text-white border-accent-blue hover:bg-accent-blue-hover'
                          : 'bg-background-secondary text-text-secondary hover:bg-surface-hover border-border-subtle'
                      )}
                    >
                      {viewTeamSchedule ? 'Viewing Team Schedule' : 'View Team Schedule'}
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Daily View */}
            <TabsContent value="day" className="mt-0">
              <div className="bg-surface-card border border-border-subtle rounded-xl p-3 sm:p-6 shadow-md space-y-4 sm:space-y-6">
                <h3 className="text-sm font-bold border-b border-border-subtle pb-4 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-accent-blue" /> Daily Timeline
                  </span>
                    <button 
                      onClick={() => setViewTeamSchedule(!viewTeamSchedule)}
                      className={`text-[10px] font-extrabold uppercase px-3 py-1.5 rounded-md shadow-sm border transition-all ${
                        viewTeamSchedule 
                        ? 'bg-accent-blue text-white border-accent-blue hover:bg-accent-blue-hover' 
                        : 'bg-background-secondary text-text-secondary hover:bg-surface-hover border-border-subtle'
                      }`}
                    >
                      {viewTeamSchedule ? 'Viewing Team Schedule' : 'View Team Schedule'}
                    </button>
                </h3>

                {overlapAlertMessage && (
                  <div className="flex items-center justify-between p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-600 dark:text-amber-400 text-xs font-semibold animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{overlapAlertMessage}</span>
                    </div>
                    <button 
                      type="button" 
                      onClick={() => setOverlapAlertMessage(null)}
                      className="p-1 hover:bg-amber-500/20 rounded-md transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {scheduleLoading ? (
                  <div className="flex flex-col items-center justify-center py-20 text-text-muted">
                    <div className="animate-spin w-8 h-8 border-4 border-accent-blue border-t-transparent rounded-full mb-4"></div>
                    <p className="text-sm font-medium animate-pulse">Loading schedule...</p>
                  </div>
                ) : (() => {
                  const currentDayStr = formatDateStr(selectedDate);
                  const todaysEvents = getEventsForDate(currentDayStr);

                  const formatAmPm = (hourNum: number) => {
                    const ampm = hourNum >= 12 ? 'PM' : 'AM';
                    let h = hourNum % 12;
                    if (h === 0) h = 12;
                    return `${h}:00 ${ampm}`;
                  };

                  const renderEventCard = (evt: any, idx: number, isCompact: boolean = false) => {
                      const isTask = evt.source === 'nurofin_task' || evt.source === 'issue' || evt.source === 'nurofin_issue';
                      const isDone = evt.status === 'completed' || evt.status === 'done';

                      // Soft, theme-aware surface with semantic left accent so PriorityBadge, CodeChip, and dates stay crisp
                      let bgColor = 'bg-background-primary/90';
                      let borderColor = 'border-border-subtle border-l-[3px] border-l-slate-400 hover:border-accent-blue/50';
                      const textColor = 'text-text-primary';
                      let userName = '';

                      if (evt.source !== 'google_calendar') {
                        if (isTask) {
                          if (evt.extended_time) {
                            bgColor = 'bg-rose-500/[0.06]';
                            borderColor = 'border-rose-500/25 border-l-[3px] border-l-rose-500 hover:border-rose-500/50';
                          } else if (isDone) {
                            bgColor = 'bg-emerald-500/[0.06]';
                            borderColor = 'border-emerald-500/25 border-l-[3px] border-l-emerald-500 hover:border-emerald-500/50';
                          } else if (evt.pushed_to_next_day) {
                            bgColor = 'bg-amber-500/[0.06]';
                            borderColor = 'border-amber-500/25 border-l-[3px] border-l-amber-500 hover:border-amber-500/50';
                          } else if (evt.status === 'in_progress') {
                            bgColor = 'bg-sky-500/[0.06]';
                            borderColor = 'border-sky-500/25 border-l-[3px] border-l-sky-500 hover:border-sky-500/50';
                          } else {
                            bgColor = 'bg-blue-500/[0.05]';
                            borderColor = 'border-blue-500/25 border-l-[3px] border-l-blue-500 hover:border-blue-500/50';
                          }
                          const assignedId = evt.assigned_to;
                          if (assignedId) {
                            const user = teammates.find(t => String(t.id) === String(assignedId));
                            if (user) userName = user.full_name;
                          }
                        } else {
                          const assignedId = evt.owner_id;
                          if (assignedId) {
                            const user = teammates.find(t => String(t.id) === String(assignedId));
                            if (user) {
                              userName = user.full_name;
                              const colorPalettes = [
                                { bg: 'bg-blue-500/[0.06]', border: 'border-blue-500/25 border-l-[3px] border-l-blue-500' },
                                { bg: 'bg-purple-500/[0.06]', border: 'border-purple-500/25 border-l-[3px] border-l-purple-500' },
                                { bg: 'bg-emerald-500/[0.06]', border: 'border-emerald-500/25 border-l-[3px] border-l-emerald-500' },
                                { bg: 'bg-rose-500/[0.06]', border: 'border-rose-500/25 border-l-[3px] border-l-rose-500' },
                              ];
                              const userIdx = teammates.findIndex(t => String(t.id) === String(assignedId));
                              const colorIdx = userIdx >= 0 ? userIdx % colorPalettes.length : 0;
                              bgColor = colorPalettes[colorIdx].bg;
                              borderColor = colorPalettes[colorIdx].border;
                            }
                          }
                        }
                      }

                    return (
                      <div 
                        key={idx} 
                        draggable={false}
                        className={`${bgColor} ${textColor} backdrop-blur ${isCompact ? 'p-2' : 'p-4'} rounded-xl border ${borderColor} hover:shadow-md transition-all flex flex-col ${isCompact ? '' : 'sm:flex-row sm:items-center'} justify-between ${isCompact ? 'gap-1.5' : 'gap-4'} group ${isTask || evt.source === 'google_calendar' || evt.source === 'nurofin' ? 'cursor-pointer' : ''}`}
                        onClick={() => {
                          if (isTask) {
                            const fullTask = allTasks.find(t => String(t.id) === String(evt.id));
                            if (fullTask) {
                                setSelectedTaskDetails(fullTask);
                                setTaskDetailsOpen(true);
                            }
                          } else if (evt.source === 'google_calendar') {
                            const meetLink = evt.hangout_link || evt.hangoutLink;
                            const eventLink = evt.event_link || evt.htmlLink || evt.url;
                            if (meetLink) window.open(meetLink, '_blank');
                            else if (eventLink) window.open(eventLink, '_blank');
                            else window.location.href = '/meetings';
                          } else if (evt.source === 'nurofin') {
                            window.location.href = '/meetings';
                          }
                        }}
                      >
                        <div className={cn('min-w-0 flex-1', isCompact ? 'space-y-1.5' : 'space-y-1')}>
                          {isCompact ? (
                            <>
                              {(evt.ceoPriority || evt.objectiveCode || !isTask) && (
                                <div className="flex items-center gap-1 flex-wrap">
                                  {!isTask && getEventIcon(evt.source, evt.type)}
                                  {evt.ceoPriority && <PriorityBadge p={evt.ceoPriority} />}
                                  {evt.objectiveCode && <CodeChip code={evt.objectiveCode} size="xs" />}
                                </div>
                              )}
                              <h4 className={cn("text-[11px] font-semibold leading-snug line-clamp-2 text-text-primary", isDone && "line-through text-text-secondary")}>
                                {evt.cleanTitle || evt.title}
                              </h4>
                              {(evt.projectName || evt.extended_time || evt.pushed_to_next_day) && (
                                <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                                  {evt.projectName && (
                                    <span className="px-1.5 py-0.5 rounded bg-background-secondary text-text-secondary border border-border-subtle/80 font-semibold truncate max-w-[120px]">
                                      {evt.projectName}
                                    </span>
                                  )}
                                  {evt.extended_time && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-semibold uppercase tracking-wide">
                                      +{evt.extended_time}h Ext
                                    </span>
                                  )}
                                  {evt.pushed_to_next_day && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 font-semibold">
                                      {formatPushedRange(evt.pushed_from_date, evt.pushed_to_date || evt.date)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              <h4 className="font-bold text-sm flex items-center gap-1.5 leading-tight flex-wrap">
                                {getEventIcon(evt.source, evt.type)}
                                {evt.ceoPriority && <PriorityBadge p={evt.ceoPriority} />}
                                {evt.objectiveCode && <CodeChip code={evt.objectiveCode} size="xs" />}
                                <span className={cn("line-clamp-2", isDone && "line-through text-text-secondary")}>{evt.cleanTitle || evt.title}</span>
                              </h4>
                              {isTask && (evt.projectName || evt.objectiveTitle || evt.status) && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                                  {evt.projectName && (
                                    <span className="px-1.5 py-0.5 rounded font-semibold bg-accent-blue/10 text-accent-blue">
                                      {evt.projectName}
                                    </span>
                                  )}
                                  {evt.objectiveTitle && (
                                    <span className="text-text-secondary truncate max-w-[260px]" title={evt.objectiveTitle}>
                                      {evt.departmentCode ? `${evt.departmentCode} · ` : ''}{evt.objectiveTitle}
                                    </span>
                                  )}
                                  <span className={cn(
                                    'px-1.5 py-0.5 rounded font-bold uppercase text-[9px]',
                                    isDone
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  )}>
                                    {isDone ? 'Finished' : 'Still Left'}
                                  </span>
                                </div>
                              )}
                              {evt.extended_time && (
                                <p className="text-[9px] font-bold px-1.5 py-0.5 rounded w-fit uppercase tracking-wider mt-1 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                  + {evt.extended_time}h Extended
                                </p>
                              )}
                              {evt.pushed_to_next_day && (
                                <p className="text-[9px] font-bold px-1.5 py-0.5 rounded w-fit tracking-wider mt-1 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                  {formatPushedRange(evt.pushed_from_date, evt.pushed_to_date || evt.date)}
                                </p>
                              )}
                              {userName && <p className="text-[10px] opacity-80 font-bold uppercase tracking-wider">{userName}</p>}
                            </>
                          )}
                          {(evt.start_time || evt.time) && (
                            <p className={cn("font-medium flex items-center gap-1 text-text-muted", isCompact ? 'text-[9.5px]' : 'text-[11px] mt-1')}>
                              <Clock className="w-3 h-3 shrink-0" />
                              {evt.start_time || evt.time} {evt.end_time ? `- ${evt.end_time}` : ''}
                            </p>
                          )}
                          {!evt.start_time && evt.source === 'google_calendar' && evt.start && evt.end && (
                            <p className={cn("font-medium flex items-center gap-1 text-text-muted", isCompact ? 'text-[9.5px]' : 'text-[11px] mt-1')}>
                              <Clock className="w-3 h-3 shrink-0" />
                              {new Date(evt.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - 
{new Date(evt.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          )}
                        </div>
                        {isCompact && evt.source === 'nurofin_task' && (isOwnSchedule || isAdmin) && evt.id && evt.status !== 'completed' && evt.status !== 'done' && (
                          <div
                            className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={(e) => handleCompleteTask(e, evt.id)}
                              className="p-1 hover:bg-accent-green/15 text-text-muted hover:text-accent-green rounded transition-colors"
                              title="Mark as Complete"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTaskId(String(evt.id));
                                const tomorrow = new Date();
                                tomorrow.setDate(tomorrow.getDate() + 1);
                                setTaskPushDate(tomorrow.toISOString().split('T')[0]);
                                setTaskPushOpen(true);
                              }}
                              className="text-[9px] font-bold text-accent-orange bg-accent-orange/10 hover:bg-accent-orange/20 px-1.5 py-0.5 rounded transition-colors"
                            >
                              Push
                            </button>
                          </div>
                        )}
                        {!isCompact && (
                          <div className="shrink-0 flex items-center gap-3">
                            <span className="text-[10px] font-bold text-text-muted bg-background-secondary/50 px-2 py-1 rounded-md uppercase tracking-wider">
                              {evt.source === 'google_calendar' ? 'Event' : evt.type}
                            </span>
                            {evt.source === 'nurofin_task' && (isOwnSchedule || isAdmin) && evt.id && evt.status !== 'completed' && (
                              <button 
                                onClick={(e) => handleCompleteTask(e, evt.id)}
                                className="p-1.5 hover:bg-accent-green/10 text-text-muted hover:text-accent-green rounded-md transition-colors"
                                title="Mark as Complete"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            {evt.source === 'nurofin_task' && (isOwnSchedule || isAdmin) && evt.id && evt.status !== 'completed' && evt.status !== 'done' && (
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTaskId(String(evt.id));
                                  const tomorrow = new Date();
                                  tomorrow.setDate(tomorrow.getDate() + 1);
                                  setTaskPushDate(tomorrow.toISOString().split('T')[0]);
                                  setTaskPushOpen(true);
                                }}
                                className="text-[9px] font-bold text-accent-orange bg-accent-orange/10 hover:bg-accent-orange/20 px-2 py-1 rounded transition-colors opacity-0 group-hover:opacity-100 transform translate-x-2 group-hover:translate-x-0"
                              >
                                Push
                              </button>
                            )}
                            {evt.source === 'nurofin' && (isOwnSchedule || isAdmin) && evt.id && (
                              <button onClick={() => handleDeleteEvent(evt.id)} className="text-text-muted hover:text-accent-orange transition-colors bg-surface-hover p-1.5 rounded-md opacity-0 group-hover:opacity-100 transform translate-x-2 group-hover:translate-x-0">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  };

                  if (viewTeamSchedule) {
                    return (
                      <div className="w-full max-h-[75vh] overflow-y-auto pb-4 relative border border-border-subtle rounded-xl">
                        <div className="w-full flex flex-col min-w-[800px]">
                          {/* Compact Status Legend + Header Row */}
                          <div className="sticky top-0 bg-surface-card z-10 border-b border-border-subtle pt-3 pb-2 mb-3">
                            <div className="flex flex-wrap items-center justify-end gap-3 px-4 pb-2 text-[10px] font-semibold text-text-secondary">
                              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> To Do</span>
                              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-500" /> In Progress</span>
                              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Pushed</span>
                              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Extended</span>
                              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Done</span>
                            </div>
                            <div className="grid" style={{ gridTemplateColumns: `4rem repeat(${teammates.length}, minmax(0, 1fr))` }}>
                              <div className="bg-surface-card"></div>
                              {teammates.map((tm, tmIdx) => {
                                 const headerColors = [
                                   { box: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25', dot: 'bg-blue-500' },
                                   { box: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25', dot: 'bg-purple-500' },
                                   { box: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25', dot: 'bg-amber-500' },
                                   { box: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25', dot: 'bg-emerald-500' },
                                   { box: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25', dot: 'bg-rose-500' },
                                 ];
                                 const pal = headerColors[tmIdx % headerColors.length];
                                 return (
                                   <div key={tm.id} className={cn('mx-1 p-2 rounded-lg border text-center text-xs font-bold uppercase tracking-wider truncate flex flex-col items-center justify-center gap-1', pal.box)}>
                                     <span className="inline-flex items-center gap-1.5">
                                       <span className={cn('w-2 h-2 rounded-full shrink-0', pal.dot)} />
                                       {tm.full_name.split(' ')[0]}
                                     </span>
                                     {String(tm.id) !== String(userProfile?.id) && (
                                       <a href={`/team-chat?createDirectChat=${tm.id}`} className="flex items-center gap-1 text-[9px] bg-background-primary/80 hover:bg-background-primary border border-current/20 px-2 py-0.5 rounded-full transition" title="Direct Message">
                                         <MessageCircle className="w-3 h-3" /> Chat
                                       </a>
                                     )}
                                   </div>
                                 );
                              })}
                            </div>
                          </div>
                          
                          {/* Hour Rows (Daily view displays scheduled slots only; no drag-and-drop) */}
                          {dailyHours.map((hourNum) => {
                            const hourEvents = todaysEvents.filter(e => {
                              const startH = getEventHour(e);
                              const endH = getEventEndHour(e);
                              if (startH === null) return false;
                              if (endH !== null && endH > startH) {
                                return (hourNum as number) >= startH && (hourNum as number) < endH;
                              }
                              return startH === hourNum;
                            });
                            return (
                              <div 
                                key={hourNum} 
                                className="grid border-b border-border-subtle/40 py-4 last:border-0 hover:bg-surface-hover/30 transition-colors p-1 rounded-lg"
                                style={{ gridTemplateColumns: `4rem repeat(${teammates.length}, minmax(0, 1fr))` }}
                              >
                                <div className="font-mono text-text-secondary font-bold text-sm pt-2 text-right pr-2">
                                  {formatAmPm(hourNum as number)}
                                </div>
                                {teammates.map(tm => {
                                   const tmEvents = hourEvents.filter(e => {
                                      const assignedId = e.source === 'nurofin_task' ? e.assigned_to : e.owner_id;
                                      return String(assignedId) === String(tm.id);
                                   });
                                   return (
                                     <div key={tm.id} className="px-0.5 space-y-1">
                                       {tmEvents.length > 0 ? (
                                          tmEvents.map((evt, idx) => renderEventCard(evt, idx, true))
                                       ) : (
                                          <div className="h-12 border border-dashed border-border-subtle/50 rounded-xl bg-background-secondary/10 flex items-center justify-center text-text-muted/30 text-[9px] font-medium opacity-0 hover:opacity-100 transition-opacity">Available</div>
                                       )}
                                     </div>
                                   );
                                })}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <motion.div 
                      variants={containerVariants}
                      initial="hidden"
                      animate="show"
                      className="space-y-5"
                    >
                          {dailyHours.map((hourNum) => {
                            const hourEvents = todaysEvents.filter(e => {
                              const startH = getEventHour(e);
                              const endH = getEventEndHour(e);
                              if (startH === null) return false;
                              if (endH !== null && endH > startH) {
                                return (hourNum as number) >= startH && (hourNum as number) < endH;
                              }
                              return startH === hourNum;
                            });

                            return (
                              <motion.div 
                                variants={itemVariants} 
                                key={hourNum} 
                                className="flex gap-2 sm:gap-5 items-start text-xs border-b border-border-subtle/40 pb-3 sm:pb-4 last:border-0 last:pb-0 p-1.5 sm:p-2 rounded-xl transition-all"
                              >
                                <span className="font-mono text-text-secondary font-bold text-xs sm:text-sm w-14 sm:w-16 pt-1.5 sm:pt-2 shrink-0">{formatAmPm(hourNum as number)}</span>
                                {hourEvents.length > 0 ? (
                                  <div className="flex-1 space-y-3">
                                    {hourEvents.map((evt, idx) => renderEventCard(evt, idx))}
                                  </div>
                                ) : (
                                  <div className="flex-1 border border-dashed border-border-subtle p-4 rounded-xl text-text-muted italic bg-background-primary/30 flex items-center justify-center opacity-50 text-xs font-medium relative group hover:opacity-100 hover:bg-surface-hover/50 transition-all">
                                    No scheduled task{isOwnSchedule ? ' — click + to schedule' : ''}
                                    {isOwnSchedule && (
                                      <button 
                                        onClick={() => {
                                          setUnscheduledSlotHour(hourNum as number);
                                          setUnscheduledSlotOpen(true);
                                        }}
                                        className="absolute right-4 p-1.5 rounded-full bg-accent-blue/10 text-accent-blue opacity-0 group-hover:opacity-100 transition-opacity hover:bg-accent-blue hover:text-white"
                                        title="Schedule a task here"
                                      >
                                        <Plus className="w-4 h-4" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </motion.div>
                            );
                          })}
                      </motion.div>
                  );
                })()}
              </div>
            </TabsContent>

            {/* Weekly View — Unified 9 AM -> 12 AM Drag & Drop Time Grid */}
            <TabsContent value="week" className="mt-0">
              <div className="bg-surface-card border border-border-subtle rounded-xl p-4 sm:p-6 shadow-md space-y-4">
                <h3 className="text-sm font-bold border-b border-border-subtle pb-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-accent-blue" /> Weekly Planner (9:00 AM – 12:00 AM)
                  </span>
                  <span className="text-[11px] font-normal text-text-secondary">
                    Drag tasks across days or hours · Click any task for updates
                  </span>
                </h3>
                {(() => {
                  const weekCols: TimelineColumn[] = [];
                  const scheduledWeekTasks: TimelineTaskItem[] = [];
                  const unscheduledWeekTasks: TimelineTaskItem[] = [];
                  const weekMeetings: TimelineMeetingItem[] = [];
                  const seenTaskIds = new Set<string>();
                  const seenAnyTaskId = new Set<number>();

                  weekDays.forEach((dayName, idx) => {
                    const dayNum = weekDayNums[idx];
                    const dayDate = new Date(selectedDate);
                    const currentDay = dayDate.getDay();
                    const diff = getDiffFromMonday(currentDay, dayNum);
                    dayDate.setDate(dayDate.getDate() + diff);
                    const dayStr = formatDateStr(dayDate);
                    const dayEvents = getEventsForDate(dayStr);
                    const dayTasks = dayEvents.filter(ev => ev.source === 'nurofin_task');
                    const doneCnt = dayTasks.filter(ev => ev.status === 'completed' || ev.status === 'done').length;

                    weekCols.push({
                      key: `week-${dayStr}`,
                      label: `${dayName.slice(0, 3)} ${dayDate.getDate()}`,
                      subLabel: dayTasks.length ? `${doneCnt}/${dayTasks.length} done` : undefined,
                      isToday: dayStr === todayStr,
                      dateStr: dayStr,
                    });

                    for (const ev of dayEvents) {
                      if (ev.source === 'nurofin_task') {
                        const tid = Number(ev.id);
                        if (!tid || seenTaskIds.has(`${tid}-${dayStr}`)) continue;
                        seenTaskIds.add(`${tid}-${dayStr}`);
                        seenAnyTaskId.add(tid);
                        const item: TimelineTaskItem = {
                          id: tid,
                          title: ev.title,
                          cleanTitle: ev.cleanTitle || ev.title,
                          status: ev.status,
                          ceo_warned: Boolean(ev.ceo_warned),
                          verification_status: ev.verification_status,
                          priorityLabel: ev.ceoPriority || null,
                          code: ev.objectiveCode || null,
                          projectName: ev.projectName || null,
                          assigneeId: ev.assigned_to ? Number(ev.assigned_to) : null,
                          assigneeName: ev.assignee_name || null,
                          scheduledDate: dayStr,
                          startTime: ev.start_time ? String(ev.start_time).slice(0, 5) : null,
                          endTime: ev.end_time ? String(ev.end_time).slice(0, 5) : null,
                          pushedToNextDay: Boolean(ev.pushed_to_next_day),
                          pushedFromDate: ev.pushed_from_date,
                          pushedToDate: ev.pushed_to_date || dayStr,
                          extendedTime: ev.extended_time ?? null,
                          raw: ev,
                        };
                        if (item.startTime) scheduledWeekTasks.push(item);
                        else unscheduledWeekTasks.push(item);
                      } else {
                        const st = ev.start_time || (ev.start ? new Date(ev.start).toTimeString().slice(0, 5) : '');
                        const et = ev.end_time || (ev.end ? new Date(ev.end).toTimeString().slice(0, 5) : '');
                        if (st) {
                          weekMeetings.push({
                            id: `${ev.source}-${ev.id}-${dayStr}`,
                            title: ev.title,
                            date: dayStr,
                            startTime: st.slice(0, 5),
                            endTime: et ? et.slice(0, 5) : null,
                            raw: ev,
                          });
                        }
                      }
                    }
                  });

                  // Also surface dateless open tasks in the top Flexible / Unscheduled tray
                  const datelessPool = (viewTeamSchedule && isAdmin ? allTasks : tasks);
                  for (const t of datelessPool) {
                    const tid = Number(t.id);
                    if (!tid || seenAnyTaskId.has(tid)) continue;
                    const done = t.status === 'completed' || t.status === 'done';
                    if (done) continue;
                    const sched = (t.scheduledDate || '').trim();
                    const due = (t.dueDate || '').trim();
                    if (sched || due) continue;
                    const matchesUser = (viewTeamSchedule && isAdmin) || String(t.assignedTo?.id || t.assigneeId) === String(selectedUserId);
                    if (!matchesUser) continue;
                    seenAnyTaskId.add(tid);
                    const link = taskLinksMap[String(t.id)];
                    const rawCode = link?.full_code || link?.objective_full_code || null;
                    const objectiveCode = rawCode ? formatDeptTaskCode(rawCode) : null;
                    unscheduledWeekTasks.push({
                      id: tid,
                      title: t.title,
                      cleanTitle: stripTaskCodePrefix(t.title, rawCode),
                      status: t.status,
                      priorityLabel: (t as any).ceo_priority || priorityByTaskId[tid] || null,
                      code: objectiveCode,
                      projectName: t.projectName || link?.project_name || null,
                      assigneeId: t.assignedTo?.id ? Number(t.assignedTo.id) : (t.assigneeId ? Number(t.assigneeId) : null),
                      assigneeName: t.assignedTo?.name && t.assignedTo.name !== 'Unassigned' ? t.assignedTo.name : null,
                      scheduledDate: null,
                      startTime: null,
                      endTime: null,
                      pushedToNextDay: Boolean(t.pushed_to_next_day),
                      pushedFromDate: (t as any).pushed_from_date ?? null,
                      pushedToDate: (t as any).pushed_to_date ?? null,
                      extendedTime: t.extended_time ?? null,
                      raw: t,
                    });
                  }

                  return (
                    <TimelineScheduleGrid
                      mode="week"
                      columns={weekCols}
                      tasks={scheduledWeekTasks}
                      meetings={weekMeetings}
                      unscheduledTasks={unscheduledWeekTasks}
                      startHour={9}
                      endHour={23}
                      canDrag={isOwnSchedule || isAdmin}
                      canQuickAdd={isOwnSchedule || isAdmin}
                      onDropFlexible={(isOwnSchedule || isAdmin) ? (taskId => handlePushTaskToFlexibleOrUnscheduled(String(taskId), true)) : undefined}
                      onDropTask={async (taskId, targetDate, startTime, endTime) => {
                        const existingTask = tasks.find(t => String(t.id) === String(taskId))
                          || allTasks.find(t => String(t.id) === String(taskId));
                        // Preserve multi-hour block duration if task previously spanned > 1h
                        let resolvedEnd = endTime;
                        if (existingTask?.scheduledStartTime && existingTask?.scheduledEndTime) {
                          const prevStartH = parseInt(String(existingTask.scheduledStartTime).slice(0, 2), 10);
                          const prevEndH = parseInt(String(existingTask.scheduledEndTime).slice(0, 2), 10);
                          const newStartH = parseInt(startTime.slice(0, 2), 10);
                          if (!Number.isNaN(prevStartH) && !Number.isNaN(prevEndH) && !Number.isNaN(newStartH)) {
                            const dur = Math.max(1, Math.min(8, prevEndH - prevStartH || 1));
                            const endH = newStartH + dur;
                            resolvedEnd = endH >= 24 ? '00:00' : `${String(endH).padStart(2, '0')}:00`;
                          }
                        }

                        const dropHour = parseInt(startTime.slice(0, 2), 10);
                        if (!Number.isNaN(dropHour)) {
                          const targetDayEvents = getEventsForDate(targetDate);
                          const overlapping = targetDayEvents.filter(ev => {
                            if (String(ev.id) === String(taskId)) return false;
                            const sH = getEventHour(ev);
                            const eH = getEventEndHour(ev);
                            if (sH === null) return false;
                            if (eH !== null && eH > sH) return dropHour >= sH && dropHour < eH;
                            return sH === dropHour;
                          });
                          if (overlapping.length > 0) {
                            const titles = overlapping.map(o => `"${o.title}"`).join(', ');
                            setOverlapAlertMessage(`⚠️ Overlapping Schedule on ${targetDate}: ${titles} is already scheduled at ${formatAmPm(dropHour)}. "${existingTask?.title || 'Task'}" was moved here with an overlapping time.`);
                          } else {
                            setOverlapAlertMessage(null);
                          }
                        }

                        const prevTasks = tasks;
                        const prevAllTasks = allTasks;
                        const applyLocal = (list: Task[]) =>
                          list.map(t =>
                            String(t.id) === String(taskId)
                              ? {
                                  ...t,
                                  scheduledDate: targetDate,
                                  scheduledStartTime: startTime,
                                  scheduledEndTime: resolvedEnd,
                                  pushed_to_next_day: false,
                                }
                              : t
                          );
                        setTasks(applyLocal);
                        setAllTasks(applyLocal);

                        try {
                          await tasksService.updateTask(String(taskId), {
                            scheduledDate: targetDate,
                            scheduledStartTime: startTime,
                            scheduledEndTime: resolvedEnd,
                            pushed_to_next_day: false,
                          });
                          await loadTasks();
                          await loadSchedule();
                        } catch (err) {
                          console.error('Failed to reschedule task:', err);
                          setTasks(prevTasks);
                          setAllTasks(prevAllTasks);
                          alert('Failed to reschedule task. Please try again.');
                        }
                      }}
                      renderTaskExtraActions={(item) => {
                        const isDone = item.status === 'completed' || item.status === 'done';
                        if (isDone || !(isOwnSchedule || isAdmin)) return null;
                        return (
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={(e) => handleCompleteTask(e, item.id)}
                              className="p-1 hover:bg-accent-green/15 text-text-muted hover:text-accent-green rounded transition-colors"
                              title="Mark as Complete"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTaskId(String(item.id));
                                const tomorrow = new Date();
                                tomorrow.setDate(tomorrow.getDate() + 1);
                                setTaskPushDate(tomorrow.toISOString().split('T')[0]);
                                setTaskPushOpen(true);
                              }}
                              className="text-[9px] font-bold text-accent-orange bg-accent-orange/10 hover:bg-accent-orange/20 px-1.5 py-0.5 rounded transition-colors"
                            >
                              Push
                            </button>
                          </div>
                        );
                      }}
                      onQuickAddSlot={(targetDate, startTime, endTime) => {
                        window.dispatchEvent(
                          new CustomEvent('cos:quick-add', {
                            detail: {
                              date: targetDate,
                              start_time: startTime,
                              end_time: endTime,
                              assigneeId: selectedUserId || currentUserId,
                            },
                          })
                        );
                      }}
                      onTaskClick={item => {
                        const fullTask = allTasks.find(t => String(t.id) === String(item.id));
                        if (fullTask) {
                          setSelectedTaskDetails(fullTask);
                          setTaskDetailsOpen(true);
                        }
                      }}
                      onMeetingClick={m => {
                        const raw = m.raw;
                        if (raw?.source === 'google_calendar') {
                          const link = raw.hangout_link || raw.hangoutLink || raw.event_link || raw.htmlLink || raw.url;
                          if (link) window.open(link, '_blank');
                          else window.location.href = '/meetings';
                        } else {
                          window.location.href = '/meetings';
                        }
                      }}
                    />
                  );
                })()}
              </div>
            </TabsContent>

            {/* Monthly View */}
            <TabsContent value="month" className="mt-0">
              <motion.div 
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-md space-y-6"
              >
                <h3 className="text-sm font-bold border-b border-border-subtle pb-4 flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-accent-blue" /> Monthly Overview
                </h3>
                <div className="overflow-x-auto -mx-2 sm:mx-0 px-1 sm:px-0 scrollbar-thin">
                  <div className="min-w-[580px] sm:min-w-0">
                    <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[10px] sm:text-xs font-extrabold uppercase tracking-widest text-text-secondary border-b border-border-subtle pb-4 mb-4">
                      <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1 sm:gap-2">
                    {getDaysInMonth(currentMonth).map((day, idx) => {
                      const dateStr = formatDateStr(day);
                      const isCurrentMonth = day.getMonth() === currentMonth.getMonth();
                      const isToday = dateStr === todayStr;
                      const dayEvents = getEventsForDate(dateStr);
                      const dayTasksOnly = dayEvents.filter(ev => ev.source === 'nurofin_task');
                      const mDoneCount = dayTasksOnly.filter(ev => ev.status === 'completed' || ev.status === 'done').length;
                      const mLeftCount = dayTasksOnly.length - mDoneCount;

                      return (
                        <div
                          key={idx}
                          onClick={() => { if (dayEvents.length > 0) setMonthDayModalDate(dateStr); }}
                          className={cn(
                            "min-h-[110px] p-2 border rounded-xl flex flex-col gap-1 text-left transition-all overflow-hidden",
                            isToday ? "border-accent-blue/50 bg-accent-blue/5 ring-1 ring-accent-blue/20 shadow-sm" : "border-border-subtle/50",
                            isCurrentMonth ? "bg-background-primary hover:bg-surface-hover/50 hover:shadow-md cursor-pointer" : "bg-background-secondary/30 opacity-40"
                          )}
                        >
                          <div className="flex justify-between items-center gap-1 mb-1">
                            <span className={cn(
                              "text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full shadow-sm shrink-0",
                              isToday ? "bg-accent-blue text-white" : "text-text-secondary bg-background-secondary"
                            )}>
                              {day.getDate()}
                            </span>
                            {dayTasksOnly.length > 0 && (
                              <span className="text-[8.5px] font-bold flex items-center gap-1 truncate">
                                <span className="text-emerald-600 dark:text-emerald-400">✓{mDoneCount}</span>
                                <span className="text-amber-600 dark:text-amber-400">{mLeftCount} left</span>
                              </span>
                            )}
                          </div>
                          <div className="space-y-1">
                            {dayEvents.slice(0, 3).map((e, i) => {
                              const isTaskDone = e.status === 'completed' || e.status === 'done';
                              const pillLabel = e.source === 'google_calendar'
                                ? `${e.start ? new Date(e.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' : ''}${e.title}`
                                : e.source === 'nurofin_task'
                                  ? `${e.objectiveCode ? `${e.objectiveCode} · ` : ''}${e.projectName ? `[${e.projectName}] ` : ''}${e.cleanTitle || e.title}`
                                  : `${e.start_time || ''} ${e.title}`;
                              return (
                                <div key={i} title={pillLabel} className={cn("text-[9px] font-bold px-1.5 py-0.5 rounded truncate leading-tight shadow-sm flex items-center gap-1",
                                  e.source === 'google_calendar'
                                    ? 'bg-[#4285F4]/10 text-[#4285F4] border border-[#4285F4]/20'
                                    : e.source === 'nurofin_task'
                                      ? isTaskDone
                                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                                        : e.ceoPriority === 'P1'
                                          ? 'bg-accent-red/10 text-accent-red border border-accent-red/25'
                                          : 'bg-accent-orange/10 text-accent-orange border border-accent-orange/20'
                                    : e.type === 'meeting' ? 'bg-accent-blue/10 text-accent-blue border border-accent-blue/20'
                                    : 'bg-accent-green/10 text-accent-green border border-accent-green/20'
                                )}>
                                  {e.source === 'google_calendar' ? <Globe className="w-2.5 h-2.5 flex-shrink-0" /> : null}
                                  <span className={cn("truncate", isTaskDone && e.source === 'nurofin_task' && "line-through")}>{pillLabel}</span>
                                </div>
                              );
                            })}
                            {dayEvents.length > 3 && (
                              <button
                                type="button"
                                onClick={ev => { ev.stopPropagation(); setMonthDayModalDate(dateStr); }}
                                className="w-full text-[9px] font-bold text-accent-blue text-center block mt-1 hover:bg-accent-blue/10 bg-surface-hover rounded py-0.5 cursor-pointer"
                              >
                                +{dayEvents.length - 3} more
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </div>
                </div>
              </motion.div>
            </TabsContent>
            
            {/* Tasks Tab View */}
            <TabsContent value="tasks" className="mt-0">
              <div className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-md space-y-6">
                <h3 className="text-sm font-bold border-b border-border-subtle pb-4 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-accent-purple" /> Assigned Tasks
                </h3>
                
                {tasksLoading ? (
                  <div className="flex items-center justify-center h-40">
                    <div className="animate-spin w-8 h-8 border-4 border-accent-purple border-t-transparent rounded-full"></div>
                  </div>
                ) : tasks.length > 0 ? (
                  <div className="space-y-6">
                    <motion.div 
                      variants={containerVariants}
                      initial="hidden"
                      animate="show"
                      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
                    >
                      {tasks.filter(t => t.status !== 'completed').map(task => (
                        <motion.button 
                          key={task.id} 
                          variants={itemVariants}
                          whileHover={{ y: -4 }}
                          onClick={() => { setSelectedTaskDetails(task); setTaskDetailsOpen(true); }}
                          className="bg-background-primary p-3 rounded-md border border-border-subtle hover:border-text-muted transition-colors cursor-pointer text-left space-y-3 relative group flex flex-col h-full w-full"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-xs font-bold text-text-primary line-clamp-2 leading-relaxed">{task.title}</h4>
                          </div>
                          
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-text-muted bg-background-secondary border border-border-subtle px-2 py-0.5 rounded w-fit">
                            <span className="w-1.5 h-1.5 rounded-full bg-text-muted" />
                            General Tasks
                          </div>
                          
                          <div className="flex flex-wrap items-center gap-3.5 text-xs pt-1 border-t border-border-subtle/50">
                            <span className={cn("px-2 py-0.5 rounded border text-[8px] font-extrabold uppercase select-none tracking-wider", 
                              task.priority?.toLowerCase() === 'high' ? 'bg-accent-red/10 text-accent-red border-accent-red/20' : 
                              task.priority?.toLowerCase() === 'medium' ? 'bg-accent-orange/10 text-accent-orange border-accent-orange/20' : 
                              task.priority?.toLowerCase() === 'low' ? 'bg-accent-blue/10 text-accent-blue border-accent-blue/20' : 
                              'bg-text-secondary/10 text-text-secondary border-text-secondary/20'
                            )}>
                              {task.priority || 'Medium'}
                            </span>
                            <span className="text-text-muted text-[10px] font-bold flex items-center gap-1 select-none">
                              <Calendar className="w-3.5 h-3.5 flex-shrink-0" /> {task.dueDate}
                            </span>
                          </div>
                          <div 
                            className="flex items-center justify-between gap-2.5 pt-2 border-t border-border-subtle/30 mt-auto w-full"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-2">
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const targetDate = task.scheduledDate || formatDateStr(new Date());
                                  const dayEvts = getEventsForDate(targetDate);
                                  let pickStart = task.scheduledStartTime;
                                  let pickEnd = task.scheduledEndTime;
                                  if (!pickStart) {
                                    const freeHr = dailyHours.find(hr => !dayEvts.some(ev => {
                                      const sh = getEventHour(ev);
                                      const eh = getEventEndHour(ev);
                                      if (sh === null) return false;
                                      return eh !== null && eh > sh ? ((hr as number) >= sh && (hr as number) < eh) : sh === hr;
                                    }));
                                    const chosenHr = typeof freeHr === 'number' ? freeHr : 10;
                                    pickStart = `${String(chosenHr).padStart(2, '0')}:00`;
                                    pickEnd = `${String(Math.min(chosenHr + 1, 23)).padStart(2, '0')}:00`;
                                  }
                                  setSelectedTaskId(task.id);
                                  setTaskScheduleDate(targetDate);
                                  setTaskScheduleStartTime(pickStart);
                                  setTaskScheduleEndTime(pickEnd || '11:00');
                                  setScheduleTaskOpen(true);
                                }}
                                className="px-2.5 py-1 bg-background-secondary hover:bg-surface-hover border border-border-subtle/50 text-[9px] font-bold rounded text-accent-purple hover:text-accent-purple/80 transition-all flex items-center gap-1 select-none"
                                title="Schedule task"
                              >
                                {task.scheduledDate ? 'Reschedule' : 'Schedule'}
                              </button>
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTaskId(task.id);
                                  const tomorrow = new Date();
                                  tomorrow.setDate(tomorrow.getDate() + 1);
                                  setTaskPushDate(tomorrow.toISOString().split('T')[0]);
                                  setTaskPushOpen(true);
                                }}
                                className="px-2.5 py-1 bg-background-secondary hover:bg-surface-hover border border-border-subtle/50 text-[9px] font-bold rounded text-accent-orange hover:text-accent-orange/80 transition-all flex items-center gap-1 select-none"
                                title="Push to tomorrow"
                              >
                                Push
                              </button>
                            </div>
                            <select
                              value={task.status}
                              onChange={async (e) => {
                                const nextStatus = e.target.value;
                                if (nextStatus === 'completed' || nextStatus === 'done') {
                                  setSelectedTaskId(String(task.id));
                                  setTaskExtendedTime('');
                                  setCompleteTaskOpen(true);
                                } else {
                                  try {
                                    await tasksService.updateTask(task.id, { status: nextStatus as any });
                                    loadTasks();
                                  } catch (err) {
                                    console.error(err);
                                  }
                                }
                              }}
                              className="bg-background-secondary border border-border-subtle text-[10px] rounded p-1 text-text-secondary outline-none cursor-pointer font-bold"
                            >
                              <option value="todo">To Do</option>
                              <option value="in_progress">In Progress</option>
                              <option value="review">Review</option>
                              <option value="completed">Completed</option>
                              <option value="blocked">On Hold</option>
                              <option value="done">Done</option>
                            </select>
                          </div>
                        </motion.button>
                      ))}
                    </motion.div>
                    
                    {tasks.some(t => t.status === 'completed') && (
                      <div className="pt-6 border-t border-border-subtle">
                        <button type="button" onClick={() => setShowCompletedTasks(!showCompletedTasks)} className="flex items-center gap-2 text-sm font-bold text-text-secondary hover:text-text-primary transition-colors">
                          {showCompletedTasks ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          Completed Tasks
                        </button>
                        <AnimatePresence>
                          {showCompletedTasks && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden pt-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {tasks.filter(t => t.status === 'completed').map(task => (
                                  <button
                                    key={task.id}
                                    type="button"
                                    onClick={() => { setSelectedTaskDetails(task); setTaskDetailsOpen(true); }}
                                    className="bg-background-secondary text-left border border-border-subtle rounded-xl p-4 opacity-75 hover:opacity-100 transition-all w-full"
                                  >
                                    <div className="flex justify-between items-start mb-2">
                                      <span className="text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-md shadow-sm border bg-accent-green/10 text-accent-green border-accent-green/20">
                                        Completed
                                      </span>
                                    </div>
                                    <h4 className="font-bold text-sm text-text-primary line-clamp-1">{task.title}</h4>
                                  </button>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-border-subtle rounded-xl bg-background-primary/50">
                    <Briefcase className="w-12 h-12 text-text-muted mb-4 opacity-50" />
                    <p className="text-sm font-bold text-text-secondary">No tasks assigned</p>
                    <p className="text-xs text-text-muted mt-1">This user is all caught up!</p>
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
    {/* Previous Day Overview Modal */}
    <AnimatePresence>
      {showPrevDayPopup && (() => {
        const selectedDateStr = formatDateStr(selectedDate);
        const isBeforeSelected = (taskDateStr: string | null) => {
          if (!taskDateStr) return false;
          return taskDateStr < selectedDateStr;
        };

        const prevPendingTasks = tasks.filter(t => {
          const tDate = t.scheduledDate || (t.dueDate ? t.dueDate.split('T')[0] : null);
          return t.status !== 'completed' && isBeforeSelected(tDate);
        });
        
        const prevDayDate = new Date(selectedDate);
        prevDayDate.setDate(prevDayDate.getDate() - 1);
        const prevDayStr = formatDateStr(prevDayDate);

        const prevCompletedTasks = tasks.filter(t => {
          if (t.status !== 'completed') return false;
          if (t.actual_completion_date) {
            return t.actual_completion_date.split('T')[0] === prevDayStr;
          }
          const tDate = t.scheduledDate || (t.dueDate ? t.dueDate.split('T')[0] : null);
          return tDate === prevDayStr;
        });
        
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-surface-card border border-border-subtle rounded-xl p-6 w-full max-w-lg shadow-2xl relative"
            >
              <button 
                onClick={() => setShowPrevDayPopup(false)}
                className="absolute top-4 right-4 p-1 rounded-md hover:bg-surface-hover text-text-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-full bg-accent-blue/10 flex items-center justify-center text-accent-blue">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-text-primary">Yesterday&apos;s Overview</h2>
                  <p className="text-xs text-text-muted font-medium uppercase tracking-wider">{prevDayDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                </div>
              </div>
              
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-text-primary mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-accent-orange"></span>
                    Uncompleted Tasks ({prevPendingTasks.length})
                  </h3>
                  {prevPendingTasks.length > 0 ? (
                    <div className="flex flex-col gap-2 max-h-[150px] overflow-y-auto pr-2">
                      {prevPendingTasks.map(t => (
                        <div key={t.id} className="text-xs font-medium bg-background-primary px-3 py-2 rounded-lg border border-border-subtle shadow-sm truncate">
                          {t.title}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-text-muted italic bg-background-secondary p-3 rounded-lg border border-dashed border-border-subtle">
                      No pending tasks! Great job yesterday.
                    </div>
                  )}
                </div>
                
                <div>
                  <h3 className="text-sm font-bold text-text-primary mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-accent-green"></span>
                    Completed Tasks ({prevCompletedTasks.length})
                  </h3>
                  {prevCompletedTasks.length > 0 ? (
                    <div className="flex flex-col gap-2 max-h-[150px] overflow-y-auto pr-2">
                      {prevCompletedTasks.map(t => (
                        <div key={t.id} className="text-xs font-medium bg-background-primary px-3 py-2 rounded-lg border border-border-subtle shadow-sm truncate line-through opacity-70">
                          {t.title}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-text-muted italic bg-background-secondary p-3 rounded-lg border border-dashed border-border-subtle">
                      No tasks completed yesterday.
                    </div>
                  )}
                </div>
              </div>
              
              <div className="mt-8 flex justify-end">
                <button 
                  onClick={() => setShowPrevDayPopup(false)}
                  className="px-6 py-2 bg-accent-blue text-white text-sm font-bold rounded-lg hover:bg-accent-blue-hover transition-colors shadow-md"
                >
                  Got it, let&apos;s plan
                </button>
              </div>
            </motion.div>
          </div>
        );
      })()}
    </AnimatePresence>

    {/* Schedule Task Modal */}
    <AnimatePresence>
        {taskPushOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-xl w-full max-w-sm flex flex-col gap-4"
            >
              <h3 className="text-lg font-bold text-text-primary flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-accent-orange" /> Push Task
              </h3>
              <form onSubmit={handlePushTask} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Push to Specific Date</label>
                    <div className="flex items-center gap-2">
                      {[
                        { label: 'Tomorrow', days: 1 },
                        { label: '+2 Days', days: 2 },
                        { label: '+3 Days', days: 3 },
                      ].map(opt => (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => {
                            const d = new Date();
                            d.setDate(d.getDate() + opt.days);
                            setTaskPushDate(formatDateStr(d));
                          }}
                          className="text-[10px] font-bold text-accent-orange hover:underline"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={taskPushDate}
                    onChange={e => setTaskPushDate(e.target.value)}
                    className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-orange transition-all"
                  />
                </div>
                {selectedTaskId && (
                  <div className="space-y-2 pt-1">
                    <div className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Or Move to Not Scheduled</div>
                    <button
                      type="button"
                      onClick={() => handlePushTaskToFlexibleOrUnscheduled(selectedTaskId, true)}
                      className="w-full px-3 py-2.5 rounded-lg border border-border-subtle bg-background-secondary/70 hover:bg-surface-hover text-text-primary font-bold text-[11px] transition-colors text-center"
                    >
                      Push to Not Scheduled
                      <span className="block text-[9.5px] font-normal text-text-secondary">Clear scheduled date &amp; time slot</span>
                    </button>
                  </div>
                )}
                <div className="flex gap-2 justify-end mt-2 pt-4 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={() => {
                      setTaskPushOpen(false);
                      setSelectedTaskId(null);
                    }}
                    className="px-4 h-10 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-lg font-bold transition-all text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 h-10 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-lg shadow-md transition-all text-xs"
                  >
                    Push to Selected Date
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        <CompleteTaskModal
          isOpen={completeTaskOpen}
          onClose={() => {
            setCompleteTaskOpen(false);
            setSelectedTaskId(null);
          }}
          onSubmit={submitCompleteTask}
          taskExtendedTime={taskExtendedTime}
          setTaskExtendedTime={setTaskExtendedTime}
        />

        {scheduleTaskOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-xl w-full max-w-sm flex flex-col gap-4"
            >
              <h3 className="text-lg font-bold text-text-primary flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-accent-purple" /> Schedule Task
              </h3>
              <form onSubmit={handleScheduleTask} className="space-y-4">
                {scheduleTaskConflictData && (
                  <div className="bg-accent-orange/10 border border-accent-orange/30 p-3 rounded-md text-xs">
                    <div className="flex items-start gap-2 text-accent-orange font-medium">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <p>{scheduleTaskConflictData.message}</p>
                    </div>
                    {scheduleTaskConflictData.alternative_times && scheduleTaskConflictData.alternative_times.length > 0 && (
                      <div className="mt-2.5 space-y-1.5 pl-6">
                        <p className="text-[10px] font-bold text-text-secondary uppercase">Suggested Alternatives:</p>
                        <div className="flex flex-wrap gap-2">
                          {scheduleTaskConflictData.alternative_times.map((alt: any, idx: number) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setTaskScheduleDate(alt.date);
                                setTaskScheduleStartTime(alt.start_time);
                                setTaskScheduleEndTime(alt.end_time);
                              }}
                              className="text-[10px] bg-background-secondary border border-border-subtle hover:border-accent-purple hover:text-accent-purple px-2 py-1 rounded transition-colors"
                            >
                              {new Date(alt.date + 'T' + alt.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Date</label>
                  <input
                    type="date"
                    required
                    value={taskScheduleDate}
                    onChange={e => setTaskScheduleDate(e.target.value)}
                    className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Start Time</label>
                    <select
                      value={taskScheduleStartTime}
                      onChange={e => setTaskScheduleStartTime(e.target.value)}
                      className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-blue transition-all"
                    >
                      {timeOptions.map(opt => (
                        <option key={`start-${opt.value}`} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">End Time</label>
                    <select
                      value={taskScheduleEndTime}
                      onChange={e => setTaskScheduleEndTime(e.target.value)}
                      className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-purple transition-all"
                    >
                      {timeOptions.map(opt => (
                        <option key={`end-${opt.value}`} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex gap-2 justify-end mt-2 pt-4 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleTaskOpen(false);
                      setSelectedTaskId(null);
                    }}
                    className="px-4 h-10 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-lg font-bold transition-all text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 h-10 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg shadow-md transition-all text-xs"
                  >
                    Save
                  </button>
                </div>      
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Monthly Day Details Modal (all tasks, objective codes, projects, finished vs left) */}
      <AnimatePresence>
        {monthDayModalDate && (() => {
          const dayItems = getEventsForDate(monthDayModalDate, 'all');
          const taskItems = dayItems.filter(e => e.source === 'nurofin_task');
          const doneCnt = taskItems.filter(e => e.status === 'completed' || e.status === 'done').length;
          const leftCnt = taskItems.length - doneCnt;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setMonthDayModalDate(null)}>
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                onClick={ev => ev.stopPropagation()}
                className="bg-surface-card border border-border-subtle rounded-2xl p-5 shadow-2xl w-full max-w-2xl max-h-[82vh] flex flex-col gap-3"
              >
                <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                  <div>
                    <h3 className="text-base font-extrabold text-text-primary">{monthDayModalDate} — Day Breakdown</h3>
                    <p className="text-xs text-text-secondary mt-0.5">
                      ✓ {doneCnt} Finished · ⏳ {leftCnt} Still Left · {dayItems.length - taskItems.length} Events
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(new Date(`${monthDayModalDate}T12:00:00`));
                        setActiveTab('day');
                        setMonthDayModalDate(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-accent-blue text-white text-xs font-bold cursor-pointer"
                    >
                      Open Day Timeline
                    </button>
                    <button type="button" onClick={() => setMonthDayModalDate(null)} className="p-1.5 rounded-lg hover:bg-surface-hover text-text-secondary cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="overflow-y-auto space-y-2 pr-1">
                  {dayItems.map((e, i) => {
                    const isDone = e.status === 'completed' || e.status === 'done';
                    return (
                      <div
                        key={i}
                        onClick={() => {
                          if (e.source === 'nurofin_task') {
                            const fullTask = allTasks.find(t => String(t.id) === String(e.id));
                            if (fullTask) {
                              setMonthDayModalDate(null);
                              setSelectedTaskDetails(fullTask);
                              setTaskDetailsOpen(true);
                            }
                          }
                        }}
                        className={cn(
                          'p-3 rounded-xl border bg-background-primary flex items-start justify-between gap-3',
                          e.source === 'nurofin_task' ? 'cursor-pointer hover:border-accent-blue/50' : 'border-border-subtle',
                          isDone ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-border-subtle'
                        )}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {e.ceoPriority && <PriorityBadge p={e.ceoPriority} />}
                            {e.objectiveCode && <CodeChip code={e.objectiveCode} size="xs" />}
                            {e.source === 'nurofin_task' && (
                              <span className={cn(
                                'text-[9px] font-bold px-1.5 py-0.5 rounded uppercase',
                                isDone ? 'bg-emerald-500/15 text-emerald-600' : 'bg-amber-500/15 text-amber-600'
                              )}>
                                {isDone ? 'Finished' : 'Still Left'}
                              </span>
                            )}
                            <span className={cn('text-xs font-bold text-text-primary', isDone && e.source === 'nurofin_task' && 'line-through text-text-secondary')}>
                              {e.cleanTitle || e.title}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-text-secondary">
                            {e.projectName && <span className="px-1.5 py-0.5 rounded bg-accent-blue/10 text-accent-blue font-semibold">{e.projectName}</span>}
                            {e.objectiveTitle && <span>{e.departmentCode ? `${e.departmentCode} · ` : ''}{e.objectiveTitle}</span>}
                            {e.assignee_name && <span className="font-semibold text-text-primary">Assignee: {e.assignee_name}</span>}
                            {e.pushed_to_next_day && (
                              <span className="px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-600 font-semibold">
                                {formatPushedRange(e.pushed_from_date, e.pushed_to_date || e.date)}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-text-secondary shrink-0">
                          {e.start_time ? `${e.start_time}${e.end_time ? `–${e.end_time}` : ''}` : (e.source === 'nurofin_task' ? 'Anytime' : '')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Task Details Modal */}
      <AnimatePresence>
        {taskDetailsOpen && selectedTaskDetails && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-surface-card border border-border-subtle rounded-xl p-6 shadow-xl w-full max-w-lg flex flex-col gap-4">
              <div className="flex justify-between items-center border-b border-border-subtle pb-4 gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(selectedTaskDetails.ceo_priority || priorityByTaskId[Number(selectedTaskDetails.id)]) && (
                      <PriorityBadge p={selectedTaskDetails.ceo_priority || priorityByTaskId[Number(selectedTaskDetails.id)]} />
                    )}
                    {taskLinksMap[String(selectedTaskDetails.id)]?.full_code && (
                      <CodeChip code={taskLinksMap[String(selectedTaskDetails.id)].full_code} size="xs" />
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-text-primary">
                    {stripTaskCodePrefix(selectedTaskDetails.title, taskLinksMap[String(selectedTaskDetails.id)]?.full_code)}
                  </h3>
                </div>
                <span className={`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-md shadow-sm border shrink-0 ${selectedTaskDetails.status === 'completed' ? 'bg-accent-green/10 text-accent-green border-accent-green/20' : 'bg-accent-blue/10 text-accent-blue border-accent-blue/20'}`}>
                  {selectedTaskDetails.status.replace('_', ' ')}
                </span>
              </div>
              <div className="space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">Description</h4>
                  <p className="text-sm text-text-primary">{selectedTaskDetails.description || 'No description provided.'}</p>
                </div>
                <div className="flex flex-wrap gap-4">
                  <div>
                    <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">Due Date</h4>
                    <p className="text-sm text-text-primary">{selectedTaskDetails.dueDate || '—'}</p>
                  </div>
                  {(selectedTaskDetails.projectName || (selectedTaskDetails.projectId && projects.find((p: any) => String(p.id) === String(selectedTaskDetails.projectId))?.name)) && (
                    <div>
                      <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">Project</h4>
                      <p className="text-sm font-semibold text-accent-blue">
                        {selectedTaskDetails.projectName || projects.find((p: any) => String(p.id) === String(selectedTaskDetails.projectId))?.name}
                      </p>
                    </div>
                  )}
                  {taskLinksMap[String(selectedTaskDetails.id)] && (
                    <div>
                      <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">Objective</h4>
                      <p className="text-sm text-text-primary">
                        {taskLinksMap[String(selectedTaskDetails.id)].department?.name} · {taskLinksMap[String(selectedTaskDetails.id)].title}
                      </p>
                    </div>
                  )}
                  {selectedTaskDetails.pushed_to_next_day && (
                    <div>
                      <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">Schedule Push</h4>
                      <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                        {formatPushedRange(selectedTaskDetails.pushed_from_date, selectedTaskDetails.pushed_to_date || selectedTaskDetails.scheduledDate)}
                      </p>
                    </div>
                  )}
                  <div>
                    <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">Priority</h4>
                    <span className={`text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-md shadow-sm border ${selectedTaskDetails.priority === 'high' ? 'bg-accent-red/10 text-accent-red border-accent-red/20' : selectedTaskDetails.priority === 'medium' ? 'bg-accent-orange/10 text-accent-orange border-accent-orange/20' : 'bg-text-secondary/10 text-text-secondary border-text-secondary/20'}`}>
                      {selectedTaskDetails.priority}
                    </span>
                  </div>
                </div>
                <div className="border-t border-border-subtle pt-3">
                  <h4 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">
                    Updates &amp; Follow-ups ({taskDetailsComments.length})
                  </h4>
                  {loadingTaskComments ? (
                    <div className="text-xs text-text-secondary italic">Loading updates…</div>
                  ) : taskDetailsComments.length > 0 ? (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {taskDetailsComments.map(c => (
                        <div key={c.id} className="p-2 rounded-lg bg-background-primary border border-border-subtle text-xs">
                          <div className="text-[10.5px] text-text-secondary">
                            <b className="text-text-primary">{c.user_name}</b>
                            {c.created_at ? ` · ${c.created_at.slice(0, 16).replace('T', ' ')}` : ''}
                          </div>
                          <div className="text-text-primary mt-0.5 whitespace-pre-line">{c.content}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-text-secondary italic">No updates added yet.</div>
                  )}
                </div>
              </div>
              <div className="flex justify-end mt-4 pt-4 border-t border-border-subtle">
                <button type="button" onClick={() => { setTaskDetailsOpen(false); setSelectedTaskDetails(null); }} className="px-6 h-10 bg-background-secondary hover:bg-surface-hover border border-border-subtle text-text-primary font-bold rounded-lg transition-all text-xs">
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

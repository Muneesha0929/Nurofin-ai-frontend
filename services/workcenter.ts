export interface TaskComment {
  id: number;
  task_id: number;
  user_id: number;
  user_name: string;
  user_avatar?: string | null;
  user_role?: string | null;
  content: string;
  parent_id?: number | null;
  attachments?: { name?: string; filename?: string; url: string; s3_key?: string }[];
  is_followup_completed?: boolean;
  completed_by_name?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
  replies?: TaskComment[];
}

const getHeaders = () => {
  let token = '';
  if (typeof window !== 'undefined') {
    token = localStorage.getItem('auth_token') || '';
  }
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

const BASE = '/api/v1/workcenter';

async function api<T = any>(url: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: getHeaders(), ...opts });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(err.detail || err.message || 'Request failed');
  }
  const json = await res.json();
  if (json && json.status === 'error') {
    throw new Error(json.message || 'Request failed');
  }
  return json.data ?? json;
}

export interface WCTask {
  id: number;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  ceo_priority?: 'P1' | 'P2' | 'P3' | null;
  ceo_priority_set_at?: string | null;
  deadline: string | null;
  /** Full code of the linked objective task, e.g. PROD-1.2.3 (absent when not linked). */
  full_code?: string | null;
  /** The first deadline ever set. Never changes; `deadline` is the current one. */
  original_deadline?: string | null;
  /** How many times the deadline has been moved (each with a reason on the timeline). */
  deadline_changes?: number;
  start_date: string | null;
  estimated_hours: number | null;
  progress: number;
  assigned_to_id: number | null;
  assigned_to_name: string | null;
  assigned_to_avatar: string | null;
  assigned_by_id: number | null;
  assigned_by_name: string | null;
  reviewer_id: number | null;
  reviewer_name: string | null;
  project_id: number | null;
  project_name: string | null;
  parent_id: number | null;
  quarter_id: number | null;
  meeting_id: number | null;
  actual_completion_date?: string | null;
  extended_time?: number | null;
  pushed_to_next_day?: boolean;
  pushed_from_date?: string | null;
  pushed_to_date?: string | null;
  scheduled_date?: string | null;
  scheduled_start_time?: string | null;
  scheduled_end_time?: string | null;
  updated_at?: string | null;
  last_followup_at?: string | null;
  verification_status?: string | null;
  verification_note?: string | null;
  verified_by_id?: number | null;
  verified_at?: string | null;
  is_pinned?: boolean;
  ceo_warned?: boolean;
  ceo_warned_at?: string | null;
  subtasks: {
    id: number;
    title: string;
    status: string;
    assigned_to_id: number | null;
    assigned_to_name: string | null;
    assigned_by_id?: number | null;
    assigned_by_name?: string | null;
    priority?: string;
    deadline?: string | null;
    original_deadline?: string | null;
    deadline_changes?: number;
    start_date?: string | null;
    scheduled_date?: string | null;
    scheduled_start_time?: string | null;
    scheduled_end_time?: string | null;
    actual_completion_date?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
    assigned_to_avatar?: string | null;
    description?: string | null;
    subtasks?: any[];
  }[];
  parent_title?: string | null;
  comments_count?: number;
  completion_date_history?: {
    id: number;
    old_value: string | null;
    new_value: string | null;
    description: string | null;
    changed_by?: string | null;
    changed_at?: string | null;
  }[];
  created_at: string | null;
  transfer_date?: string | null;
  transfer_to_name?: string | null;
}

export interface WCTasksResponse {
  tasks: WCTask[];
  total: number;
  page: number;
  page_size: number;
}

export interface WCSummary {
  totalTasks: number;
  todo: number;
  inProgress: number;
  completed: number;
  overdue: number;
  blocked: number;
  review: number;
  quarterProgress: number;
}

export interface WCUpcoming {
  id: number;
  title: string;
  deadline: string;
  priority: string;
  assignee: string | null;
  assignee_avatar: string | null;
  days_remaining: number | null;
}

export interface WCActivity {
  id: number;
  action: string;
  description: string | null;
  task_id: number;
  task_title: string | null;
  user_name: string | null;
  user_avatar: string | null;
  created_at: string | null;
}

export interface WCPerformer {
  user_id: number;
  name: string;
  avatar: string | null;
  total_tasks: number;
  completed: number;
  performance_pct: number;
}

export interface WCInsights {
  upcomingDeadlines: WCUpcoming[];
  recentActivity: WCActivity[];
  topPerformers: WCPerformer[];
}

export interface WCQuarter {
  id: number;
  name: string;
  label: string | null;
  fiscal_year: number;
  quarter_number: number;
  start_date: string | null;
  end_date: string | null;
  status: string;
  goals: string | null;
}

export interface WCHistoryEntry {
  id: number;
  action: string;
  description: string | null;
  old_value: string | null;
  new_value: string | null;
  user_name: string | null;
  user_avatar: string | null;
  created_at: string | null;
}

export interface WCTransfer {
  id: number;
  from_user_name: string | null;
  from_user_avatar: string | null;
  to_user_name: string | null;
  to_user_avatar: string | null;
  reason: string | null;
  current_progress: number | null;
  remaining_work: string | null;
  new_deadline: string | null;
  transfer_notes: string | null;
  status: string;
  created_at: string | null;
}

export interface WCPerfUser {
  id: number;
  name: string;
  avatar: string | null;
  department: string | null;
  role: string | null;
}

export interface WCPerfStats {
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  completionPct: number;
  transfersOut: number;
  transfersIn: number;
}

export interface WCPerformance {
  user: WCPerfUser;
  stats: WCPerfStats;
  tasks: WCTask[];
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  priority?: string;
  ceo_priority?: 'P1' | 'P2' | 'P3' | '' | null;
  project_id?: number;
  quarter_id?: number;
  assigned_to_id?: number;
  reviewer_id?: number;
  parent_id?: number;
  deadline?: string;
  start_date?: string;
  estimated_hours?: number;
  scheduled_date?: string;
  scheduled_start_time?: string;
  scheduled_end_time?: string;
}

export interface UpdateTaskPayload {
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  ceo_priority?: 'P1' | 'P2' | 'P3' | '' | null;
  deadline?: string;
  start_date?: string;
  estimated_hours?: number;
  assigned_to_id?: number;
  reviewer_id?: number;
  project_id?: number | null;
  progress?: number;
  actual_completion_date?: string | null;
  extended_time?: number;
  scheduled_date?: string | null;
  scheduled_start_time?: string | null;
  scheduled_end_time?: string | null;
  parent_id?: number | null;
  verification_status?: string | null;
  verification_note?: string | null;
  is_pinned?: boolean;
  ceo_warned?: boolean;
}

export const workcenterService = {
  getTasks: (params?: {
    quarter_id?: number;
    project_id?: number;
    status?: string;
    priority?: string;
    assignee_id?: number;
    search?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
      });
    }
    const q = qs.toString();
    return api<WCTasksResponse>(`${BASE}${q ? `?${q}` : ''}`);
  },

  getTask: (taskId: number) => api<WCTask>(`${BASE}/${taskId}`),

  getSummary: (quarterId?: number) => {
    const qs = quarterId ? `?quarter_id=${quarterId}` : '';
    return api<WCSummary>(`${BASE}/summary${qs}`);
  },

  getInsights: (quarterId?: number) => {
    const qs = quarterId ? `?quarter_id=${quarterId}` : '';
    return api<WCInsights>(`${BASE}/insights${qs}`);
  },

  createTask: (payload: CreateTaskPayload) => {
    const qs = new URLSearchParams();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== undefined && v !== null) qs.append(k, String(v));
    });
    return api<WCTask>(`${BASE}?${qs.toString()}`, { method: 'POST' });
  },

  updateTask: (taskId: number, payload: UpdateTaskPayload) => {
    const qs = new URLSearchParams();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== undefined && v !== null) qs.append(k, String(v));
      else if (k === 'ceo_priority' && v === null) qs.append(k, '');
    });
    return api<WCTask>(`${BASE}/${taskId}?${qs.toString()}`, { method: 'PUT' });
  },

  deleteTask: (taskId: number) =>
    api(`${BASE}/${taskId}`, { method: 'DELETE' }),

  updateStatus: (taskId: number, status: string, reason?: string) => {
    const qs = new URLSearchParams();
    qs.append('status', status);
    if (reason) qs.append('reason', reason);
    return api(`${BASE}/${taskId}/status?${qs.toString()}`, { method: 'PUT' });
  },

  bulkUpdateStatus: (taskIds: number[], status: string) => {
    const qs = new URLSearchParams();
    qs.append('status', status);
    taskIds.forEach(id => qs.append('task_ids', String(id)));
    return api(`${BASE}/bulk/status?${qs.toString()}`, { method: 'PUT' });
  },

  bulkUpdateParent: (taskIds: number[], parentId: number | null) => {
    const qs = new URLSearchParams();
    qs.append('parent_id', parentId ? String(parentId) : '0');
    taskIds.forEach(id => qs.append('task_ids', String(id)));
    return api(`${BASE}/bulk/parent?${qs.toString()}`, { method: 'PUT' });
  },

  bulkWarn: (taskIds: number[], warned = true, objectiveIds: number[] = []) =>
    api<{ updated: number; warned: boolean }>(`${BASE}/bulk/warn`, {
      method: 'POST',
      body: JSON.stringify({ task_ids: taskIds, objective_ids: objectiveIds, warned }),
    }),

  getMyWarnedTasks: () => api<WCTask[]>(`${BASE}/warned/mine`),

  /** Give several tasks to one person (0 = unassign). One PUT each; resolves with the ids that failed. */
  reassignTasks: async (taskIds: number[], userId: number) => {
    const failed: { id: number; error: string }[] = [];
    await Promise.all(taskIds.map(id =>
      workcenterService.updateTask(id, { assigned_to_id: userId }).catch((e: any) => { failed.push({ id, error: e?.message || 'Failed' }); }),
    ));
    return failed;
  },

  getHistory: (taskId: number) =>
    api<WCHistoryEntry[]>(`${BASE}/${taskId}/history`),

  transferTask: (
    taskId: number,
    payload: {
      to_user_id: number;
      reason: string;
      current_progress?: number;
      remaining_work?: string;
      new_deadline?: string;
      transfer_notes?: string;
    }
  ) => {
    const qs = new URLSearchParams();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== undefined && v !== null) qs.append(k, String(v));
    });
    return api(`${BASE}/${taskId}/transfer?${qs.toString()}`, { method: 'POST' });
  },

  getTransfers: (taskId: number) =>
    api<WCTransfer[]>(`${BASE}/${taskId}/transfers`),

  getQuarters: () => api<WCQuarter[]>(`${BASE}/quarters/list`),

  createQuarter: (payload: {
    name: string;
    fiscal_year: number;
    quarter_number: number;
    start_date?: string;
    end_date?: string;
    goals?: string;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== undefined && v !== null) qs.append(k, String(v));
    });
    return api<WCQuarter>(`${BASE}/quarters?${qs.toString()}`, { method: 'POST' });
  },

  updateQuarter: (quarterId: number, payload: {
    name?: string;
    status?: string;
    goals?: string;
    start_date?: string;
    end_date?: string;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== undefined && v !== null) qs.append(k, String(v));
    });
    return api<WCQuarter>(`${BASE}/quarters/${quarterId}?${qs.toString()}`, { method: 'PUT' });
  },

  getPerformance: (userId: number, quarterId?: number) => {
    const qs = quarterId ? `?quarter_id=${quarterId}` : '';
    return api<WCPerformance>(`${BASE}/performance/${userId}${qs}`);
  },

  getComments: (taskId: number) =>
    api<TaskComment[]>(`${BASE}/${taskId}/comments`),

  addComment: (
    taskId: number,
    payload: {
      content: string;
      parent_id?: number | null;
      is_followup_completed?: boolean;
  completed_by_name?: string | null;
  completed_at?: string | null;
      attachments?: { name?: string; filename?: string; url: string; s3_key?: string }[];
    }
  ) =>
    api<TaskComment>(`${BASE}/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateComment: (
    taskId: number,
    commentId: number,
    payload: {
      content?: string;
      is_followup_completed?: boolean;
  completed_by_name?: string | null;
  completed_at?: string | null;
    }
  ) =>
    api<TaskComment>(`${BASE}/${taskId}/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  uploadAttachment: async (taskId: number, file: File) => {
    let token = '';
    if (typeof window !== 'undefined') {
      token = localStorage.getItem('auth_token') || '';
    }
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${BASE}/${taskId}/comments/upload`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Upload failed' }));
      throw new Error(err.detail || err.message || 'Upload failed');
    }
    const json = await res.json();
    return json.data ?? json;
  },
};

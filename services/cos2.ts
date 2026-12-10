import type {
  Cos2CalendarResponse,
  Cos2Me,
  Cos2MyDayResponse,
  Cos2PeopleResponse,
  Cos2PrioritiesResponse,
  Cos2Priority,
  Cos2SearchResponse,
  Cos2SheetResponse,
  Cos2Task,
  Cos2TaskDetailResponse,
  Cos2TaskState,
  Cos2TeamTodayResponse,
  Cos2TreeResponse,
} from '@/types/cos2';

export class Cos2ApiError extends Error {
  status: number;
  latestTask?: Cos2Task;

  constructor(message: string, status: number, latestTask?: Cos2Task) {
    super(message);
    this.name = 'Cos2ApiError';
    this.status = status;
    this.latestTask = latestTask;
  }
}

function getToken(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('auth_token') || '';
}

export function makeClientKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cos2-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; task?: Cos2Task };
  detail?: string | Array<{ msg?: string }>;
  task?: Cos2Task;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch(`/api/v2${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    // empty body
  }

  if (res.ok) {
    return parsed as T;
  }

  const errObj = (parsed ?? {}) as ErrorEnvelope;
  let message = `Request failed (${res.status})`;
  if (errObj.error?.message) {
    message = errObj.error.message;
  } else if (typeof errObj.detail === 'string') {
    message = errObj.detail;
  } else if (Array.isArray(errObj.detail) && errObj.detail[0]?.msg) {
    message = errObj.detail[0].msg;
  }

  const latestTask = errObj.error?.task ?? errObj.task;
  throw new Cos2ApiError(message, res.status, latestTask);
}

export const cos2Service = {
  getMe: () => request<Cos2Me>('GET', '/me'),
  getMyDay: (date?: string) => request<Cos2MyDayResponse>('GET', date ? `/me/day?date=${encodeURIComponent(date)}` : '/me/day'),
  getTeamToday: (deptId?: number | null, date?: string) => {
    const params = new URLSearchParams();
    if (deptId != null) params.set('dept', String(deptId));
    if (date) params.set('date', date);
    const q = params.toString();
    return request<Cos2TeamTodayResponse>('GET', `/team/today${q ? `?${q}` : ''}`);
  },
  getPriorities: (mine = false) => request<Cos2PrioritiesResponse>('GET', `/priorities?mine=${mine ? 'true' : 'false'}`),
  getPeople: (deptId?: number | null) =>
    request<Cos2PeopleResponse>('GET', deptId != null ? `/people?dept=${deptId}` : '/people'),
  getTree: () => request<Cos2TreeResponse>('GET', '/tree'),
  getCalendar: (view: 'day' | 'week' | 'month', date?: string, personId?: number | null, deptId?: number | null) => {
    const params = new URLSearchParams({ view });
    if (date) params.set('date', date);
    if (personId != null) params.set('person', String(personId));
    if (deptId != null) params.set('dept', String(deptId));
    return request<Cos2CalendarResponse>('GET', `/calendar?${params.toString()}`);
  },
  getSheet: (opts: {
    state?: Cos2TaskState;
    owner?: number;
    dept?: number;
    q?: string;
    late?: boolean;
    cameUp?: boolean;
    cursor?: string;
    limit?: number;
  } = {}) => {
    const params = new URLSearchParams();
    if (opts.state) params.set('state', opts.state);
    if (opts.owner != null) params.set('owner', String(opts.owner));
    if (opts.dept != null) params.set('dept', String(opts.dept));
    if (opts.q) params.set('q', opts.q);
    if (opts.late) params.set('late', 'true');
    if (opts.cameUp !== undefined) params.set('came_up', String(opts.cameUp));
    if (opts.cursor) params.set('cursor', opts.cursor);
    if (opts.limit) params.set('limit', String(opts.limit));
    const q = params.toString();
    return request<Cos2SheetResponse>('GET', `/sheet${q ? `?${q}` : ''}`);
  },
  getSheetAll: async (
    opts: {
      state?: Cos2TaskState;
      owner?: number;
      dept?: number;
      q?: string;
      late?: boolean;
      cameUp?: boolean;
    } = {},
    maxPages = 6
  ): Promise<Cos2SheetResponse> => {
    const allRows: Cos2Task[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < maxPages; page += 1) {
      const res = await cos2Service.getSheet({ ...opts, cursor, limit: 200 });
      allRows.push(...res.rows);
      if (!res.next_cursor) {
        return { rows: allRows, next_cursor: null };
      }
      cursor = res.next_cursor;
    }
    return { rows: allRows, next_cursor: cursor ?? null };
  },
  search: (q: string) => request<Cos2SearchResponse>('GET', `/search?q=${encodeURIComponent(q)}`),
  getTaskDetail: (code: string) => request<Cos2TaskDetailResponse>('GET', `/tasks/${encodeURIComponent(code)}`),

  // Task Actions
  createTask: (payload: {
    title: string;
    description?: string;
    owner_id?: number;
    plan_date?: string | null;
    due_date?: string | null;
    priority?: Cos2Priority | null;
    dept_id?: number;
    objective_id?: number;
    parent_code?: string;
    plan_start?: string;
    plan_end?: string;
  }) =>
    request<Cos2Task>('POST', '/tasks', {
      ...payload,
      client_key: makeClientKey(),
    }),

  patchTask: (
    code: string,
    payload: {
      version: number;
      reason?: string;
      title?: string;
      description?: string;
      plan_date?: string | null;
      start_date?: string | null;
      due_date?: string | null;
      estimate_minutes?: number | null;
    }
  ) => request<Cos2Task>('PATCH', `/tasks/${encodeURIComponent(code)}`, payload),

  startTask: (code: string) => request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/start`),
  pauseTask: (code: string) => request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/pause`),
  completeTask: (code: string, at?: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/complete`, at ? { at } : {}),
  reopenTask: (code: string, reason?: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/reopen`, reason ? { reason } : {}),
  setState: (code: string, state: Cos2TaskState) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/state`, { state }),
  moveTask: (code: string, to: string | null, reason: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/move`, { to, reason }),
  handoverTask: (code: string, toUserId: number, reason: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/handover`, { to_user_id: toUserId, reason }),
  blockTask: (code: string, reason: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/block`, { reason }),
  unblockTask: (code: string, reason?: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/unblock`, reason ? { reason } : {}),
  setPriority: (code: string, priority: Cos2Priority | null, version?: number, note?: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/priority`, { priority, version, note }),
  ackPriority: (code: string) => request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/priority/ack`),

  planTasks: (payload: { codes: string[]; date: string | null; start?: string | null; end?: string | null; reason?: string }) =>
    request<{ tasks: Cos2Task[] }>('POST', '/plan', payload),

  addComment: (code: string, text: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/comments`, { text }),
  addChecklist: (code: string, title: string) =>
    request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/checklist`, { title }),
  toggleChecklist: (code: string, itemId: number, done: boolean) =>
    request<Cos2Task>('PATCH', `/tasks/${encodeURIComponent(code)}/checklist/${itemId}`, { done }),

  addSession: (
    code: string,
    payload: { started_at: string; ended_at: string; user_id?: number; note?: string }
  ) => request<Cos2Task>('POST', `/tasks/${encodeURIComponent(code)}/sessions`, payload),

  logCameUp: (payload: {
    title: string;
    since: string;
    until?: string;
    move_codes: string[];
    priority?: Cos2Priority;
  }) =>
    request<{ task: Cos2Task; moved: Cos2Task[] }>('POST', '/came-up', {
      ...payload,
      client_key: makeClientKey(),
    }),

  setPin: (kind: 'user' | 'task', targetId: number, pinned: boolean) =>
    request<{ kind: string; target_id: number; pinned: boolean }>('POST', '/pins', {
      kind,
      target_id: targetId,
      pinned,
    }),

  createStreamTicket: () => request<{ ticket: string; expires_in: number }>('POST', '/stream/ticket'),
};

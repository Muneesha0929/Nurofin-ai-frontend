export type Cos2TaskState = 'not_started' | 'in_progress' | 'paused' | 'completed';
export type Cos2Priority = 'P1' | 'P2' | 'P3';
export type Cos2ScheduleBucket = 'Today' | 'Tomorrow' | 'Next Week' | 'Someday';
export type Cos2EntityKind = 'Task' | 'Issue' | 'Department' | 'Project' | 'Meeting';

export const COS2_STATE_LABELS: Record<Cos2TaskState, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  paused: 'Paused',
  completed: 'Completed',
};

export interface Cos2UserRef {
  id: number;
  name: string;
}

export interface Cos2DeptRef {
  id: number;
  name: string;
}

export interface Cos2ObjectiveRef {
  id: number;
  code: string;
  title: string;
}

export interface Cos2Slot {
  start: string;
  end: string | null;
}

export interface Cos2PriorityInfo {
  by_sir: boolean;
  set_by: Cos2UserRef | null;
  set_at: string | null;
  note: string | null;
  inherited_from: string | null;
  inherited_title: string | null;
  from_objective: string | null;
  acknowledged_at: string | null;
}

export interface Cos2MovedInfo {
  from: string | null;
  reason: string;
  count: number;
}

export interface Cos2Task {
  id: number;
  code: string;
  path_code: string | null;
  title: string;
  description: string | null;
  state: Cos2TaskState;
  blocked: boolean;
  blocked_reason: string | null;
  owner: Cos2UserRef | null;
  created_by: Cos2UserRef | null;
  dept: Cos2DeptRef | null;
  parent_code: string | null;
  parent?: { code: string; path_code: string | null; title: string | null } | null;
  objective: Cos2ObjectiveRef | null;
  slot: Cos2Slot | null;
  plan_date: string | null;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  estimate_minutes: number | null;
  taken_minutes: number;
  priority: Cos2Priority | null;
  priority_info: Cos2PriorityInfo | null;
  private: boolean;
  came_up: boolean;
  moved: Cos2MovedInfo | null;
  running_user_ids: number[];
  running_since: string | null;
  late_days: number;
  sort_key: number | null;
  version: number;
  deleted: boolean;
  created_at: string | null;
  updated_at: string | null;
  can_edit?: boolean;
  can?: {
    edit: boolean;
    delete: boolean;
    set_priority: boolean;
    acknowledge: boolean;
    make_private: boolean;
  };
}

export interface Cos2Me {
  id: number;
  name: string;
  email: string;
  role: string;
  is_director: boolean;
  is_hod: boolean;
  dept_ids: number[];
  leads: number[];
  can: {
    runway: boolean;
    set_priority: boolean;
    message_everyone: boolean;
    reset_passwords: boolean;
  };
  open_team: boolean;
  must_change_password: boolean;
  warnings: string[];
  today: string;
}

export interface Cos2SessionBrief {
  id: number;
  user_id: number;
  task_code: string;
  task_path_code: string | null;
  task_title: string;
  started_at: string;
  ended_at: string | null;
  source: 'timer' | 'manual' | 'came_up';
  came_up: boolean;
}

export interface Cos2MyDayResponse {
  date: string;
  columns: {
    today: Cos2Task[];
    tomorrow: Cos2Task[];
    upcoming: Cos2Task[];
    someday: Cos2Task[];
  };
  running: Cos2SessionBrief[];
  forgotten_timers: Cos2SessionBrief[];
  totals: {
    worked_minutes: number;
    done_today: number;
    open_today: number;
  };
  messages: {
    unread: Array<{ id: number; body: string; author_name?: string; created_at: string }>;
    unread_count: number;
  };
}

export interface Cos2Person {
  id: number;
  name: string;
  role: string;
  avatar: string | null;
  dept_ids: number[];
  leads: number[];
  can_assign: boolean;
}

export interface Cos2Department {
  id: number;
  name: string;
  code: string | null;
  hod_id: number | null;
  mine: boolean;
  member_ids?: number[];
}

export interface Cos2TeamPersonToday extends Cos2Person {
  running: Cos2SessionBrief[];
  strip: Cos2SessionBrief[];
  worked_minutes: number;
  done: Cos2Task[];
  planned: Cos2Task[];
  came_up: Cos2Task[];
  moved: Array<{ code: string; title: string; reason: string | null; to: string | null }>;
  blocked: Cos2Task[];
  priorities: Cos2Task[];
  last_active_at: string | null;
  status: 'working' | 'blocked' | 'paused' | 'not_started';
}

export interface Cos2TeamTodayResponse {
  org: {
    directors: number[];
    departments: Cos2Department[];
    no_department: number[];
  };
  date: string;
  dept_id: number | null;
  headline: {
    on_something_now: number;
    people: number;
    worked_minutes: number;
    done_today: number;
    came_up_today: number;
    moved_today: number;
    blocked: number;
    late: number;
  };
  people: Cos2TeamPersonToday[];
  late: Cos2Task[];
}

export interface Cos2SheetResponse {
  rows: Cos2Task[];
  next_cursor: string | null;
}

export interface Cos2PrioritiesResponse {
  P1: Cos2Task[];
  P2: Cos2Task[];
  P3: Cos2Task[];
  done_this_week: Cos2Task[];
  counts: { P1: number; P2: number; P3: number };
  not_acknowledged: number;
  late: number;
  can_set: boolean;
}

export interface Cos2CalendarResponse {
  view: 'day' | 'week' | 'month';
  from: string;
  to: string;
  people: Cos2Person[];
  sessions: Cos2SessionBrief[];
  planned: Cos2Task[];
  worked_minutes: Record<number, Record<string, number>>;
}

export interface Cos2ChecklistItem {
  id: number;
  title: string;
  done: boolean;
  sort_order: number;
}

export interface Cos2Comment {
  id: number;
  user_id: number;
  user_name: string;
  text: string;
  created_at: string;
}

export interface Cos2EventItem {
  id: number;
  type: string;
  at: string;
  actor_id: number | null;
  actor_name: string | null;
  source: string;
  data: Record<string, unknown>;
}

export interface Cos2SessionDetail {
  id: number;
  user_id: number;
  user_name: string;
  started_at: string;
  ended_at: string | null;
  source: string;
  note: string | null;
  can_edit: boolean;
}

export interface Cos2TaskDetailResponse {
  task: Cos2Task;
  checklist: Cos2ChecklistItem[];
  subtasks: Cos2Task[];
  sessions: Cos2SessionDetail[];
  comments: Cos2Comment[];
  history: Cos2EventItem[];
  history_before_2_0: Array<{
    action: string;
    description: string;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
    actor_name: string | null;
  }>;
  links: Array<{ id: number; from_type: string; from_id: number; to_type: string; to_id: number; kind: string }>;
}

export interface Cos2TreeResponse {
  quarter: { fiscal_year: number; quarter: number };
  departments: Array<{ id: number; name: string; code: string | null; hod: Cos2UserRef | null; mine: boolean }>;
  objectives: Array<{
    id: number;
    dept_id: number;
    parent_id: number | null;
    code: string;
    title: string;
    priority: Cos2Priority | null;
    status: string;
    deadline: string | null;
    owner: Cos2UserRef | null;
    open: number;
    done: number;
  }>;
  can_set_priority: boolean;
}

export interface Cos2SearchResponse {
  tasks: Cos2Task[];
  people: Cos2Person[];
}

export interface Cos2PeopleResponse {
  people: Cos2Person[];
  departments: Cos2Department[];
}

export interface Cos2StreamEvent {
  id?: number;
  type: string;
  code?: string;
  out_of_view?: boolean;
  reason?: string;
}

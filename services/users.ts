import { UserProfile as User } from '../types';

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

export interface DepartmentData {
  id: number;
  name: string;
  is_custom: boolean;
  roles: RoleData[];
}

export interface RoleData {
  id: number;
  name: string;
  is_custom: boolean;
  permissions: string[];
}

export interface AvailabilityData {
  status: 'free' | 'partial' | 'busy';
  color: 'green' | 'orange' | 'red';
  count: number;
}

export interface AvailabilityConflict {
  type: 'meeting' | 'task' | 'google_event';
  id: number | string;
  source: string;
  title: string;
  start_time: string;
  end_time: string;
}

export interface AvailabilityAlternative {
  date: string;
  start_time: string;
  end_time: string;
}

export interface UserAvailabilityResponse {
  is_busy: boolean;
  reasons: string[];
  conflicts: AvailabilityConflict[];
  busy_blocks?: { type: string; title: string; start_time: string; end_time: string }[];
  status_color: 'red' | 'green';
  alternative_times: AvailabilityAlternative[];
}

let _cachedUsers: User[] | null = null;
let _cachedAt = 0;
let _inFlight: Promise<User[]> | null = null;

export const usersService = {
  checkAvailability: async (
    userId: string | number,
    date: string,
    startTime: string,
    endTime: string,
    excludeTaskId?: number | null,
    signal?: AbortSignal,
  ): Promise<UserAvailabilityResponse> => {
    const qs = new URLSearchParams({
      date: date.slice(0, 10),
      start_time: startTime.slice(0, 5),
      end_time: endTime.slice(0, 5),
    });
    if (excludeTaskId) qs.append('exclude_task_id', String(excludeTaskId));
    const res = await fetch(`/api/v1/users/${userId}/availability?${qs.toString()}`, {
      headers: getHeaders(),
      signal,
    });
    if (!res.ok) throw new Error('Failed to check availability');
    const json = await res.json();
    return json.data || { is_busy: false, reasons: [], conflicts: [], status_color: 'green', alternative_times: [] };
  },

  getAvailabilityToday: async (): Promise<Record<number, AvailabilityData>> => {
    const res = await fetch('/api/v1/users/availability/today', { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch availability');
    const json = await res.json();
    return json.data || {};
  },

  getUsers: async (role?: string, department?: string): Promise<User[]> => {
    let url = '/api/v1/users';
    const params = new URLSearchParams();
    if (role) params.append('role', role);
    if (department) params.append('department', department);
    params.append('limit', '500');
    if (params.toString()) {
      url += `?${params.toString()}`;
    }

    const res = await fetch(url, { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch users');
    const json = await res.json();
    const mapped: User[] = (json.data || []).map((u: any) => ({
      id: u.id.toString(),
      name: u.full_name || u.username || u.email,
      email: u.email,
      username: u.username,
      role: u.role || 'Member',
      department: u.department,
      avatar: u.profile_picture || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.full_name || u.username || 'U')}`,
      phone: u.phone,
      github: u.github,
      linkedin: u.linkedin,
      is_active: u.is_active,
      skills: [] // Added to conform to UserProfile type
    }));
    if (!role && !department) {
      _cachedUsers = mapped;
      _cachedAt = Date.now();
    }
    return mapped;
  },

  getAllUsersCached: async (force = false): Promise<User[]> => {
    if (!force && _cachedUsers && Date.now() - _cachedAt < 60_000) {
      return _cachedUsers;
    }
    if (_inFlight) return _inFlight;
    _inFlight = usersService.getUsers().finally(() => { _inFlight = null; });
    return _inFlight;
  },

  createUser: async (userData: any): Promise<any> => {
    const res = await fetch('/api/v1/users', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(userData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to create user' }));
      throw new Error(err.detail || 'Failed to create user');
    }
    return res.json();
  },

  updateUser: async (userId: string, userData: any): Promise<any> => {
    const res = await fetch(`/api/v1/users/${userId}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(userData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to update user' }));
      throw new Error(err.detail || 'Failed to update user');
    }
    return res.json();
  },

  deleteUser: async (userId: string): Promise<any> => {
    const res = await fetch(`/api/v1/users/${userId}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to delete user');
    return res.json();
  },

  getDepartments: async (): Promise<DepartmentData[]> => {
    const res = await fetch('/api/v1/users/departments', { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch departments');
    const json = await res.json();
    return json.data || [];
  },

  getDeletedUsers: async (): Promise<any[]> => {
    const res = await fetch('/api/v1/users/deleted', { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch deleted users');
    const json = await res.json();
    return (json.data || []).map((u: any) => ({
      id: u.id,
      original_user_id: u.original_user_id,
      name: u.full_name || u.username || 'Unknown',
      username: u.username,
      email: u.email,
      role: u.role || 'Employee',
      department: u.department,
      phone: u.phone,
      github: u.github,
      linkedin: u.linkedin,
      avatar: u.profile_picture || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.full_name || u.username || 'U')}`,
      joined_at: u.created_at,
      deleted_at: u.deleted_at,
    }));
  },


  createDepartment: async (name: string): Promise<DepartmentData> => {
    const res = await fetch('/api/v1/users/departments', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to create department' }));
      throw new Error(err.detail || 'Failed to create department');
    }
    const json = await res.json();
    return json.data;
  },

  createRole: async (deptId: number, name: string, permissions: string[] = []): Promise<RoleData> => {
    const res = await fetch(`/api/v1/users/departments/${deptId}/roles`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name, permissions })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to create role' }));
      throw new Error(err.detail || 'Failed to create role');
    }
    const json = await res.json();
    return json.data;
  },

  updateRolePermissions: async (deptId: number, roleId: number, permissions: string[]): Promise<any> => {
    const res = await fetch(`/api/v1/users/departments/${deptId}/roles/${roleId}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(permissions)
    });
    if (!res.ok) throw new Error('Failed to update role permissions');
    return res.json();
  },

  deleteDepartment: async (deptId: number): Promise<any> => {
    const res = await fetch(`/api/v1/users/departments/${deptId}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to delete department');
    return res.json();
  },

  deleteRole: async (deptId: number, roleId: number): Promise<any> => {
    const res = await fetch(`/api/v1/users/departments/${deptId}/roles/${roleId}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to delete role');
    return res.json();
  }
};

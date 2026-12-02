export type SolutionChoice = 'using_now' | 'interested' | 'not_needed';

export interface FeedbackSubmissionPayload {
  name: string;
  designation?: string;
  company: string;
  industry?: string;
  email: string;
  phone?: string;
  tenure?: string;
  pain_points: string[];
  biggest_pain_point?: string;
  overall_rating: number;
  area_ratings: Record<string, number>;
  liked_most?: string;
  improve_first?: string;
  desired_features: string[];
  other_feature_request?: string;
  nps_score: number;
  nps_reason?: string;
  referral_contact_name?: string;
  referral_contact_info?: string;
  testimonial?: string;
  testimonial_consent: boolean;
  solutions_feedback: Record<string, SolutionChoice>;
  other_solution_request?: string;
  arrange_demo: boolean;
}

export interface FeedbackSubmission extends FeedbackSubmissionPayload {
  id: number;
  submitted_at: string;
}

export interface FeedbackLinkItem {
  id: number;
  token: string;
  client_name: string | null;
  client_email: string | null;
  status: 'active' | 'submitted' | 'expired' | 'revoked';
  created_at: string;
  expires_at: string;
  used_at: string | null;
  is_revoked: boolean;
  submission: FeedbackSubmission | null;
}

export interface PublicFeedbackLinkInfo {
  client_name: string | null;
  client_email: string | null;
  expires_at: string;
  remaining_seconds: number;
}

export class PublicLinkError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function authHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const feedbackService = {
  async listLinks(): Promise<FeedbackLinkItem[]> {
    const res = await fetch('/api/v1/feedback/links', {
      headers: authHeaders(),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body?.detail || 'Failed to load client feedback links');
    }
    return body.data || [];
  },

  async createLink(payload: { client_name?: string; client_email?: string }): Promise<FeedbackLinkItem> {
    const res = await fetch('/api/v1/feedback/links', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body?.detail || 'Failed to generate feedback link');
    }
    return body.data;
  },

  async revokeLink(id: number): Promise<FeedbackLinkItem> {
    const res = await fetch(`/api/v1/feedback/links/${id}/revoke`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body?.detail || 'Failed to revoke link');
    }
    return body.data;
  },

  async deleteLink(id: number): Promise<void> {
    const res = await fetch(`/api/v1/feedback/links/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.detail || 'Failed to delete link');
    }
  },

  async downloadExcel(): Promise<void> {
    const res = await fetch('/api/v1/feedback/export.xlsx', {
      headers: authHeaders(),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.detail || 'Failed to export Excel file');
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="?([^"]+)"?/i);
    a.href = url;
    a.download = match ? match[1] : 'nurofin_client_feedback.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async getPublicLink(token: string): Promise<PublicFeedbackLinkInfo> {
    const res = await fetch(`/api/v1/feedback/public/${encodeURIComponent(token)}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = body?.detail;
      const code = typeof detail === 'object' ? detail?.code || 'invalid' : 'invalid';
      const msg = typeof detail === 'object' ? detail?.message || 'Invalid link' : detail || 'Invalid link';
      throw new PublicLinkError(res.status, code, msg);
    }
    return body.data;
  },

  async submitPublicFeedback(token: string, payload: FeedbackSubmissionPayload): Promise<void> {
    const res = await fetch(`/api/v1/feedback/public/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = body?.detail;
      if (typeof detail === 'object' && detail?.code) {
        throw new PublicLinkError(res.status, detail.code, detail.message || 'Link is no longer valid');
      }
      if (Array.isArray(detail)) {
        const firstMsg = detail[0]?.msg || 'Please check the required fields.';
        throw new Error(firstMsg);
      }
      throw new Error(typeof detail === 'string' ? detail : 'Failed to submit feedback');
    }
  },
};

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import {
  FeedbackLinkItem,
  feedbackService,
  FeedbackSubmission,
} from '@/services/feedback';
import {
  AREA_RATING_ITEMS,
  SOLUTION_CHOICE_OPTIONS,
  SOLUTION_GROUPS,
} from '@/lib/feedbackFormConfig';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

function formatTimeLeft(expiresAtIso: string): string {
  const diffMs = new Date(expiresAtIso.endsWith('Z') ? expiresAtIso : `${expiresAtIso}Z`).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours}h ${mins}m left`;
}

function formatUtcTimestamp(iso: string): string {
  const normalized = iso.endsWith('Z') ? iso : `${iso}Z`;
  return new Date(normalized).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function StatusBadge({ link }: { link: FeedbackLinkItem }) {
  if (link.status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25">
        <Clock className="w-3 h-3" />
        Not filled yet · {formatTimeLeft(link.expires_at)}
      </span>
    );
  }
  if (link.status === 'submitted') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
        <Check className="w-3 h-3" />
        Filled
      </span>
    );
  }
  if (link.status === 'revoked') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-500/15 text-slate-400 border border-slate-500/25">
        Revoked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/25">
      Expired
    </span>
  );
}

export default function ClientFeedbackAdminPage() {
  const { userProfile } = useStore();
  const isCeo = (userProfile?.role || '').toLowerCase() === 'ceo';

  const [links, setLinks] = useState<FeedbackLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'links' | 'excel'>('links');

  // Generate link modal
  const [generating, setGenerating] = useState(false);
  const [justCreated, setJustCreated] = useState<FeedbackLinkItem | null>(null);

  // Copy feedback
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  // View submission modal
  const [selectedLink, setSelectedLink] = useState<FeedbackLinkItem | null>(null);

  const loadLinks = useCallback(async (silent = false) => {
    if (!isCeo) {
      setLoading(false);
      return;
    }
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await feedbackService.listLinks();
      setLinks(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load client feedback links');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isCeo]);

  useEffect(() => {
    loadLinks(false);
  }, [loadLinks]);

  useEffect(() => {
    if (!isCeo) return;
    const onFocus = () => loadLinks(true);
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(() => loadLinks(true), 15000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(timer);
    };
  }, [isCeo, loadLinks]);

  const buildPublicUrl = (token: string) => {
    if (typeof window === 'undefined') return `/feedback?token=${token}`;
    return `${window.location.origin}/feedback?token=${token}`;
  };

  const copyLink = async (link: FeedbackLinkItem) => {
    const url = buildPublicUrl(link.token);
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 2000);
  };

  const handleGenerateDirect = async () => {
    setGenerating(true);
    setError(null);
    try {
      const created = await feedbackService.createLink({});
      setJustCreated(created);
      setLinks((prev) => [created, ...prev]);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate feedback link');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (link: FeedbackLinkItem) => {
    try {
      const updated = await feedbackService.revokeLink(link.id);
      setLinks((prev) => prev.map((item) => (item.id === link.id ? updated : item)));
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke link');
    }
  };

  const handleDelete = async (link: FeedbackLinkItem) => {
    try {
      await feedbackService.deleteLink(link.id);
      setLinks((prev) => prev.filter((item) => item.id !== link.id));
    } catch (err: any) {
      setError(err?.message || 'Failed to delete link');
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await feedbackService.downloadExcel();
    } catch (err: any) {
      setError(err?.message || 'Failed to export Excel');
    } finally {
      setExporting(false);
    }
  };

  const stats = useMemo(() => {
    const active = links.filter((l) => l.status === 'active').length;
    const submitted = links.filter((l) => l.submission !== null);
    const avgRating =
      submitted.length > 0
        ? (
            submitted.reduce((sum, l) => sum + (l.submission?.overall_rating || 0), 0) /
            submitted.length
          ).toFixed(1)
        : '—';
    const avgNps =
      submitted.length > 0
        ? (
            submitted.reduce((sum, l) => sum + (l.submission?.nps_score || 0), 0) /
            submitted.length
          ).toFixed(1)
        : '—';
    return { active, submittedCount: submitted.length, avgRating, avgNps };
  }, [links]);

  if (!isCeo) {
    return (
      <div className="p-8 max-w-xl mx-auto">
        <div className="rounded-2xl border border-border-subtle bg-background-secondary p-8 text-center">
          <Lock className="w-8 h-8 text-rose-400 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-text-primary mb-1">CEO Access Only</h1>
          <p className="text-sm text-text-secondary">
            Client Feedback links and responses are restricted to the CEO account.
          </p>
        </div>
      </div>
    );
  }

  const sub: FeedbackSubmission | null = selectedLink?.submission || null;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-blue mb-1">
            <ClipboardCheck className="w-4 h-4" />
            CEO Only · Nurofin GMDI
          </div>
          <h1 className="text-2xl font-bold text-text-primary">Client Feedback Links</h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            Generate single-use 48-hour private feedback links for clients, review submissions, and export to Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadLinks(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-subtle bg-background-secondary hover:bg-background-tertiary text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50 cursor-pointer"
            title="Refresh status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'excel' ? 'links' : 'excel')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'excel'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'border-border-subtle bg-background-secondary hover:bg-background-tertiary text-text-primary'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {activeTab === 'excel' ? 'Back to Links' : `Open Excel (${stats.submittedCount})`}
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || stats.submittedCount === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-border-subtle bg-background-secondary hover:bg-background-tertiary text-xs font-semibold text-text-primary transition-colors disabled:opacity-50 cursor-pointer"
          >
            {exporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Download .xlsx
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateDirect}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-blue hover:opacity-90 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-60 cursor-pointer"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            Generate feedback link
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border-subtle bg-background-secondary p-4">
          <p className="text-xs text-text-secondary">Active 48h Links</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{stats.active}</p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background-secondary p-4">
          <p className="text-xs text-text-secondary">Responses Stored</p>
          <p className="text-2xl font-bold text-text-primary mt-1">{stats.submittedCount}</p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background-secondary p-4">
          <p className="text-xs text-text-secondary">Avg. Overall Rating</p>
          <p className="text-2xl font-bold text-amber-400 mt-1">
            {stats.avgRating}
            {stats.avgRating !== '—' && <span className="text-xs font-normal text-text-secondary"> / 5</span>}
          </p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-background-secondary p-4">
          <p className="text-xs text-text-secondary">Avg. NPS Score</p>
          <p className="text-2xl font-bold text-accent-blue mt-1">
            {stats.avgNps}
            {stats.avgNps !== '—' && <span className="text-xs font-normal text-text-secondary"> / 10</span>}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* View Tabs */}
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('links')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'links'
                ? 'bg-accent-blue text-white'
                : 'text-text-secondary hover:text-text-primary hover:bg-background-secondary'
            }`}
          >
            Links &amp; Filled Status ({links.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'excel'
                ? 'bg-emerald-600 text-white'
                : 'text-text-secondary hover:text-text-primary hover:bg-background-secondary'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel Sheet ({stats.submittedCount})
          </button>
        </div>
        <span className="text-[11px] text-text-secondary hidden sm:inline normal-case">
          Auto-updates when a client submits
        </span>
      </div>

      {/* Main Content */}
      {activeTab === 'excel' ? (
        <div className="rounded-2xl border border-border-subtle bg-background-secondary overflow-hidden normal-case">
          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-sm text-text-secondary">
              <Loader2 className="w-5 h-5 animate-spin" />
              Loading Excel sheet…
            </div>
          ) : stats.submittedCount === 0 ? (
            <div className="p-12 text-center">
              <FileSpreadsheet className="w-9 h-9 text-text-muted mx-auto mb-3 opacity-60" />
              <p className="text-sm font-semibold text-text-primary">No client responses in Excel yet</p>
              <p className="text-xs text-text-secondary mt-1">
                Once a client submits a feedback link, their full row appears here automatically.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[70vh]">
              <table className="w-full border-collapse text-xs text-left whitespace-nowrap">
                <thead className="sticky top-0 z-10 bg-slate-800 text-white">
                  <tr>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">#</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Submitted At</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Your Name</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Designation</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Company</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Industry</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Email</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Phone / WhatsApp</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">How Long With Us</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Business Pain Point</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Overall Rating</th>
                    {AREA_RATING_ITEMS.map((area) => (
                      <th key={area.key} className="px-3 py-2.5 border border-slate-700 font-semibold">
                        {area.label}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Liked Most</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Improve First</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Desired Features</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Other Feature</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">NPS Score</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">NPS Reason</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Referral Name &amp; Co.</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Referral Contact</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Testimonial</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Publish Consent</th>
                    {SOLUTION_GROUPS.flatMap((g) => g.items).map((sol) => (
                      <th key={sol.key} className="px-3 py-2.5 border border-slate-700 font-semibold">
                        {sol.name}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Other Solution</th>
                    <th className="px-3 py-2.5 border border-slate-700 font-semibold">Arrange Demo</th>
                  </tr>
                </thead>
                <tbody>
                  {links
                    .filter((l) => l.submission !== null)
                    .map((link, idx) => {
                      const s = link.submission!;
                      return (
                        <tr
                          key={link.id}
                          onClick={() => setSelectedLink(link)}
                          className="hover:bg-accent-blue/5 cursor-pointer odd:bg-background-primary even:bg-background-secondary"
                          title="Click row to open full card view"
                        >
                          <td className="px-3 py-2 border border-border-subtle font-mono text-text-secondary">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {formatUtcTimestamp(s.submitted_at)}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle font-semibold text-text-primary">
                            {s.name}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {s.designation || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle font-medium text-text-primary">
                            {s.company}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {s.industry || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-primary">
                            {s.email}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {s.phone || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {s.tenure || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle max-w-[300px] truncate text-text-primary">
                            {s.biggest_pain_point || (s.pain_points.length ? s.pain_points.join(', ') : '—')}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle font-bold text-amber-600 dark:text-amber-400">
                            {s.overall_rating} / 5
                          </td>
                          {AREA_RATING_ITEMS.map((area) => (
                            <td
                              key={area.key}
                              className="px-3 py-2 border border-border-subtle text-center text-text-primary"
                            >
                              {s.area_ratings?.[area.key] ?? '—'}
                            </td>
                          ))}
                          <td className="px-3 py-2 border border-border-subtle max-w-[240px] truncate text-text-secondary">
                            {s.liked_most || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle max-w-[240px] truncate text-text-secondary">
                            {s.improve_first || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle max-w-[260px] truncate text-text-secondary">
                            {s.desired_features.length ? s.desired_features.join(', ') : '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle max-w-[220px] truncate text-text-secondary">
                            {s.other_feature_request || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle font-bold text-accent-blue">
                            {s.nps_score} / 10
                          </td>
                          <td className="px-3 py-2 border border-border-subtle max-w-[240px] truncate text-text-secondary">
                            {s.nps_reason || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {s.referral_contact_name || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-secondary">
                            {s.referral_contact_info || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle max-w-[260px] truncate text-text-secondary">
                            {s.testimonial || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle text-text-primary">
                            {s.testimonial_consent ? 'Yes' : 'No'}
                          </td>
                          {SOLUTION_GROUPS.flatMap((g) => g.items).map((sol) => {
                            const val = s.solutions_feedback?.[sol.key];
                            const label =
                              SOLUTION_CHOICE_OPTIONS.find((o) => o.value === val)?.label || '—';
                            return (
                              <td
                                key={sol.key}
                                className="px-3 py-2 border border-border-subtle text-text-primary"
                              >
                                {label}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 border border-border-subtle max-w-[240px] truncate text-text-secondary">
                            {s.other_solution_request || '—'}
                          </td>
                          <td className="px-3 py-2 border border-border-subtle font-semibold text-text-primary">
                            {s.arrange_demo ? 'Yes' : 'No'}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-border-subtle bg-background-secondary overflow-hidden normal-case">
        {loading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-sm text-text-secondary">
            <Loader2 className="w-5 h-5 animate-spin" />
            Loading feedback links…
          </div>
        ) : links.length === 0 ? (
          <div className="p-12 text-center">
            <ClipboardCheck className="w-9 h-9 text-text-muted mx-auto mb-3 opacity-60" />
            <p className="text-sm font-semibold text-text-primary">No feedback links generated yet</p>
            <p className="text-xs text-text-secondary mt-1">
              Click &ldquo;Generate feedback link&rdquo; to create your first 48-hour private link.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Rating</TableHead>
                <TableHead>NPS</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.map((link) => {
                const s = link.submission;
                const displayName = s?.name || link.client_name || 'Pending client response';
                const displayEmail = s?.email || link.client_email || '48h private link';
                return (
                  <TableRow key={link.id}>
                    <TableCell>
                      <div className="text-xs font-semibold text-text-primary">{displayName}</div>
                      <div className="text-[11px] text-text-secondary">{displayEmail}</div>
                    </TableCell>
                    <TableCell>
                      <div className="text-xs text-text-primary">{s?.company || '—'}</div>
                      {s?.designation && (
                        <div className="text-[11px] text-text-secondary">{s.designation}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge link={link} />
                    </TableCell>
                    <TableCell>
                      {s ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
                          <Star className="w-3.5 h-3.5 fill-amber-400" />
                          {s.overall_rating}/5
                        </span>
                      ) : (
                        <span className="text-xs text-text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {s ? (
                        <span className="text-xs font-bold text-accent-blue">{s.nps_score}/10</span>
                      ) : (
                        <span className="text-xs text-text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-[11px] text-text-secondary">
                      {formatUtcTimestamp(link.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {link.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => copyLink(link)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent-blue/10 text-accent-blue hover:bg-accent-blue/20 text-[11px] font-semibold transition-colors cursor-pointer"
                              title="Copy 48h private link"
                            >
                              {copiedId === link.id ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </>
                              )}
                            </button>
                            <a
                              href={buildPublicUrl(link.token)}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-background-tertiary transition-colors"
                              title="Preview form link"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleRevoke(link)}
                              className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/10 transition-colors cursor-pointer"
                              title="Revoke link"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {s && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedLink(link)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('excel')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/10 text-accent-blue hover:bg-blue-500/20 text-[11px] font-semibold transition-colors cursor-pointer"
                              title="Open in Excel Sheet view"
                            >
                              <FileSpreadsheet className="w-3 h-3" />
                              Excel
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDelete(link)}
                          className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
      )}

      {/* Direct Generated Link Modal */}
      <Dialog open={!!justCreated} onOpenChange={(open) => !open && setJustCreated(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>48-Hour Feedback Link Ready</DialogTitle>
            <DialogDescription>
              Copy and send this private link to your client. No login is required, and it locks after one submission or 48 hours.
            </DialogDescription>
          </DialogHeader>

          {justCreated && (
            <div className="space-y-4 pt-2">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
                <p className="text-xs font-semibold text-emerald-400">
                  Direct feedback URL
                </p>
                <p className="text-xs font-mono break-all normal-case text-text-primary bg-background-primary p-2.5 rounded-lg border border-border-subtle">
                  {buildPublicUrl(justCreated.token)}
                </p>
                <p className="text-[11px] text-text-secondary">
                  Expires: {formatUtcTimestamp(justCreated.expires_at)}
                </p>
              </div>
              <DialogFooter>
                <button
                  type="button"
                  onClick={() => copyLink(justCreated)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent-blue text-white text-xs font-semibold cursor-pointer"
                >
                  {copiedId === justCreated.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy link
                    </>
                  )}
                </button>
                <a
                  href={buildPublicUrl(justCreated.token)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-subtle text-xs font-semibold text-text-primary hover:bg-background-tertiary"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open
                </a>
                <button
                  type="button"
                  onClick={() => setJustCreated(null)}
                  className="px-3.5 py-2 rounded-lg border border-border-subtle text-xs font-semibold text-text-secondary cursor-pointer"
                >
                  Done
                </button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Response Detail Modal */}
      <Dialog open={!!selectedLink && !!sub} onOpenChange={(open) => !open && setSelectedLink(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto normal-case">
          {sub && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {sub.name} — {sub.company}
                </DialogTitle>
                <DialogDescription>
                  Submitted {formatUtcTimestamp(sub.submitted_at)} · {sub.email}
                  {sub.phone ? ` · ${sub.phone}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5 text-xs pt-2">
                {/* 1 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-text-secondary block">Designation</span>
                    <span className="font-semibold text-text-primary">{sub.designation || '—'}</span>
                  </div>
                  <div>
                    <span className="text-text-secondary block">Industry</span>
                    <span className="font-semibold text-text-primary">{sub.industry || '—'}</span>
                  </div>
                  <div>
                    <span className="text-text-secondary block">Tenure</span>
                    <span className="font-semibold text-text-primary">{sub.tenure || '—'}</span>
                  </div>
                </div>

                {/* 2 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-text-primary">2. Business Pain Points</p>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent-blue/10 text-accent-blue border border-accent-blue/20">
                      Business Perspective
                    </span>
                  </div>
                  {sub.biggest_pain_point ? (
                    <p className="text-text-primary bg-background-secondary p-3 rounded-lg border border-border-subtle leading-relaxed">
                      {sub.biggest_pain_point}
                    </p>
                  ) : (
                    <p className="text-text-secondary italic">No business pain point written</p>
                  )}
                  {sub.pain_points.length > 0 && (
                    <p className="text-[11px] text-text-secondary">
                      Legacy selected tags: {sub.pain_points.join(', ')}
                    </p>
                  )}
                </div>

                {/* 3 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-text-primary">3. Ratings</p>
                    <span className="font-bold text-amber-400">Overall: {sub.overall_rating} / 5</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {AREA_RATING_ITEMS.map((area) => (
                      <div key={area.key} className="rounded-lg border border-border-subtle px-2.5 py-2">
                        <div className="text-[11px] text-text-secondary">{area.label}</div>
                        <div className="font-bold text-text-primary">
                          {sub.area_ratings?.[area.key] ?? '—'} / 5
                        </div>
                      </div>
                    ))}
                  </div>
                  {sub.liked_most && (
                    <p><span className="text-text-secondary font-semibold">Liked most:</span> {sub.liked_most}</p>
                  )}
                  {sub.improve_first && (
                    <p><span className="text-text-secondary font-semibold">Improve first:</span> {sub.improve_first}</p>
                  )}
                </div>

                {/* 4 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 space-y-2">
                  <p className="font-bold text-text-primary">4. Desired Features</p>
                  <p className="text-text-secondary">
                    {sub.desired_features.length > 0 ? sub.desired_features.join(', ') : 'None selected'}
                  </p>
                  {sub.other_feature_request && (
                    <p><span className="text-text-secondary font-semibold">Other:</span> {sub.other_feature_request}</p>
                  )}
                </div>

                {/* 5 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-text-primary">5. Recommendation (NPS)</p>
                    <span className="font-bold text-accent-blue">{sub.nps_score} / 10</span>
                  </div>
                  {sub.nps_reason && (
                    <p><span className="text-text-secondary font-semibold">Reason:</span> {sub.nps_reason}</p>
                  )}
                  {(sub.referral_contact_name || sub.referral_contact_info) && (
                    <p>
                      <span className="text-text-secondary font-semibold">Referral:</span>{' '}
                      {[sub.referral_contact_name, sub.referral_contact_info].filter(Boolean).join(' — ')}
                    </p>
                  )}
                </div>

                {/* 6 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 space-y-2">
                  <p className="font-bold text-text-primary">6. Testimonial</p>
                  <p className="text-text-primary italic">
                    {sub.testimonial ? `"${sub.testimonial}"` : 'No testimonial provided'}
                  </p>
                  <p className="text-[11px] text-text-secondary">
                    Publish consent: <span className="font-semibold">{sub.testimonial_consent ? 'Yes' : 'No'}</span>
                  </p>
                </div>

                {/* 7 */}
                <div className="rounded-xl border border-border-subtle bg-background-primary p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-text-primary">7. Our Solutions</p>
                    <span className="text-[11px] font-semibold text-text-secondary">
                      Demo requested: {sub.arrange_demo ? 'Yes' : 'No'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SOLUTION_GROUPS.flatMap((g) => g.items).map((sol) => {
                      const val = sub.solutions_feedback?.[sol.key];
                      const label =
                        SOLUTION_CHOICE_OPTIONS.find((o) => o.value === val)?.label || '—';
                      return (
                        <div
                          key={sol.key}
                          className="flex items-center justify-between rounded-lg border border-border-subtle px-2.5 py-1.5"
                        >
                          <span className="text-text-secondary">{sol.name}</span>
                          <span className="font-semibold text-text-primary">{label}</span>
                        </div>
                      );
                    })}
                  </div>
                  {sub.other_solution_request && (
                    <p><span className="text-text-secondary font-semibold">Other solution:</span> {sub.other_solution_request}</p>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

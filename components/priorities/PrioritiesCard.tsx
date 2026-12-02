'use client';

// "Priorities" card on the Overview: open P1 and P2 objectives (P3 tucked away).
// The CEO sees everything that is prioritised across departments; everyone else sees what concerns them.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronLeft, ChevronRight, Flag, Pin, Plus, UserCheck } from 'lucide-react';
import { cn } from '@/utils/cn';
import { PriorityItem, prioritiesService } from '@/services/timeline';
import { CodeChip } from '@/components/timeline/CodeChip';
import { PriorityBadge } from '@/components/timeline/PriorityChip';
import { DeadlineBadge } from '@/components/timeline/DeadlineBadge';
import { workcenterService } from '@/services/workcenter';

type FilterMode = 'all' | 'scheduled' | 'unscheduled' | 'stale3d';

function getWeekBounds(offsetWeeks: number) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day === 0 ? -6 : 1 - day) + offsetWeeks * 7;
  const start = new Date(now);
  start.setDate(now.getDate() + diffToMon);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

function daysBetween(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null;
  const d1 = new Date(a);
  const d2 = new Date(b);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

function Row({
  item,
  onOpen,
  isPinned,
  onTogglePin,
  canPin,
  users,
  onReassign,
}: {
  item: PriorityItem;
  onOpen: () => void;
  isPinned: boolean;
  onTogglePin: () => void;
  canPin: boolean;
  users: { id: number; name: string }[];
  onReassign: (userId: number) => void;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(item.progress || 0)));
  const done = item.status === 'done';
  const anyItem = item as any;
  const todayIso = new Date().toISOString().slice(0, 10);
  const overdueDays = !done && item.deadline && item.deadline.slice(0, 10) < todayIso
    ? daysBetween(item.deadline.slice(0, 10), todayIso)
    : null;
  const extendedDays = anyItem.original_deadline && item.deadline
    ? daysBetween(anyItem.original_deadline.slice(0, 10), item.deadline.slice(0, 10))
    : null;

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}
      className="group flex flex-wrap sm:flex-nowrap items-center gap-2.5 rounded-xl px-2.5 py-2 cursor-pointer hover:bg-[var(--bg-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40 transition-colors"
    >
      <PriorityBadge p={item.priority} />
      <span className="w-[76px] shrink-0"><CodeChip code={item.full_code} size="xs" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-text-primary truncate" title={item.title}>{item.title}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
          <span className="truncate">{item.department.name}{item.owner ? ` · ${item.owner.name}` : ''}</span>
          {overdueDays && overdueDays > 0 ? (
            <span className="px-1.5 py-0.2 rounded bg-accent-red/10 text-accent-red font-semibold">{overdueDays}d overdue</span>
          ) : null}
          {extendedDays && extendedDays > 0 ? (
            <span className="px-1.5 py-0.2 rounded bg-accent-orange/10 text-accent-orange font-semibold">+{extendedDays}d extended</span>
          ) : null}
          {done && anyItem.actual_completion_date ? (
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 font-semibold">
              Completed {String(anyItem.actual_completion_date).slice(0, 16).replace('T', ' ')}
            </span>
          ) : null}
        </div>
      </div>

      {/* Inline Edit Assignee */}
      <div className="shrink-0" onClick={e => e.stopPropagation()}>
        <select
          aria-label="Edit assignee"
          value={item.owner?.id ?? ''}
          onChange={e => { if (e.target.value) onReassign(Number(e.target.value)); }}
          className="text-[11px] rounded-lg border border-border-subtle bg-background-secondary px-1.5 py-1 text-text-secondary hover:text-text-primary outline-none max-w-[110px]"
        >
          <option value="">{item.owner?.name || 'Assign...'}</option>
          {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>

      {/* Create Sub-task via Global Task Bar */}
      <button
        type="button"
        title="Create Sub-task in Global Task Bar"
        onClick={e => {
          e.stopPropagation();
          window.dispatchEvent(new CustomEvent('cos:create-subtask', { detail: { parentId: item.objective_id, parentTitle: item.title } }));
        }}
        className="shrink-0 inline-flex items-center gap-0.5 rounded-lg border border-border-subtle px-1.5 py-1 text-[11px] font-medium text-text-secondary hover:text-accent-blue hover:border-accent-blue/40"
      >
        <Plus size={11} /> Sub
      </button>

      {/* Pin / Unpin */}
      {canPin && (
        <button
          type="button"
          title={isPinned ? 'Unpin priority' : 'Pin priority to top'}
          onClick={e => { e.stopPropagation(); onTogglePin(); }}
          className={cn(
            'shrink-0 p-1 rounded-lg transition-colors',
            isPinned ? 'text-accent-blue bg-accent-blue/10' : 'text-text-secondary hover:text-text-primary opacity-60 group-hover:opacity-100'
          )}
        >
          <Pin size={13} />
        </button>
      )}

      <div className="hidden sm:flex items-center gap-1.5 w-[72px] shrink-0" title={`${pct}% done`}>
        <div className="h-1.5 flex-1 rounded-full bg-border-subtle/70 overflow-hidden">
          <div className={cn('h-full rounded-full', done ? 'bg-accent-green' : 'bg-accent-blue')} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[11px] text-text-secondary tabular-nums w-7 text-right">{pct}%</span>
      </div>

      <div className="shrink-0" onClick={e => e.stopPropagation()}>
        <DeadlineBadge entity="objective" id={item.objective_id} deadline={item.deadline} originalDeadline={anyItem.original_deadline} done={done} canEdit={false} title={`${item.full_code} ${item.title}`} />
      </div>
      <ChevronRight size={14} className="shrink-0 text-text-secondary opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden />
    </div>
  );
}

export function PrioritiesCard({ isCeo }: { isCeo: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<PriorityItem[] | null>(null);
  const [showP3, setShowP3] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [weekOffset, setWeekOffset] = useState(0);
  const [pinnedIds, setPinnedIds] = useState<number[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(localStorage.getItem('cos_pinned_priorities') || '[]'); } catch { return []; }
  });
  const [pinDelegates, setPinDelegates] = useState<number[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(localStorage.getItem('cos_pin_delegates') || '[]'); } catch { return []; }
  });
  const [showDelegateMenu, setShowDelegateMenu] = useState(false);
  const [users, setUsers] = useState<{ id: number; name: string }[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await prioritiesService.mine();
      setItems(r.items || []);
    } catch {
      setItems(prev => prev ?? []);
    }
  }, []);

  useEffect(() => {
    load();
    const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') || '' : '';
    if (token) {
      fetch('/api/v1/users?limit=200', { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.json())
        .then(j => setUsers((j.data || []).map((u: any) => ({ id: Number(u.id), name: u.full_name || u.name || u.email }))))
        .catch(() => {});
    }
    const refresh = () => load();
    window.addEventListener('cos:changed', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('cos:changed', refresh); window.removeEventListener('focus', refresh); };
  }, [load]);

  const togglePin = (id: number) => {
    setPinnedIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [id, ...prev];
      localStorage.setItem('cos_pinned_priorities', JSON.stringify(next));
      return next;
    });
  };

  const toggleDelegate = (userId: number) => {
    setPinDelegates(prev => {
      const next = prev.includes(userId) ? prev.filter(x => x !== userId) : [...prev, userId];
      localStorage.setItem('cos_pin_delegates', JSON.stringify(next));
      return next;
    });
  };

  const handleReassign = async (item: PriorityItem, userId: number) => {
    try {
      if ((item as any).entity === 'task') {
        await workcenterService.updateTask(item.objective_id, { assigned_to_id: userId } as any);
      } else {
        const token = localStorage.getItem('auth_token') || '';
        await fetch(`/api/v1/department-targets/objectives/${item.objective_id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ owner_id: userId }),
        });
      }
      window.dispatchEvent(new Event('cos:changed'));
      load();
    } catch {}
  };

  const filteredItems = useMemo(() => {
    if (!items) return [];
    const { start, end } = getWeekBounds(weekOffset);
    const todayIso = new Date().toISOString().slice(0, 10);
    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;

    return items
      .filter(i => {
        const anyI = i as any;
        const isSched = Boolean(anyI.scheduled_date || anyI.scheduled_start_time);
        if (filterMode === 'scheduled' && !isSched) return false;
        if (filterMode === 'unscheduled' && isSched) return false;
        if (filterMode === 'stale3d') {
          const updatedAt = anyI.updated_at ? new Date(anyI.updated_at).getTime() : 0;
          if (updatedAt > threeDaysAgo) return false;
        }
        if (weekOffset !== 0 && i.deadline) {
          const d = new Date(i.deadline);
          if (!isNaN(d.getTime()) && (d < start || d > end)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPin = pinnedIds.includes(a.objective_id) ? 0 : 1;
        const bPin = pinnedIds.includes(b.objective_id) ? 0 : 1;
        if (aPin !== bPin) return aPin - bPin;
        const aToday = a.deadline?.slice(0, 10) === todayIso ? 0 : 1;
        const bToday = b.deadline?.slice(0, 10) === todayIso ? 0 : 1;
        return aToday - bToday;
      });
  }, [items, filterMode, weekOffset, pinnedIds]);

  if (items === null) return null;
  const pinnedList = filteredItems.filter(i => pinnedIds.includes(i.objective_id));
  const unpinnedList = filteredItems.filter(i => !pinnedIds.includes(i.objective_id));
  const top = unpinnedList.filter(i => i.priority === 'P1' || i.priority === 'P2');
  const low = unpinnedList.filter(i => i.priority === 'P3');

  if (!isCeo && items.length === 0) return null;

  return (
    <section className="bg-background-secondary border border-border-subtle rounded-2xl p-3.5 sm:p-4 normal-case space-y-2.5" aria-label="Priorities">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="flex items-center gap-2 text-[14px] font-bold text-text-primary">
          <Flag size={14} className="text-accent-red" />Priorities
          {items.length > 0 && <span className="text-[11.5px] font-medium text-text-secondary">{isCeo ? 'across all departments' : 'for you'}</span>}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {/* Week Navigation */}
          <div className="inline-flex items-center rounded-lg border border-border-subtle bg-[var(--bg-primary)] text-[11px]">
            <button type="button" onClick={() => setWeekOffset(w => w - 1)} className="px-2 py-1 hover:text-text-primary text-text-secondary" title="Previous Week"><ChevronLeft size={12} /></button>
            <button type="button" onClick={() => setWeekOffset(0)} className="px-2 py-1 font-semibold text-text-primary">
              {weekOffset === 0 ? 'This Week' : weekOffset < 0 ? `${Math.abs(weekOffset)}w ago` : `+${weekOffset}w`}
            </button>
            <button type="button" onClick={() => setWeekOffset(w => w + 1)} className="px-2 py-1 hover:text-text-primary text-text-secondary" title="Next Week"><ChevronRight size={12} /></button>
          </div>

          {isCeo && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowDelegateMenu(v => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2 py-1 text-[11px] font-semibold text-text-secondary hover:text-text-primary"
              >
                <UserCheck size={12} /> Pinning Access
              </button>
              {showDelegateMenu && (
                <div className="absolute right-0 mt-1 w-56 rounded-xl border border-border-subtle bg-background-secondary shadow-xl p-2 z-50 max-h-60 overflow-y-auto">
                  <div className="text-[11px] font-bold text-text-secondary px-1.5 pb-1">Allow user to pin for CEO:</div>
                  {users.map(u => (
                    <label key={u.id} className="flex items-center gap-2 px-1.5 py-1 text-xs hover:bg-[var(--bg-primary)] rounded cursor-pointer">
                      <input type="checkbox" checked={pinDelegates.includes(u.id)} onChange={() => toggleDelegate(u.id)} />
                      <span className="truncate">{u.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          {isCeo && (
            <Link href="/workcenter?tab=objectives" className="text-[12px] font-semibold text-accent-blue hover:underline">
              Set priorities
            </Link>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        {([
          ['all', 'All'],
          ['scheduled', 'Scheduled'],
          ['unscheduled', 'Not Scheduled'],
          ['stale3d', 'No Update (3+ Days)'],
        ] as [FilterMode, string][]).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => setFilterMode(mode)}
            className={cn(
              'px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors',
              filterMode === mode
                ? 'bg-accent-blue text-white border-accent-blue'
                : 'bg-[var(--bg-primary)] text-text-secondary border-border-subtle hover:text-text-primary'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredItems.length === 0 ? (
        <p className="px-1 py-2 text-[13px] text-text-secondary">No priorities match the current filter/week.</p>
      ) : (
        <div className="space-y-1">
          {pinnedList.length > 0 && (
            <div className="rounded-xl bg-accent-blue/5 border border-accent-blue/20 p-1.5 mb-2">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-accent-blue px-2 py-0.5">Pinned</div>
              {pinnedList.map(i => (
                <Row
                  key={`pin-${i.objective_id}`}
                  item={i}
                  onOpen={() => router.push(i.link)}
                  isPinned={true}
                  onTogglePin={() => togglePin(i.objective_id)}
                  canPin={isCeo || pinDelegates.length > 0}
                  users={users}
                  onReassign={uid => handleReassign(i, uid)}
                />
              ))}
            </div>
          )}

          {top.map(i => (
            <Row
              key={i.objective_id}
              item={i}
              onOpen={() => router.push(i.link)}
              isPinned={false}
              onTogglePin={() => togglePin(i.objective_id)}
              canPin={isCeo || pinDelegates.length > 0}
              users={users}
              onReassign={uid => handleReassign(i, uid)}
            />
          ))}

          {low.length > 0 && (
            <>
              <button type="button" onClick={() => setShowP3(v => !v)}
                className="mt-1 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-semibold text-text-secondary hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40">
                {showP3 ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {showP3 ? 'Hide P3' : `+${low.length} P3`}
              </button>
              {showP3 && low.map(i => (
                <Row
                  key={i.objective_id}
                  item={i}
                  onOpen={() => router.push(i.link)}
                  isPinned={false}
                  onTogglePin={() => togglePin(i.objective_id)}
                  canPin={isCeo || pinDelegates.length > 0}
                  users={users}
                  onReassign={uid => handleReassign(i, uid)}
                />
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}

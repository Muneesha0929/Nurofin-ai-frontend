'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Calendar, ArrowRight } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { workcenterService, WCTask } from '@/services/workcenter';
import { useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { formatISTDate } from '@/utils/date';

export default function CeoWarningPopup() {
  const { userProfile } = useStore();
  const router = useRouter();
  const [warnedTasks, setWarnedTasks] = useState<WCTask[]>([]);
  const [dismissedSession, setDismissedSession] = useState(false);

  const me = userProfile?.id ? String(userProfile.id) : '';
  const isCeo = ['ceo', 'super_admin'].includes((userProfile?.role || '').toLowerCase()) || Number(userProfile?.id) === 1;

  const loadWarned = useCallback(async () => {
    if (!me || isCeo || typeof window === 'undefined' || !localStorage.getItem('auth_token')) return;
    try {
      const list = await workcenterService.getMyWarnedTasks();
      setWarnedTasks(Array.isArray(list) ? list : []);
    } catch {
      // Ignore transient offline errors
    }
  }, [me, isCeo]);

  useEffect(() => {
    if (!me || isCeo) return;
    if (typeof window !== 'undefined' && sessionStorage.getItem(`ceo-warn-ack:${me}`) === '1') {
      setDismissedSession(true);
    }
    loadWarned();
    const onLive = (evt?: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      if (detail?.type === 'task_warned' && Array.isArray(detail?.payload?.task_ids)) {
        setDismissedSession(false);
        if (typeof window !== 'undefined') sessionStorage.removeItem(`ceo-warn-ack:${me}`);
      }
      loadWarned();
    };
    window.addEventListener('task:created', onLive);
    window.addEventListener('app:live_event', onLive);
    return () => {
      window.removeEventListener('task:created', onLive);
      window.removeEventListener('app:live_event', onLive);
    };
  }, [me, isCeo, loadWarned]);

  if (isCeo || dismissedSession || warnedTasks.length === 0) return null;

  const dismissNow = () => {
    setDismissedSession(true);
    if (typeof window !== 'undefined' && me) {
      sessionStorage.setItem(`ceo-warn-ack:${me}`, '1');
    }
  };

  return (
    <Dialog open={true} onOpenChange={open => { if (!open) dismissNow(); }}>
      <DialogContent className="max-w-lg border-accent-red/60 bg-background-primary shadow-2xl z-[9999]">
        <DialogHeader>
          <DialogTitle className="text-lg text-accent-red flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            CEO Warning — Immediate Action Needed
          </DialogTitle>
          <DialogDescription className="text-xs text-text-secondary mt-1">
            The CEO flagged the task(s) below for you to schedule and complete immediately.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-64 overflow-y-auto space-y-2 py-2">
          {warnedTasks.map(t => (
            <div
              key={t.id}
              className="rounded-xl border border-accent-red/30 bg-accent-red/[0.05] p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-sm font-bold text-text-primary truncate">{t.title}</div>
                <div className="text-[11px] text-text-secondary flex items-center gap-2 flex-wrap">
                  <span>{t.deadline ? `Deadline: ${formatISTDate(t.deadline)}` : 'No deadline set'}</span>
                  {t.scheduled_start_time ? (
                    <span className="font-mono text-accent-blue">
                      Slot: {t.scheduled_start_time}–{t.scheduled_end_time || ''}
                    </span>
                  ) : (
                    <span className="font-bold text-accent-red">Not scheduled yet</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissNow();
                  const anyItem = t as any;
                  if (anyItem.kind === 'objective' && anyItem.link) {
                    router.push(anyItem.link);
                  } else {
                    router.push(`/workcenter?task=${t.id}`);
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-accent-red text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 hover:opacity-90 cursor-pointer"
              >
                Open <ArrowRight size={12} />
              </button>
            </div>
          ))}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <button
            type="button"
            onClick={() => {
              dismissNow();
              router.push('/planner');
            }}
            className="px-3.5 py-2 rounded-xl border border-accent-blue text-accent-blue text-xs font-bold inline-flex items-center gap-1.5 hover:bg-accent-blue/10 cursor-pointer"
          >
            <Calendar size={13} /> Schedule in Calendar
          </button>
          <button
            type="button"
            onClick={dismissNow}
            className="px-4 py-2 rounded-xl bg-background-secondary border border-border-subtle text-text-primary text-xs font-bold hover:bg-surface-hover cursor-pointer"
          >
            Acknowledge & Close
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

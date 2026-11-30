'use client';

import React, { useState, useEffect } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { cn } from '@/utils/cn';

interface CompleteTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (extendedTime: string, completionDate: string) => void | Promise<void>;
  taskExtendedTime: string;
  setTaskExtendedTime: (val: string) => void;
  isIssue?: boolean;
}

function localTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CompleteTaskModal({
  isOpen,
  onClose,
  onSubmit,
  taskExtendedTime,
  setTaskExtendedTime,
  isIssue = false,
}: CompleteTaskModalProps) {
  const [completionDate, setCompletionDate] = useState(localTodayISO);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSubmitting(false);
      setSubmitError(null);
      setCompletionDate(localTodayISO());
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    const chosenDate = completionDate && /^\d{4}-\d{2}-\d{2}$/.test(completionDate) ? completionDate : localTodayISO();
    try {
      await onSubmit(taskExtendedTime, chosenDate);
    } catch (err: any) {
      setSubmitError(err?.message || 'Could not save completion status. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickHours = [
    { label: 'On Time (0h)', value: '' },
    { label: '+1 hr', value: '1' },
    { label: '+2 hrs', value: '2' },
    { label: '+3 hrs', value: '3' },
  ];

  return (
    <DialogPrimitive.Root
      open={isOpen}
      onOpenChange={open => {
        if (!open && !submitting) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          onClick={e => e.stopPropagation()}
          className="fixed inset-0 z-[10050] bg-black/60 backdrop-blur-sm pointer-events-auto"
        />
        <DialogPrimitive.Content
          onClick={e => e.stopPropagation()}
          className="fixed left-[50%] top-[50%] z-[10060] translate-x-[-50%] translate-y-[-50%] bg-surface-card border border-border-subtle rounded-xl p-6 shadow-2xl w-[calc(100vw-2rem)] max-w-sm flex flex-col gap-4 pointer-events-auto focus:outline-none"
        >
          <DialogPrimitive.Title className="text-lg font-bold text-text-primary flex items-center gap-2">
            {isIssue ? (
              <>
                <AlertCircle className="w-5 h-5 text-amber-500" />
                <span>Resolve Issue</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5 text-accent-green" />
                <span>Complete Task</span>
              </>
            )}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Confirm the actual completion date and optional extra hours before marking as done.
          </DialogPrimitive.Description>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider">Actual Date of Completion</label>
              <input
                type="date"
                value={completionDate}
                onChange={e => setCompletionDate(e.target.value)}
                required
                className="w-full h-10 bg-background-primary border border-border-subtle rounded-lg px-3 text-sm text-text-primary focus:border-accent-green transition-all"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] text-text-secondary font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-accent-blue" />
                <span>Extended Time (Hours)</span>
              </label>

              {/* 1-Click Quick Options */}
              <div className="grid grid-cols-2 gap-1.5">
                {quickHours.map(opt => {
                  const isSelected = taskExtendedTime === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setTaskExtendedTime(opt.value)}
                      className={cn(
                        'px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-center',
                        isSelected
                          ? 'bg-accent-blue/15 border-accent-blue text-accent-blue shadow-xs font-bold'
                          : 'bg-background-primary border-border-subtle hover:border-accent-blue/40 text-text-secondary hover:text-text-primary'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-1">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="Or custom extra hours (e.g. 1.5)"
                  value={taskExtendedTime}
                  onChange={e => setTaskExtendedTime(e.target.value)}
                  className="w-full h-9 bg-background-primary border border-border-subtle rounded-lg px-3 text-xs text-text-primary focus:border-accent-green transition-all"
                />
              </div>
              <p className="text-[10px] text-text-muted">Select 0h if completed on time, or add extra hours taken.</p>
            </div>
            {submitError && (
              <div className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-3 py-2 text-xs text-accent-red font-medium">
                {submitError}
              </div>
            )}
            <div className="flex gap-2 justify-end mt-2 pt-4 border-t border-border-subtle">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 h-10 text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-lg font-bold transition-all text-xs cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={cn(
                  "px-6 h-10 text-white font-bold rounded-lg shadow-md transition-all text-xs cursor-pointer disabled:opacity-60",
                  isIssue
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-green-500 hover:bg-green-600"
                )}
              >
                {submitting ? 'Saving...' : isIssue ? 'Mark as Resolved' : 'Mark Complete'}
              </button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

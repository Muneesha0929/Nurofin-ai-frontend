'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/utils/cn';
import { usersService } from '@/services/users';

export interface MentionUser {
  id: string | number;
  name: string;
  avatar?: string | null;
  role?: string | null;
  email?: string | null;
}

export interface MentionTextareaProps {
  value: string;
  onChange: (value: string) => void;
  users?: MentionUser[];
  placeholder?: string;
  className?: string;
  rows?: number;
  disabled?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
  autoFocus?: boolean;
  singleLine?: boolean;
  name?: string;
  id?: string;
  'aria-label'?: string;
}

function normalizeUsers(raw: any[]): MentionUser[] {
  const seen = new Set<string>();
  const out: MentionUser[] = [];
  for (const u of raw || []) {
    if (!u || u.is_active === false || u.is_deleted) continue;
    const displayName = (u.name || u.full_name || u.username || u.email || '').trim();
    if (!displayName) continue;
    const key = String(u.id ?? displayName);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: u.id ?? displayName,
      name: displayName,
      avatar: u.avatar || u.profile_picture || null,
      role: u.role || null,
      email: u.email || null,
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

function useResolvedMentionUsers(propUsers?: MentionUser[]): MentionUser[] {
  const [loadedUsers, setLoadedUsers] = useState<MentionUser[]>([]);

  const propHasUsers = Array.isArray(propUsers) && propUsers.length > 0;

  useEffect(() => {
    if (propHasUsers) return;
    let cancelled = false;
    usersService
      .getAllUsersCached()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setLoadedUsers(normalizeUsers(list));
        }
      })
      .catch(() => {
        // Ignore silent lookup failures; caller can still type freely.
      });
    return () => {
      cancelled = true;
    };
  }, [propHasUsers]);

  return useMemo(() => {
    if (propHasUsers) return normalizeUsers(propUsers as any[]);
    return loadedUsers;
  }, [propHasUsers, propUsers, loadedUsers]);
}

export function MentionTextarea({
  value,
  onChange,
  users,
  placeholder,
  className = '',
  rows = 3,
  disabled = false,
  onKeyDown,
  autoFocus = false,
  singleLine = false,
  name,
  id,
  'aria-label': ariaLabel,
}: MentionTextareaProps) {
  const resolvedUsers = useResolvedMentionUsers(users);
  const inputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [showDropdown, setShowDropdown] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStartIndex, setMentionStartIndex] = useState(-1);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const filteredUsers = useMemo(() => {
    const q = mentionQuery.toLowerCase().trim();
    if (!q) return resolvedUsers;
    return resolvedUsers.filter((u) => {
      const n = (u.name || '').toLowerCase();
      const e = (u.email || '').toLowerCase();
      const r = (u.role || '').toLowerCase();
      return n.includes(q) || e.includes(q) || r.includes(q);
    });
  }, [resolvedUsers, mentionQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredUsers.length, mentionQuery]);

  const updateDropdownPosition = useCallback(() => {
    const el = inputRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(260, Math.min(rect.width, 320)), vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
      setCoords({
        left,
        top: rect.bottom + 6,
        width,
        maxHeight: Math.min(240, Math.max(120, spaceBelow)),
      });
    } else {
      setCoords({
        left,
        bottom: vh - rect.top + 6,
        width,
        maxHeight: Math.min(240, Math.max(120, spaceAbove)),
      });
    }
  }, []);

  useEffect(() => {
    if (!showDropdown) return;
    updateDropdownPosition();
    const handleReposition = () => updateDropdownPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [showDropdown, updateDropdownPosition]);

  const checkForMention = (text: string, cursorPos: number) => {
    const textBefore = text.slice(0, cursorPos);
    const match = textBefore.match(/(?:^|[\s([{"'])@([a-zA-Z0-9_.\s-]{0,30})$/);
    if (match) {
      const query = match[1];
      const atIdx = textBefore.lastIndexOf('@');
      setMentionQuery(query);
      setMentionStartIndex(atIdx);
      setShowDropdown(true);
    } else {
      setShowDropdown(false);
      setMentionQuery('');
      setMentionStartIndex(-1);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const newVal = e.target.value;
    onChange(newVal);
    const cursorPos = e.target.selectionStart ?? newVal.length;
    checkForMention(newVal, cursorPos);
  };

  const handleSelectUser = (user: MentionUser) => {
    if (mentionStartIndex === -1 || !inputRef.current) return;
    const cursorPos = inputRef.current.selectionStart ?? value.length;
    const before = value.slice(0, mentionStartIndex);
    const after = value.slice(cursorPos);
    const insertion = `@${user.name} `;
    const newVal = before + insertion + after;
    onChange(newVal);
    setShowDropdown(false);
    setMentionQuery('');
    setMentionStartIndex(-1);

    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const newPos = before.length + insertion.length;
        inputRef.current.setSelectionRange(newPos, newPos);
      }
    });
  };

  const handleKeyDownInternal = (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    if (showDropdown && filteredUsers.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % filteredUsers.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filteredUsers.length) % filteredUsers.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        handleSelectUser(filteredUsers[selectedIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowDropdown(false);
        return;
      }
    }
    onKeyDown?.(e);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(e.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!showDropdown || !dropdownRef.current) return;
    const activeEl = dropdownRef.current.querySelector(`[data-mention-index="${selectedIndex}"]`) as HTMLElement | null;
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, showDropdown]);

  const sharedInputProps = {
    value,
    onChange: handleChange,
    onKeyDown: handleKeyDownInternal,
    onClick: (e: React.MouseEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      const target = e.target as HTMLTextAreaElement | HTMLInputElement;
      checkForMention(value, target.selectionStart ?? value.length);
    },
    placeholder,
    disabled,
    autoFocus,
    name,
    id,
    'aria-label': ariaLabel,
  };

  const dropdownNode =
    mounted && showDropdown && coords
      ? createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
            }}
            className="overflow-y-auto bg-surface-card border border-border-default rounded-xl shadow-2xl z-[10050] py-1"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted border-b border-border-subtle flex items-center justify-between">
              <span>Tag teammate</span>
              <span>{filteredUsers.length}</span>
            </div>
            {filteredUsers.length === 0 ? (
              <div className="px-3 py-2 text-xs text-text-muted">No matching users</div>
            ) : (
              filteredUsers.map((user, idx) => (
                <button
                  key={`${user.id}-${user.name}`}
                  type="button"
                  data-mention-index={idx}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectUser(user);
                  }}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors',
                    idx === selectedIndex
                      ? 'bg-accent-blue/15 text-accent-blue'
                      : 'text-text-primary hover:bg-surface-hover'
                  )}
                >
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.name}
                      className="w-5 h-5 rounded-full object-cover shrink-0 border border-border-subtle"
                    />
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-accent-blue/15 text-accent-blue text-[10px] font-bold flex items-center justify-center shrink-0">
                      {(user.name || '?')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{user.name}</div>
                    {user.role && (
                      <div className="text-[10px] text-text-muted capitalize truncate">
                        {user.role.replace(/_/g, ' ')}
                      </div>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative w-full">
      {singleLine ? (
        <input
          ref={inputRef as React.RefObject<HTMLInputElement>}
          type="text"
          {...sharedInputProps}
          className={cn(
            'w-full px-3 py-1.5 text-sm bg-surface-primary border border-border-subtle rounded-lg focus:outline-none focus:border-accent-blue text-text-primary placeholder:text-text-muted',
            className
          )}
        />
      ) : (
        <textarea
          ref={inputRef as React.RefObject<HTMLTextAreaElement>}
          {...sharedInputProps}
          rows={rows}
          className={cn(
            'w-full px-3 py-2 text-sm bg-surface-primary border border-border-subtle rounded-lg focus:outline-none focus:border-accent-blue text-text-primary placeholder:text-text-muted resize-y',
            className
          )}
        />
      )}
      {dropdownNode}
    </div>
  );
}

/**
 * Helper to render text with @mentions highlighted cleanly in blue pill badges.
 */
export function MentionContent({
  text,
  users,
  className = '',
}: {
  text: string;
  users?: MentionUser[];
  className?: string;
}) {
  const resolvedUsers = useResolvedMentionUsers(users);
  const userNames = useMemo(
    () =>
      resolvedUsers
        .map((u) => u.name)
        .filter(Boolean)
        .sort((a, b) => b.length - a.length),
    [resolvedUsers]
  );

  if (!text) return null;

  const escapedNames = userNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern =
    escapedNames.length > 0
      ? new RegExp(`(@(?:${escapedNames.join('|')}|[A-Za-z0-9_.]+))`, 'gi')
      : /(@[A-Za-z0-9_.]+(?:\s[A-Za-z0-9_.]+)?)/g;

  const parts = text.split(pattern);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('@') && part.length > 1) {
          return (
            <span
              key={idx}
              className="inline-block px-1 py-0.5 mx-0.5 rounded bg-accent-blue/15 text-accent-blue font-medium text-[0.92em]"
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}

export default MentionTextarea;

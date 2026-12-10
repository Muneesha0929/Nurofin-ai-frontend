'use client';

import React, { useMemo, useRef, useState } from 'react';
import { ChevronUp, FolderKanban, GitBranch, Plus, Sparkles, X } from 'lucide-react';
import type {
  Cos2Department,
  Cos2EntityKind,
  Cos2Person,
  Cos2Priority,
  Cos2ScheduleBucket,
  Cos2Task,
} from '@/types/cos2';
import { displayCode } from './Cos2Badges';

export interface Cos2ProjectRef {
  id: number;
  name: string;
}

export interface GlobalCreatePayload {
  entityType: Cos2EntityKind;
  title: string;
  priority: Cos2Priority;
  schedule: Cos2ScheduleBucket;
  ownerId?: number;
  deptId?: number;
  parentCode?: string;
  projectId?: number;
  projectName?: string;
  participantIds?: number[];
  meetingTime?: string;
}

interface Cos2CommandBarProps {
  people: Cos2Person[];
  departments: Cos2Department[];
  projects: Cos2ProjectRef[];
  tasks: Cos2Task[];
  defaultOwnerId?: number;
  onCreate: (payload: GlobalCreatePayload) => Promise<void>;
}

type TriggerKind = 'dept' | 'project' | 'subtask' | 'teammate' | 'issue' | 'meeting';

interface DetectedTrigger {
  kind: TriggerKind;
  query: string;
  startIndex: number;
  endIndex: number;
}

function detectActiveTrigger(value: string, caret: number): DetectedTrigger | null {
  const before = value.slice(0, caret);
  // Check multi-char ## first so it isn't swallowed by single #
  const match = before.match(/(?:^|\s)(##|#|~|!|\$|@)([^\s]*)$/);
  if (!match) return null;

  const full = match[0];
  const offsetInMatch = full.search(/(##|#|~|!|\$|@)/);
  const symbol = match[1];
  const query = match[2] || '';
  const startIndex = before.length - full.length + offsetInMatch;
  const endIndex = before.length;

  if (symbol === '##') return { kind: 'dept', query, startIndex, endIndex };
  if (symbol === '#') return { kind: 'project', query, startIndex, endIndex };
  if (symbol === '~') return { kind: 'subtask', query, startIndex, endIndex };
  if (symbol === '@') return { kind: 'teammate', query, startIndex, endIndex };
  if (symbol === '!') return { kind: 'issue', query, startIndex, endIndex };
  if (symbol === '$') return { kind: 'meeting', query, startIndex, endIndex };
  return null;
}

export function Cos2CommandBar({
  people,
  departments,
  projects,
  tasks,
  defaultOwnerId,
  onCreate,
}: Cos2CommandBarProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const [entityType, setEntityType] = useState<Cos2EntityKind>('Task');
  const [title, setTitle] = useState('');
  const [caretPos, setCaretPos] = useState(0);
  const [priority, setPriority] = useState<Cos2Priority>('P2');
  const [schedule, setSchedule] = useState<Cos2ScheduleBucket>('Today');
  const [meetingTime, setMeetingTime] = useState('11:00');

  const [ownerId, setOwnerId] = useState<string>(defaultOwnerId ? String(defaultOwnerId) : '');
  const [deptId, setDeptId] = useState<string>('');
  const [parentTask, setParentTask] = useState<Cos2Task | null>(null);
  const [selectedProject, setSelectedProject] = useState<Cos2ProjectRef | null>(null);
  const [participantIds, setParticipantIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const activeTrigger = useMemo(() => detectActiveTrigger(title, caretPos), [title, caretPos]);

  const hasDraft = Boolean(
    title.trim() || parentTask || selectedProject || participantIds.length > 0 || entityType !== 'Task'
  );
  const isRevealed = hovered || focused || saving || Boolean(activeTrigger) || hasDraft;

  const stripTriggerToken = (trigger: DetectedTrigger | null) => {
    if (!trigger) return title;
    const before = title.slice(0, trigger.startIndex);
    const after = title.slice(trigger.endIndex);
    const combined = `${before}${after}`.replace(/\s{2,}/g, ' ').trimStart();
    return combined;
  };

  const insertSymbol = (symbol: string) => {
    const input = inputRef.current;
    const pos = input?.selectionStart ?? title.length;
    const prefix = pos > 0 && !/\s$/.test(title.slice(0, pos)) ? ' ' : '';
    const next = `${title.slice(0, pos)}${prefix}${symbol}${title.slice(pos)}`;
    const nextCaret = pos + prefix.length + symbol.length;
    setTitle(next);
    setCaretPos(nextCaret);
    setFocused(true);
    window.requestAnimationFrame(() => {
      if (input) {
        input.focus();
        input.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const suggestionItems = useMemo(() => {
    if (!activeTrigger) return [];
    const q = activeTrigger.query.toLowerCase();

    if (activeTrigger.kind === 'dept') {
      return departments
        .filter((d) => !q || d.name.toLowerCase().includes(q) || (d.code || '').toLowerCase().includes(q))
        .slice(0, 8)
        .map((d) => ({
          id: `dept-${d.id}`,
          label: d.name,
          meta: d.code || 'Department',
          onPick: () => {
            setDeptId(String(d.id));
            const next = stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        }));
    }

    if (activeTrigger.kind === 'project') {
      const existing = projects
        .filter((p) => !q || p.name.toLowerCase().includes(q))
        .slice(0, 6)
        .map((p) => ({
          id: `proj-${p.id}`,
          label: `# ${p.name}`,
          meta: 'Attach project',
          onPick: () => {
            setSelectedProject(p);
            const next = stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        }));
      return [
        {
          id: 'proj-new',
          label: q ? `Create new project "${activeTrigger.query}"` : 'Switch mode to New Project (#)',
          meta: 'New Project',
          onPick: () => {
            setEntityType('Project');
            setSelectedProject(null);
            const next = q
              ? `${title.slice(0, activeTrigger.startIndex)}${activeTrigger.query}${title.slice(activeTrigger.endIndex)}`
              : stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        },
        ...existing,
      ];
    }

    if (activeTrigger.kind === 'subtask') {
      return tasks
        .filter((t) => {
          const code = displayCode(t).toLowerCase();
          return !q || code.includes(q) || t.title.toLowerCase().includes(q);
        })
        .slice(0, 8)
        .map((t) => ({
          id: `sub-${t.code}`,
          label: `${displayCode(t)} · ${t.title}`,
          meta: 'Parent Task (Subtask)',
          onPick: () => {
            setParentTask(t);
            setEntityType('Task');
            if (t.dept?.id) setDeptId(String(t.dept.id));
            const next = stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        }));
    }

    if (activeTrigger.kind === 'teammate') {
      const candidates = entityType === 'Task' ? people.filter((p) => p.can_assign || p.id === defaultOwnerId) : people;
      return candidates
        .filter((p) => !q || p.name.toLowerCase().includes(q))
        .slice(0, 8)
        .map((p) => ({
          id: `usr-${p.id}`,
          label: `@ ${p.name}`,
          meta: p.role.replace('_', ' '),
          onPick: () => {
            setOwnerId(String(p.id));
            setParticipantIds((prev) => (prev.includes(p.id) ? prev : [...prev, p.id]));
            const next = stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        }));
    }

    if (activeTrigger.kind === 'issue') {
      return [
        {
          id: 'kind-issue',
          label: '! Log as Issue',
          meta: 'Issue Center',
          onPick: () => {
            setEntityType('Issue');
            const next = q
              ? `${title.slice(0, activeTrigger.startIndex)}${activeTrigger.query}${title.slice(activeTrigger.endIndex)}`
              : stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        },
      ];
    }

    if (activeTrigger.kind === 'meeting') {
      return [
        {
          id: 'kind-meeting',
          label: '$ Schedule Meeting',
          meta: 'Meetings & MoM',
          onPick: () => {
            setEntityType('Meeting');
            const next = q
              ? `${title.slice(0, activeTrigger.startIndex)}${activeTrigger.query}${title.slice(activeTrigger.endIndex)}`
              : stripTriggerToken(activeTrigger);
            setTitle(next);
            setCaretPos(next.length);
          },
        },
      ];
    }

    return [];
  }, [activeTrigger, departments, projects, tasks, people, entityType, defaultOwnerId, title]);

  // Also parse raw tokens cleanly if the user typed without picking from dropdown
  const parseInlineAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let cleanTitle = title.trim();
    if (!cleanTitle) return;

    let resolvedEntity: Cos2EntityKind = entityType;
    let resolvedDeptId = deptId ? Number(deptId) : undefined;
    let resolvedOwnerId = ownerId ? Number(ownerId) : defaultOwnerId;
    let resolvedParentCode = parentTask?.code;
    let resolvedProject = selectedProject;
    const resolvedParticipants = [...participantIds];

    // Leading ! or $ or # switches entity type if user just pressed Enter
    if (/^!\s+/.test(cleanTitle)) {
      resolvedEntity = 'Issue';
      cleanTitle = cleanTitle.replace(/^!\s+/, '');
    } else if (/^\$\s+/.test(cleanTitle)) {
      resolvedEntity = 'Meeting';
      cleanTitle = cleanTitle.replace(/^\$\s+/, '');
    } else if (/^##\s+/.test(cleanTitle)) {
      resolvedEntity = 'Department';
      cleanTitle = cleanTitle.replace(/^##\s+/, '');
    } else if (/^#\s+/.test(cleanTitle)) {
      resolvedEntity = 'Project';
      cleanTitle = cleanTitle.replace(/^#\s+/, '');
    }

    // Inline ##dept
    cleanTitle = cleanTitle.replace(/(?:^|\s)##([^\s]+)/g, (_full, token: string) => {
      const match = departments.find(
        (d) => d.name.toLowerCase() === token.toLowerCase() || (d.code || '').toLowerCase() === token.toLowerCase()
      );
      if (match) {
        resolvedDeptId = match.id;
        return '';
      }
      return ` ##${token}`;
    });

    // Inline #project
    cleanTitle = cleanTitle.replace(/(?:^|\s)#([^\s#]+)/g, (_full, token: string) => {
      const match = projects.find((p) => p.name.toLowerCase() === token.toLowerCase());
      if (match) {
        resolvedProject = match;
        return '';
      }
      if (resolvedEntity === 'Task' && cleanTitle.trim() === `#${token}`) {
        resolvedEntity = 'Project';
        return ` ${token}`;
      }
      return ` #${token}`;
    });

    // Inline ~CODE (subtask parent)
    cleanTitle = cleanTitle.replace(/(?:^|\s)~([^\s]+)/g, (_full, token: string) => {
      const match = tasks.find(
        (t) => displayCode(t).toLowerCase() === token.toLowerCase() || t.code.toLowerCase() === token.toLowerCase()
      );
      if (match) {
        resolvedParentCode = match.code;
        return '';
      }
      return ` ~${token}`;
    });

    // Inline @teammate
    cleanTitle = cleanTitle.replace(/(?:^|\s)@([^\s]+)/g, (_full, token: string) => {
      const match = people.find((p) => p.name.toLowerCase().startsWith(token.toLowerCase()));
      if (match) {
        if (match.can_assign || match.id === defaultOwnerId) resolvedOwnerId = match.id;
        if (!resolvedParticipants.includes(match.id)) resolvedParticipants.push(match.id);
        return '';
      }
      return ` @${token}`;
    });

    cleanTitle = cleanTitle.replace(/\s{2,}/g, ' ').trim();
    if (!cleanTitle) return;

    setSaving(true);
    try {
      await onCreate({
        entityType: resolvedEntity,
        title: cleanTitle,
        priority,
        schedule,
        ownerId: resolvedOwnerId,
        deptId: resolvedDeptId,
        parentCode: resolvedParentCode,
        projectId: resolvedProject?.id,
        projectName: resolvedProject?.name,
        participantIds: resolvedParticipants,
        meetingTime: resolvedEntity === 'Meeting' ? meetingTime : undefined,
      });
      setTitle('');
      setParentTask(null);
      setSelectedProject(null);
      setParticipantIds([]);
      setEntityType('Task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <footer
      ref={containerRef}
      aria-label="Global quick create bar"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      className="fixed bottom-0 inset-x-0 z-30 pointer-events-auto"
    >
      {/* Collapsed Hover Trigger at Bottom Edge */}
      {!isRevealed && (
        <div className="h-9 flex items-end justify-center pb-1.5 bg-gradient-to-t from-light-surface/90 dark:from-dark-surface/90 to-transparent">
          <button
            type="button"
            onClick={() => {
              setHovered(true);
              setFocused(true);
              window.requestAnimationFrame(() => inputRef.current?.focus());
            }}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/95 dark:bg-dark-surface-container/95 shadow-sm font-label text-label-sm text-light-on-surface-variant hover:text-light-primary hover:border-light-primary transition-all"
          >
            <ChevronUp className="w-3.5 h-3.5 text-light-primary" />
            <span>Quick Create</span>
            <span className="hidden sm:inline font-mono text-mono-sm opacity-75">
              # project · ~ subtask · ## dept · ! issue · $ meeting · @ teammate
            </span>
          </button>
        </div>
      )}

      {/* Revealed Command Bar */}
      {isRevealed && (
        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-t border-light-outline-variant dark:border-dark-outline-variant px-gutter-lg py-gutter-md shadow-lg">
          <div className="max-w-7xl mx-auto relative flex flex-col gap-gutter-xs">
            {/* Autocomplete Popover */}
            {activeTrigger && suggestionItems.length > 0 && (
              <div
                role="listbox"
                aria-label="Command suggestions"
                className="absolute bottom-full left-0 mb-2 w-full max-w-lg rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container shadow-xl p-1.5 flex flex-col gap-0.5 max-h-60 overflow-y-auto"
              >
                {suggestionItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      item.onPick();
                      inputRef.current?.focus();
                    }}
                    className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-xs rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high text-left"
                  >
                    <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface truncate">
                      {item.label}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant shrink-0">
                      {item.meta}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Active Context Chips & Token Shortcuts */}
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant inline-flex items-center gap-1 mr-1">
                  <Sparkles className="w-3.5 h-3.5 text-light-primary" />
                  Tokens:
                </span>
                {(
                  [
                    ['#', '# Project'],
                    ['~', '~ Subtask'],
                    ['##', '## Dept'],
                    ['!', '! Issue'],
                    ['$', '$ Meeting'],
                    ['@', '@ Teammate'],
                  ] as const
                ).map(([sym, label]) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => insertSymbol(sym)}
                    className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 hover:border-light-primary font-mono text-mono-sm text-light-on-surface-variant hover:text-light-primary"
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {parentTask && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container text-light-primary font-mono text-mono-sm">
                    <GitBranch className="w-3 h-3" />
                    Subtask of ~{displayCode(parentTask)}
                    <button type="button" onClick={() => setParentTask(null)} aria-label="Clear parent task">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {selectedProject && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container text-light-primary font-label text-label-sm">
                    <FolderKanban className="w-3 h-3" />#{selectedProject.name}
                    <button type="button" onClick={() => setSelectedProject(null)} aria-label="Clear project">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
            </div>

            <form onSubmit={(e) => void parseInlineAndSubmit(e)} className="flex flex-wrap items-center gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs bg-light-surface-container-low dark:bg-dark-surface-container p-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant">
                <select
                  aria-label="Item type"
                  value={entityType}
                  onChange={(e) => setEntityType(e.target.value as Cos2EntityKind)}
                  className="border-0 bg-transparent text-light-on-surface dark:text-dark-on-surface font-label text-label-lg py-1 pl-2 pr-7 focus:ring-0"
                >
                  <option value="Task">{parentTask ? 'Subtask (~)' : 'Task'}</option>
                  <option value="Issue">Issue (!)</option>
                  <option value="Project">Project (#)</option>
                  <option value="Meeting">Meeting ($)</option>
                  <option value="Department">Department (##)</option>
                </select>
              </div>

              <input
                ref={inputRef}
                type="text"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setCaretPos(e.target.selectionStart ?? e.target.value.length);
                }}
                onKeyUp={(e) => setCaretPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
                onClick={(e) => setCaretPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
                placeholder={
                  parentTask
                    ? `Subtask under ${displayCode(parentTask)}...`
                    : 'Type title with #project ~subtask ##dept !issue $meeting @teammate...'
                }
                className="flex-1 min-w-[240px] rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md py-gutter-sm px-gutter-md"
              />

              {entityType === 'Meeting' ? (
                <input
                  type="time"
                  aria-label="Meeting start time"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-mono text-mono-md py-gutter-sm px-gutter-sm"
                />
              ) : (
                <select
                  aria-label="Priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Cos2Priority)}
                  className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-lg py-gutter-sm px-gutter-md"
                >
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                  <option value="P3">P3</option>
                </select>
              )}

              <select
                aria-label="Schedule"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value as Cos2ScheduleBucket)}
                className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-lg py-gutter-sm px-gutter-md"
              >
                <option value="Today">Today</option>
                <option value="Tomorrow">Tomorrow</option>
                <option value="Next Week">Next Week</option>
                <option value="Someday">Someday</option>
              </select>

              {departments.length > 0 && (
                <select
                  aria-label="Department"
                  value={deptId}
                  onChange={(e) => setDeptId(e.target.value)}
                  className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-lg py-gutter-sm px-gutter-md"
                >
                  <option value="">## Dept</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Assignee"
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="rounded border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-lg py-gutter-sm px-gutter-md"
              >
                <option value="">@ Me</option>
                {people
                  .filter((p) => p.can_assign || p.id === defaultOwnerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? 'Creating...' : parentTask ? 'Add Subtask' : 'Create'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </footer>
  );
}

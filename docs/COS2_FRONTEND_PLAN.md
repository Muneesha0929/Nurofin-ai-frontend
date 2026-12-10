# Chief of Staff 2.0 — Frontend Architecture & Overview Command Center Plan

> **Branch:** `feat/cos-v2` (Frontend: `Nurofin-ai-frontend`)  
> **Backend Core:** `Nurofin-ai-backend` (`feat/cos2-core` — `/api/v2`, **do not modify backend**)  
> **Design Source:** Google Stitch `Overview Command Center` + `COS 2.0 Build Plan` (15 Hard Rules)

---

## 1. Objective & Scope (Phase 1: One-Page Overview Command Center)

Instead of forcing users across 20+ v1 pages (`/dashboard`, `/workcenter`, `/planner`, `/deadlines`, `/departments`), Phase 1 delivers a **single unified Overview Command Center** at `/v2` (with seamless navigation from v1 `/dashboard` and the Sidebar) that brings together everything used every day:
- **My Day & Plan My Day:** Four schedule buckets (`Today`, `Tomorrow`, `Next Week`, `Someday`), `09:00–19:00` time-slot scheduling (`POST /api/v2/plan`), forgotten-timer recovery, and live ▶ / ⏸ / ✓ Done controls.
- **Live Task Sheet:** Unified table (`GET /api/v2/sheet`, cursor-paged up to 200 rows) with inline status/schedule changes, `Q1–Q4`/Objective code chips (`path_code || code`), and pinned items at the top.
- **Priorities (`P1 / P2 / P3`) & Pinning:** Filter by Priority (`All | P1 | P2 | P3`), Employee, Team/Department, Schedule bucket, and live search (`GET /api/v2/search`); pin Teams and Priorities to the sidebar & quick-access strip (`POST /api/v2/pins`).
- **Team Pulse & Calendar Inside Overview:** Toggle seamlessly between `Unified View`, `Plan My Day`, `Task Sheet`, `Team Pulse` (`GET /api/v2/team/today`), and `Calendar` (`GET /api/v2/calendar`) without leaving the command center.
- **"Something Came Up" & "I'm Stuck" (`blocked`):** 1-click interruption logging (`POST /api/v2/came-up`) and blocker escalation (`POST /api/v2/tasks/{code}/block`) that immediately alerts the team and CEO over SSE.
- **Consistent Right-Hand Detail Drawer:** Clicking any task anywhere opens `GET /api/v2/tasks/{code}` with live timer, checklist, sessions, handover, move-with-reason, priority acknowledgement (`"Got it"`), comments, and immutable event history.

---

## 2. Frontend Architecture & Module Layout

```
Nurofin-ai-frontend/
├── docs/
│   └── COS2_FRONTEND_PLAN.md         # This frontend architecture plan
├── types/
│   └── cos2.ts                       # Strict TS contracts matching /api/v2 (no `any`)
├── services/
│   └── cos2.ts                       # Typed /api/v2 client (409 conflict & client_key handling)
├── hooks/
│   └── useCos2Stream.ts              # SSE ticket + EventSource + Last-Event-ID + resync
├── components/cos2/
│   ├── OverviewCommandCenter.tsx     # Main one-page command center & React Query wiring
│   ├── Cos2NavRail.tsx               # Stitch slim left rail + pinned teams/priorities + v1 links
│   ├── Cos2PlanDayPanel.tsx          # 4-column Plan My Day + 9–7 time slots + forgotten timers
│   ├── Cos2TaskSheet.tsx             # Live Task Sheet table + cursor pagination
│   ├── Cos2TeamPulsePanel.tsx        # Live Team Pulse strips + Calendar day/week view
│   ├── Cos2TaskDrawer.tsx            # Shared right-hand detail drawer (events, sessions, blocked)
│   ├── Cos2CameUpModal.tsx           # "Something came up" atomic modal
│   ├── Cos2CommandBar.tsx            # Global bottom creation command bar
│   └── Cos2Badges.tsx                # Status, Priority, Blocked, Came-up, Code pills
└── app/
    └── v2/page.tsx                   # Route entry point for Chief of Staff 2.0
```

---

## 3. Exact Backend `/api/v2` Wiring (Zero Backend Changes)

| UI Surface | Backend Endpoint | Notes & Hard Rules |
| :--- | :--- | :--- |
| **Auth & Capabilities** | `GET /api/v2/me` | Uses existing `auth_token` (`COS_ACCEPT_V1_TOKENS=true`). Provides `can.set_priority`, `can.runway`, `today` (IST). |
| **Live Sync (SSE)** | `POST /api/v2/stream/ticket` → `GET /api/v2/stream?ticket=...` | Rule 4: 60s single-use ticket; tracks event `id`; replays on reconnect; invalidates React Query keys on `task.*`, `session.*`, `pin.*`; full refetch on `resync`. |
| **My Day + Board** | `GET /api/v2/me/day` | Rule 10: One call returns `columns` (`today/tomorrow/upcoming/someday`), `running`, `forgotten_timers`, `totals.worked_minutes` (union of sessions). |
| **Priorities (`P1–P3`)** | `GET /api/v2/priorities` | Returns `P1/P2/P3`, `objectives`, `not_acknowledged`, `late`, `can_set`. |
| **Team & Dept Filter** | `GET /api/v2/people` & `GET /api/v2/tree` | Returns scoped visible people, departments, and current-quarter objectives for quick-add & filtering. |
| **Team Pulse** | `GET /api/v2/team/today?dept=` | Returns per-person `running`, `strip`, `worked_minutes`, `done`, `planned`, `came_up`, `moved`, `blocked`, and `late`. |
| **Calendar** | `GET /api/v2/calendar?view=day\|week&date=` | Returns sessions, planned tasks, and `worked_minutes` totals per person. |
| **Live Task Sheet** | `GET /api/v2/sheet?state=&owner=&dept=&q=&cursor=` | Rule 10: Max 200 rows per page with cursor pagination. |
| **Task Detail Drawer** | `GET /api/v2/tasks/{code}` | Returns `task` (with `version` & `can` flags), `checklist`, `subtasks`, `sessions`, `comments`, `history`, `history_before_2_0`, `links`. |
| **Search (`⌘K` / Bar)** | `GET /api/v2/search?q=` | Searches `code`, `path_code` (e.g. `PROD-1.2`), `title`, and `people`. |
| **Mutations** | `POST /api/v2/tasks`, `PATCH /api/v2/tasks/{code}`, `/start`, `/pause`, `/complete`, `/reopen`, `/state`, `/move`, `/handover`, `/block`, `/unblock`, `/priority`, `/priority/ack`, `/plan`, `/came-up`, `/pins`, `/comments`, `/checklist` | Rule 6: Sends `version` on edits (handles `409 Conflict` by refreshing and notifying user); sends `client_key` on creates. Rule 9 & 15: Exact statuses `not_started` (`Not started`), `in_progress` (`In progress`), `paused` (`Paused`), `completed` (`Completed`); `blocked` is a separate boolean flag with `blocked_reason`. |

---

## 4. Compliance Checklist (15 Hard Rules)

1. **Zero Backend Changes:** `Nurofin-ai-backend` remains untouched on `feat/cos2-core`.
2. **Strict TypeScript (Rule 13):** Zero `any` types in all new `.ts`/`.tsx` files; passes `npx tsc --noEmit`.
3. **Status Labels (Rule 15):** Strictly `Not started`, `In progress`, `Paused`, `Completed` everywhere in UI; `Blocked` is rendered as a distinct flag/badge with `blocked_reason`.
4. **Concurrency & Idempotency (Rule 6):** `PATCH /tasks/{code}` and `/priority` pass `version`; `409` responses display the server message and refresh React Query caches. `POST /tasks` and `POST /came-up` include a unique `client_key`.
5. **Timezone Discipline (Rule 7):** Displays dates and timestamps in `Asia/Kolkata` (`IST`); sends UTC ISO timestamps for sessions/came-up and `YYYY-MM-DD` for `plan_date` / `due_date`.
6. **Clean Rollout:** Lives on `/v2` (and linked from `/dashboard` and `Sidebar.tsx`) so all existing v1 pages (`Meetings`, `Issues`, `Documents`, `Runway`, `Finance`, `Client Feedback`) continue working on the same PostgreSQL database until Phase 2 migration.

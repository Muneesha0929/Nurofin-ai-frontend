# Chief of Staff 2.0 — Complete Modules Upgrade Plan

> **Branch:** `feat/cos-v2` (`Nurofin-ai-frontend`) · **Engine Core:** `feat/cos2-core` (`Nurofin-ai-backend`)  
> **Rule Reference:** Built on the 15 Hard Rules (`cos_event` + SSE live bus, `app/engine/policy.py`, `cos_link` cross-links, `version` optimistic concurrency, `client_key` idempotency, `Asia/Kolkata` display, zero `any` in TypeScript).  
> **Phase 1 Status (Completed on `/v2`):** Overview Command Center (`Overview`, `Task Sheet` with Financial Year `Q1–Q4` timeline & `Everyone / Department / Mine` scopes, `Plan My Day` Buckets / Hour-wise Today / `Mon–Sat + Someday` Weekly drag grid, `Team Pulse`, `Calendar`, `Cos2TaskDrawer` with custom completion time & manual hours, `Cos2ObjectiveDrawer`, `Cos2DeptObjectivesPanel`, and hover-revealed `# ~ ## ! $ @` Command Bar).

---

## 1. Architectural Pattern for Every Module (Rule 11)

Every domain module follows the exact pattern already proven by `app/modules/runway/routes.py`:

1. **Zero Core Table Changes:** Modules keep their existing domain tables (`project`, `meeting`, `issue`, `document`, `feedback`, `finance`, etc.) and never alter `task`, `cos_work_session`, `cos_event`, or `cos_link`.
2. **Unified Linking (`cos_link` / `task_id`):** Any action item inside a module (a Meeting MoM action, an Issue fix, a Client Feedback pain point, a Project deliverable, or a Document review) spawns or links to a standard `task` (`PROD-1.2.3`) via `/api/v2/tasks` + `cos_link` so it immediately shows up in `Plan My Day`, `Live Task Sheet`, and `Worked Hours`.
3. **One Policy Source (`app/engine/policy.py`):** Every read/write routes through `policy.py` role predicates (`CEO / Director`, `HOD`, `Department Member`, `Employee`).
4. **Live SSE Updates:** Module writes insert ONE `cos_event` (`<module>.changed` / `task.*`) after commit so `/api/v2/stream` updates `/v2` and module panels in real time without manual refresh.
5. **Frontend Isolation (`components/modules/<name>/` + `services/` + `types/`):** Shared `Cos2TaskDrawer` and `Cos2ObjectiveDrawer` open from inside *any* module when clicking a linked task or objective. Legacy `/v1` routes stay working on the same PostgreSQL DB and progressively redirect or mount v2 modules under `/v2/*` or module tabs.

---

## 2. Full Inventory & V2 Migration Waves

### Wave 1 — Execution Spine & Immediate Action Modules (High Daily Use)

| Module | Current Routes / Endpoints | What Changes in CoS 2.0 | Target Location |
| :--- | :--- | :--- | :--- |
| **Meetings & MoM** | `/meetings` · `/api/v1/meetings`, `/my_meetings` | Replace multi-screen meeting forms with Stitch-styled list + right-hand **Meeting Drawer**: agenda, live MoM capture, extracted action items that **1-click convert into real `/api/v2/tasks`** (linked via `cos_link` + showing live task status/owner right inside the MoM), and Calendar hour-slot sync. `$` in the Command Bar creates meetings directly. | `components/modules/meetings/` (`/v2` nav + `/meetings`) |
| **Issue Center & Build-Track** | `/issues` · `/api/v1/issues`, `/issues_external` | Unified internal + external Build-Track issue triage table with `P1/P2/P3` mapping, department/project tags, follow-up thread in right-hand Drawer, and **1-click "Create Fix Task"** linked to the Issue (`cos_link` kind `resolves`), auto-escalating `critical` issues onto Team Pulse. `!` in Command Bar creates issues directly. | `components/modules/issues/` (`/v2` nav + `/issues`) |
| **Departments, Objectives & Targets** | `/departments`, `/targets` · `/api/v1/targets`, `/department_targets`, `/api/v2/tree` | Merge `Departments` + `Quarter Targets` into one **FY (`Apr–Mar`) `Q1–Q4` Objectives & Tasks Workspace**: CEO sees all departments; HOD sees/edits led departments; members browse objectives & tasks read-only (editable only when assigned). Includes CEO/HOD priority cascade (`POST /api/v2/objectives/{id}/priority`), custom quarter switcher (`Q1–Q4`), and `Cos2ObjectiveDrawer`. | `components/modules/departments/` (extends `Cos2DeptObjectivesPanel`) |
| **Projects & Product Features** | `/projects`, `/features` · `/api/v1/projects`, `/product_features` | Combine `/projects` and `/features` into one **Project Delivery Tracker**: health card (linked tasks open/done, total worked hours, blocked items, overdue count), feature backlog list, and direct attachment of `#project` from Command Bar + `cos_link` to tasks & issues. | `components/modules/projects/` (`/projects`, `/features`) |

---

### Wave 2 — Client Voice, Knowledge & Financial Control Modules

| Module | Current Routes / Endpoints | What Changes in CoS 2.0 | Target Location |
| :--- | :--- | :--- | :--- |
| **Client Feed & Business Pain Points** | `/client-feedback`, `/feedback` · `/api/v1/feedback` | Unify Client Feedback & Business Pain Points into a single **Client Feed Triage Board**: severity/sentiment tags, client & `#project` association, resolution status (`New` → `Triaged` → `In Task Sheet` → `Resolved`), and **1-click "Escalate to Task / Issue"** so client pain points never get lost outside execution. Role-scoped: CEO/PM/HOD can triage; employees see project-linked items cleanly. | `components/modules/client-feed/` (`/client-feedback`, `/feedback`) |
| **Document Hub & Knowledge Base** | `/documents`, `/knowledge` · `/api/v1/documents`, `/knowledge` | Merge `/documents` and `/knowledge` into **Document Hub 2.0**: clean table + preview Drawer with folders by Department / Project, search-as-you-type, version badge, and **Linked Tasks / Meetings (`cos_link`)** (e.g. attach a spec doc directly to an Objective, Project, or Task drawer without leaving `/v2`). | `components/modules/documents/` (`/documents`, `/knowledge`) |
| **CEO Runway & Finance** | `/runway`, `/finance` · `/api/v2/runway`, `/api/v1/finance` | Already backed in v2 by `app/modules/runway/routes.py`! Upgrade `/runway` & `/finance` UI to Stitch design tokens (`Plus Jakarta Sans` + `Red Hat Mono` `tabular-nums`), wire `runway.changed` over `/api/v2/stream` SSE for live multi-tab sync, and unify `Expenses / Cash Forecast` tabs strictly behind `policy.can.runway` (`CEO / Director` only). | `components/modules/runway/` (`/runway`, `/finance`) |

---

### Wave 3 — Communication, Analytics, Legacy Consolidation & AI Assistant

| Module | Current Routes / Endpoints | What Changes in CoS 2.0 | Target Location |
| :--- | :--- | :--- | :--- |
| **Team Chat & Notifications** | `/team-chat`, `/notifications` · `/api/v2/messages`, `/api/v1/notifications`, `/conversations` | Wire `/api/v2/messages` (direct-to-person, department broadcast, task thread replies, read receipts) + SSE live `message.posted` toast/unread badge directly into the `/v2` header & drawer so users never lose context switching to `/notifications` or `/team-chat`. | `components/modules/messages/` (`/team-chat`, `/notifications`) |
| **AI Executive Assistant (`Chat`)** | `/chat` · `/api/v1/chat`, `/api/v2/*` | Enforce **Rule-compliant Read-Only & Role-Scoped Tooling** (per `policy.py`): Employee queries summarize only their allowed scope; CEO queries can summarize Team Pulse, P1 blockers, Runway, and overdue tasks across departments. Add an inline **Ask CoS AI** slide-over trigger inside `/v2`. | `components/modules/ai-assistant/` (`/chat` + `/v2` drawer) |
| **Legacy Execution Pages Deprecation** | `/dashboard`, `/workcenter`, `/tasks`, `/deadlines`, `/planner`, `/calendar`, `/commitments`, `(dashboard)` | Once Wave 1 is verified by team sign-off, consolidate these 8 overlapping v1 pages into `/v2` tabs (`Overview`, `Plan My Day` hourly/weekly, `Task Sheet`, `Team Pulse`, `Calendar`) and keep lightweight route redirects so bookmarks never 404. | Redirects to `/v2?tab=...` |
| **Analytics, Admin & Profile** | `/analytics`, `/admin`, `/profile`, `/login` | Restyle `/analytics` to compute charts from `cos_work_session` union totals & FY `Q1–Q4` velocity; move user/role/dept/password management (`/api/v2/people/{id}/reset-password`, `/api/v2/auth/password`) into `/admin` & `/profile` using Stitch tokens. | `components/modules/admin/` |

---

## 3. Standard Implementation Checklist Per Module

Every module PR against `feat/cos-v2` (frontend) and `feat/cos2-core` (backend) follows these 6 steps:

1. **Schema & Policy Check:** Add any `app/modules/<name>/routes.py` using `app/engine/policy.py` for role checks and `cos_event` + `pg_notify('cos_events', id)` for every write; reuse existing v1 tables via `cos_link` where data already exists.
2. **Pytest Coverage (Rule 14):** Verify every new `/api/v2/<module>` endpoint with at least one allowed role test and one refused role test.
3. **Strict Types & Service Client (Rule 13):** Create `types/<module>.ts` and `services/<module>.ts` with zero `any`, passing `version` on writes and `client_key` on creates.
4. **Stitch UI & Role Gating:** Build under `components/modules/<name>/` using the Stitch light/dark surface tokens, right-hand Detail Drawer pattern, and `canEdit*` / `Read only` guards matching `GET /api/v2/me`.
5. **Cross-Linking with Task Sheet:** Ensure items inside the module can link or spawn a `Cos2Task` (via `cos_link`) and open `Cos2TaskDrawer` without leaving the screen.
6. **Build Gate:** Run `npx tsc --noEmit` and `npm run build` before committing, ensuring `nurofin-ai-backend` and `Nurofin-ai-frontend` tests pass cleanly.

# Platform Boundaries & Trunk Policy

FastFlow keeps **one monorepo**, **one development trunk (`main`)**, and **one product frontend (`apps/web`)**. Platform differences live in host directories and adapters—never in long-lived platform branches or forked business logic.

## Product North Star

- Small-team collaboration workspace
- Always-available desktop summon & blur auto-hide (Windows persistent edge mini Dock + global shortcut)
- Structured task orchestration (Flash Notes → Todo → Kanban)
- Small-team finance & ledger management

## Active Tracks

- `apps/web`: **Sole product frontend** (React 19 + TypeScript + `@fastflow/ui` + `DESIGN.md` tokens).
- `apps/desktop`: **Windows Tauri 2 desktop host** (SQLite + native window shell). Default interaction target is **persistent edge mini Dock + global shortcut summon + blur auto-hide**, unifying onto `@fastflow/web` in Phase 1 using the Rust dual-window dock reference preserved on `exp/tapnow-dock-shell`.
- `packages/*`: Shared domain, application use-cases, storage contracts, sync protocol, AI parser, platform interfaces, and `@fastflow/ui` tokens.
- `server/api`: Authentication, workspace, sync API, and PostgreSQL migrations.

## Frozen Tracks (Out of Default CI / Build Gates)

The following directories are **frozen** until Windows desktop + Web stabilize, and will be re-evaluated only after the primary desktop + web experience is production-ready:

- `apps/chrome-extension`: Frozen Chrome MV3 extension shell.
- `apps/utools`: Frozen uTools plugin shell.
- `apps/mobile`: Frozen macOS / iPadOS shell configuration.

## Archived Reference

- `archive/prototype-v8/`: Retired single-file v8 prototype and frozen `stitch-taskflow.css` overlay. Reference only; no new features or styling.

## Branching Rules

- `main` is the sole protected, tested development trunk.
- Create short-lived feature branches for cohesive changes and merge back into `main` after real verification passes.
- Do not create permanent per-platform branches (e.g. `codex/windows-desktop`, `codex/chrome-extension`).
- Reference experiment branch `exp/tapnow-dock-shell` is preserved temporarily as the Phase 1 input for extracting the Rust dual-window dock shell.

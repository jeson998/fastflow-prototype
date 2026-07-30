# Platform boundaries

FastFlow keeps one monorepo and one shared product baseline. Platform differences live in directories, not long-lived platform branches.

- `apps/web`: web and PWA entry point.
- `apps/chrome-extension`: Chrome-only capture integration and extension packaging.
- `apps/utools`: uTools-only integration and packaging.
- `apps/desktop`: Tauri desktop host and native persistence.
- `apps/mobile`: mobile host configuration.
- `packages/*`: shared domain, application, storage contracts, sync, AI, and platform abstractions.

`main` is the frozen, tested shared baseline. The active client integration lines are kept in dedicated branches (`codex/chrome-extension`, `codex/windows-desktop`, `codex/utools`, `codex/macos-desktop`, and `codex/ipad`) so packaging and host-specific work do not leak into the shared core. When a change is platform-neutral, it must first be extracted into `packages/*` or `apps/web` and merged back into `main`; client branches then rebase or merge that baseline. Each client may have its own host UI and packaging, but cannot copy or fork shared business rules.

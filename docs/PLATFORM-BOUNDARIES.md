# Platform boundaries

FastFlow keeps one monorepo and one shared product baseline. Platform differences live in directories, not long-lived platform branches.

- `apps/web`: web and PWA entry point.
- `apps/chrome-extension`: Chrome-only capture integration and extension packaging.
- `apps/utools`: uTools-only integration and packaging.
- `apps/desktop`: Tauri desktop host and native persistence.
- `apps/mobile`: mobile host configuration.
- `packages/*`: shared domain, application, storage contracts, sync, AI, and platform abstractions.

`main` is the frozen, tested shared baseline. Create short-lived `codex/feature-*` branches for a cohesive change, merge them back after verification, and do not keep separate permanent Chrome or Windows code branches. Each client may have its own host UI and packaging, but cannot copy or fork shared business rules.

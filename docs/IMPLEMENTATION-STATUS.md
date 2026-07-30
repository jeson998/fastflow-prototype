# Implementation status — 2026-07-29

## Completed and verified

- PostgreSQL is deployed as the `fastflow-postgres` Compose project and is visible to 1Panel container management.
- Migration `002_auth_sessions.sql` adds durable 30-day server sessions. Access tokens are stored as SHA-256 digests only.
- The API supports workspace roles: `owner`, `admin`, `member`, and `viewer`. Owners and admins can add members; only owners can grant the `admin` role.
- Local deletion synchronization is versioned with IndexedDB tombstones, so older remote writes cannot recreate a deleted entity.
- GitHub Actions provisions a PostgreSQL service, applies migrations, and runs the API integration suite.
- The integration suite has passed against the deployed PostgreSQL container, including restart-safe authentication, workspace membership, device registration, and sync pull/push.

## Still not complete

- Project-level ACLs and project membership UI.
- A production LLM provider adapter; the offline rules parser remains the default.
- A shared full-product UI and authenticated sync flow inside Chrome and uTools (their shell scaffolds exist).
- Tauri SQLite driver wiring, desktop-native capability implementation, and target-system builds.
- iPad touch/multitasking implementation and physical-device validation.
- Store accounts, signing/notarization, screenshots, review submissions, and approval.
- Local Playwright execution once Chromium is available; CI installs Chromium before running it.

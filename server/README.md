# FastFlow Server

For local Web development, start the API with `npm run dev --workspace=@fastflow/api` and set `VITE_API_URL=http://127.0.0.1:8787` in `apps/web/.env.local`. Set `CORS_ORIGIN` to a comma-separated allow-list in deployed environments.

`migrations/` defines the PostgreSQL schema for authentication, workspaces, devices, persistent sessions, and append-only sync changes. Apply every migration in filename order.

Apply it to a development database only after setting a local `DATABASE_URL`:

```bash
psql "$DATABASE_URL" -f server/migrations/001_initial.sql
psql "$DATABASE_URL" -f server/migrations/002_auth_sessions.sql
```

The API implementation must authenticate every request, authorize workspace membership, and accept sync changes idempotently by `sync_changes.id`. Client-side code must never connect directly to PostgreSQL.

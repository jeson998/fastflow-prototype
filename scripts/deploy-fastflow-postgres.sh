#!/usr/bin/env bash
set -euo pipefail

app_dir="$HOME/1panel-compose/fastflow-postgres"
mkdir -p "$app_dir"
umask 077

if [ ! -f "$app_dir/.env" ]; then
  password=$(openssl rand -base64 32 | tr -d '\n' | tr '/+' 'ab')
  printf 'POSTGRES_DB=fastflow\nPOSTGRES_USER=fastflow\nPOSTGRES_PASSWORD=%s\n' "$password" > "$app_dir/.env"
fi

cat > "$app_dir/compose.yml" <<'YAML'
services:
  postgres:
    image: postgres:17.5-bookworm
    container_name: fastflow-postgres
    restart: unless-stopped
    env_file: .env
    ports:
      - "127.0.0.1:54329:5432"
    volumes:
      - fastflow_postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB"]
      interval: 10s
      timeout: 5s
      retries: 5
volumes:
  fastflow_postgres_data:
YAML

cd "$app_dir"
docker compose -p fastflow-postgres up -d
docker ps --filter name=fastflow-postgres --format '{{.Names}} {{.Status}}'

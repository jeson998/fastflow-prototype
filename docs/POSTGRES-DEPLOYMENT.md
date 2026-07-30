# FastFlow PostgreSQL 部署

FastFlow 的专用 PostgreSQL 已部署在 `fn-nas-test`（`10.0.0.62:23`）的 Docker 中，容器名为 `fastflow-postgres`，由 1Panel 的容器管理页面可见和管理。

- Compose 项目：`~/1panel-compose/fastflow-postgres`
- 数据卷：`fastflow-postgres_fastflow_postgres_data`
- 服务端绑定：`127.0.0.1:54329`（不对局域网暴露）
- 数据库与用户：`fastflow`
- 密码：仅保存在远端 Compose 项目的权限受限 `.env` 中；不写入仓库。

部署脚本位于 `scripts/deploy-fastflow-postgres.sh`。从可信 SSH 会话执行时，脚本会生成密码（若不存在）、创建 Compose 项目并启动容器。数据库迁移使用：

```bash
docker exec -i fastflow-postgres psql -v ON_ERROR_STOP=1 -U fastflow -d fastflow < server/migrations/001_initial.sql
docker exec -i fastflow-postgres psql -v ON_ERROR_STOP=1 -U fastflow -d fastflow < server/migrations/002_auth_sessions.sql
```

本机开发应通过 SSH 本地转发连接远端的 localhost 端口；生产 API 推荐与数据库同机部署并使用 Docker 网络，不暴露 PostgreSQL 端口。

## 已验证

2026-07-29 已在服务器的 `fastflow-postgres_default` Docker 网络中运行 `server/api/src/postgres.integration.test.ts`。测试验证了真实 PostgreSQL 上的注册、个人工作区、设备注册、同步写入与拉取，并在结束时清理隔离测试数据。

# AGENTS.md

本仓库是个人知识库项目。接手的 agent 在改代码前，先读：

1. `docs/handoff/07-stage-archive.md` —— **V1 阶段性归档：当前状态、部署问题、运行与模块**
2. `docs/handoff/05-agent-context.md` —— 2026-12-22 的详细状态快照与历史验收
3. `docs/handoff/01-decisions.md` —— D-001 ~ D-030 设计决策
4. `docs/01-srs.md` —— 需求与验收标准

## 硬约束

- 绝不提交 `.env`、API key、`backend/data/`、`backend/data-prod/`、`backups/`。
- 绝不对生产执行 `docker compose -f docker-compose.prod.yml down -v`
  （会删生产卷 `knowledge-agent-prod_pgdata`）。
- 单用户登录已完成（M6-1：scrypt hash + HMAC 签名 cookie，`REQUIRE_AUTH=true` 时生效）；**仍缺 HTTPS，不要把 8080 或任何 API 暴露到公网**。项目已收口、未上线，`secure` cookie 需 M6-2 的 Caddy 才真正开启。
- 测试需要开发 Postgres：先在仓库根目录 `docker compose up -d db`，再 `cd backend`、`$env:REQUIRE_AUTH="false"`，然后 `uv run --frozen python -m pytest -q`（期望 136 passed）。不要在仓库根目录直接跑 pytest，`uv` 会选到没有 pytest 的 Python 3.14。
- **项目已阶段性归档（2026-12-24）**：功能基线 `36b2208` / PR #40 合并后收口，无在途功能分支；M6-2 上线与 M6-3 演示数据不做，除非用户重新要求。归档前最近一次生产备份任务失败，重开项目先按 `07-stage-archive.md` 复核备份。V1 检索边界见 D-030（长自然语言问句搜不到是已知且被接受的限制，不要当 bug 修）。`.env` 里的 `$$` 转义与会话环境变量残留见 `docs/handoff/02-env-notes.md` §5。
- 用 `uv run --frozen`，避免国内镜像变量改写 `uv.lock`。
- 用户使用中文；涉及删数据/停生产/改环境的操作，先说明再执行。

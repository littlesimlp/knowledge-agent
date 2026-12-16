# AGENTS.md

本仓库是个人知识库项目。接手的 agent 在改代码前，先读：

1. `docs/handoff/05-agent-context.md` —— **当前真实状态、未提交改动、已知问题**
2. `docs/handoff/01-decisions.md` —— D-001 ~ D-030 设计决策
3. `docs/01-srs.md` —— 需求与验收标准

## 硬约束

- 绝不提交 `.env`、API key、`backend/data/`、`backend/data-prod/`、`backups/`。
- 绝不对生产执行 `docker compose -f docker-compose.prod.yml down -v`
  （会删生产卷 `knowledge-agent-prod_pgdata`）。
- 单用户登录已完成（M6-1：scrypt hash + HMAC 签名 cookie，`REQUIRE_AUTH=true` 时生效）；**仍缺 HTTPS，不要把 8080 或任何 API 暴露到公网**。项目已收口、未上线，`secure` cookie 需 M6-2 的 Caddy 才真正开启。
- 测试需要开发 Postgres：先 `docker compose up -d db`，再 `uv run --frozen python -m pytest -q`。
- **项目已收口（2026-12-16）**：`main` = `origin/main` = `25ed2df`，无在途分支；M6-2 上线与 M6-3 演示数据不做，除非用户重新要求。V1 检索边界见 D-030（长自然语言问句搜不到是已知且被接受的限制，不要当 bug 修）。`.env` 里的 `$$` 转义与会话环境变量残留见 `docs/handoff/02-env-notes.md` §5。
- 用 `uv run --frozen`，避免国内镜像变量改写 `uv.lock`。
- 用户使用中文；涉及删数据/停生产/改环境的操作，先说明再执行。

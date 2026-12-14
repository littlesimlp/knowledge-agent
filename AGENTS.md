# AGENTS.md

本仓库是个人知识库项目。接手的 agent 在改代码前，先读：

1. `docs/handoff/05-agent-context.md` —— **当前真实状态、未提交改动、已知问题**
2. `docs/handoff/01-decisions.md` —— D-001 ~ D-028 设计决策
3. `docs/01-srs.md` —— 需求与验收标准

## 硬约束

- 绝不提交 `.env`、API key、`backend/data/`、`backend/data-prod/`、`backups/`。
- 绝不对生产执行 `docker compose -f docker-compose.prod.yml down -v`
  （会删生产卷 `knowledge-agent-prod_pgdata`）。
- 当前没有认证；**不要把 8080 或任何 API 暴露到公网**。上线前必须先做单用户登录 + HTTPS。
- 测试需要开发 Postgres：先 `docker compose up -d db`，再 `uv run --frozen python -m pytest -q`。
- 当前分支 `feat/deepseek-real` 有未提交的真实模型改动，**不要混进 PR #34（M5-3 备份）**。
- 用 `uv run --frozen`，避免国内镜像变量改写 `uv.lock`。
- 用户使用中文；涉及删数据/停生产/改环境的操作，先说明再执行。

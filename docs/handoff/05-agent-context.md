# Knowledge Agent — 当前上下文交接（Agent Handoff）

> **归档提示（2026-12-24）**：项目已阶段性归档；最新状态、部署缺口与运行入口以 [`07-stage-archive.md`](07-stage-archive.md) 为准。本文件保留为 2026-12-22 的详细状态快照与历史验收记录，其中“项目已收口/下一步”等表述不再代表归档日后仍需推进的工作。
>
> 更新时间：2026-12-22 11:30（Asia/Shanghai）
> 仓库：`D:\personal-agent`
> 用途：给接手的 agent 快速恢复上下文。需求与验收以 `docs/01-srs.md` 为准，本文只记录“现在是什么状态”。
> 状态基线：功能基线 `36b2208`（PR #40 合并后）；**项目已收口，暂停上线**

---

## 1. 一句话目标

把读过的技术资料变成**可检索、可追溯的个人知识库**：导入 PDF/Markdown/TXT → AI 生成整理建议 → 用户确认写入 → 关键词检索 → 带引用问答。

当前额外目标：**准备一个线上面试可展示的版本**（单用户认证已完成；HTTPS 与公网部署未做，用户 2026-12-16 决定项目收口、暂不上线）。

---

## 2. 当前快照（先读这一节）

| 项 | 状态 |
|---|---|
| Git 分支 | 功能基线 `main` = `origin/main` = `36b2208`（PR #40 squash 合并）；功能分支已清理，无在途分支 |
| 工作区 | 收口提交后干净；`.env`（含 `$$` 转义的凭据）与 `backend/data-prod/` 均被 gitignore |
| PR | **#34 ~ #40 全部 merged**，CI 三个 job（Lint & Test / Docker build / Frontend lint & build）全绿 |
| Docker Desktop | **运行中**；开发 db + 生产 `knowledge-agent-prod-{api,web,db}-1` 均 healthy |
| 生产环境 | 三容器 healthy，仅 `127.0.0.1:8080` 暴露；**单用户认证已启用**（`REQUIRE_AUTH=true` + scrypt hash + 签名 cookie）；HTTPS 未做，**未上公网，项目已收口** |
| 测试 | **136 passed**（18.39s）；`ruff check .`、`pnpm lint`、`pnpm build`、`nginx -t`、`compose config` 全绿 |
| 真实模型 | ✅ **已接入并验收**（2026-12-15）：生产 `data-prod/llm.json` 配 `deepseek` / `deepseek-flash`，key 只写不读；详见 `docs/handoff/06-real-model-acceptance.md` |
| Alembic head | `0de511119ced` |
| API | 新增 `/api/auth/{login,logout,status}`；`/api/*` 受中间件保护，`/health` 与认证路由为白名单 |
| 前端 | React 19 + TS + Vite；登录页 + 401 gating 已上线（bundle `index-Cam9gVk4.js`）；视觉设计系统、深色模式、内联 SVG 图标 |

> 结论：功能主体（M0–M5）、Git/CI 收尾、M6-0、M6-1 均已完成；PR **#39**（M6-1）与 **#40**（secure cookie 转发头修复）均已 squash 合并，功能基线 `36b2208`。
> **用户 2026-12-16 15:14 决定项目到此收口**：不再推进 M6-2 上线与 M6-3 演示数据；
> 交付形态是本机 `127.0.0.1:8080` 可运行的完整栈 + 可展示的 API 调用与关键词检索，未上公网。
> 收口提交与 PR 见 §11；后续若重启，从 §8 第三步开始，但需重新确认用户是否仍要上线。
> 认证的三个环境变量坑（PowerShell 空串删除变量、compose 吃 `$`、会话残留污染）见 `02-env-notes.md` §5 与 `03-issue-log.md` I 节。
> V1 检索边界（用户 2026-12-16 确认）：只做 `title`/`content` 逐字子串 + 关键词过滤，长自然语言问句与语义检索**不在本项目范围**，见 D-030；演示提问用短关键词，不要在 M6-2 里顺手"修"它。

---

## 3. 里程碑

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0 | FastAPI + PostgreSQL + Docker + CI 骨架 | ✅ |
| M1 | 条目 CRUD、Alembic、独立测试库 | ✅ |
| M2 | PDF/Markdown/TXT 解析、来源记录 | ✅ |
| M3 | AI 整理建议、前端确认式写入 | ✅（仅 fake provider 验收过） |
| M4 | pg_trgm 检索、RAG 问答、引用校验 | ✅ |
| M5-1a/1b | 手工备份恢复、`drill.py` 一键演练 | ✅ |
| M5-2a | 前端配置 provider/model/key、`llm.json` | ✅ |
| M5-2b | 同源生产部署（nginx + compose + 独立卷） | ✅ |
| M5-3 | 生产备份 + Windows 计划任务（保留 7 份） | ✅ 已随 PR #34 合并 |
| M6-0 | **接入 DeepSeek 真实模型并验收** | ✅ 已完成（2026-12-15），四项验收通过，见 `06-real-model-acceptance.md` |
| M6-1 | 单用户认证（登录页 + cookie，保护所有 API） | ✅ 已完成（2026-12-16），PR #39 合并，端到端闭环通过 |
| M6-2 | 线上部署（香港 VPS + Caddy HTTPS + 域名） | ⏸ **不做**（项目收口；转发头前置修复已完成并入收口 PR） |
| M6-3 | 演示数据 + 作品集展示 | ⏸ **不做**（项目收口） |

---

## 4. 技术栈与架构

### 后端

- Python 3.12、FastAPI、async SQLAlchemy 2.x、asyncpg、Alembic、PostgreSQL 16
- 依赖管理：`uv`（`backend/pyproject.toml` + `uv.lock`）
- 入口：`backend/app/main.py`
- 分层：
  - `app/api/routes/`：entries / imports / suggestions / search / ask / sources / settings
  - `app/services/`：解析、检索、RAG、LLM 适配、文件存储
  - `app/models/`、`app/schemas/`
- 迁移：`backend/alembic/versions/`，head `0de511119ced`

### LLM 适配层

- 业务层只依赖 `LLMProvider` 协议（`suggest_entry` / `answer`）
- 实现：
  - `FakeProvider`：默认，CI/本地不联网
  - `OpenAICompatProvider`：DeepSeek / SiliconFlow 共用
- 供应商只作为配置：`provider` / `base_url` / `model` / `api_key`
- 运行时配置覆盖 `.env`：`backend/data/llm.json`（开发）、`backend/data-prod/llm.json`（生产）
- key 只写不读：API 返回打码；保存后不重启生效
- 决策：`D-021`（DeepSeek + SiliconFlow，一个适配器，JSON 解析失败重试一次）

### 前端

- React 19 + TypeScript + Vite 8 + pnpm；无 router/UI 库
- `frontend/src/App.tsx`：列表、详情、建议、上传、提问、设置；`App.css` 为 CSS 变量设计系统（浅/深色主题、响应式）；`icons.tsx` 为 18 个内联 SVG 图标（零依赖）
- 视觉重构只改展示层，state / API 调用 / 业务规则原样保留
- API 只写相对路径 `/api/...`，开发用 Vite proxy，生产用 nginx 反代
- 关键约束：不引入 CORS，保持同源（D-023）

### 部署

- 开发：`docker-compose.yml`（db + api，api 映射 8000）
- 生产：`docker-compose.prod.yml`（db + api + web/nginx）
  - 只有 `127.0.0.1:8080` 发布到宿主
  - `api` 启动时 `alembic upgrade head && uvicorn`
  - 生产卷：`knowledge-agent-prod_pgdata`
  - 生产上传：`backend/data-prod/`
  - 开发卷：`personal-agent_pgdata`；开发上传：`backend/data/`
- 容器 restart policy：`unless-stopped`；Docker Desktop 启动后会自动恢复

---

## 5. PR #35 的改动明细（历史）

> 当前 main 已到 `36b2208`（PR #39 合并 M6-1 认证，PR #40 补齐 secure cookie 转发头）；本节为 PR #35 时代的历史明细，仅供追溯。

分支 `feat/deepseek-real` rebase 到 `6c07c73`（#34 合并后的 main）后，经 PR **#35** squash 合并为 `1c86c83`。合并前共 3 个 commit：

| Commit | 内容 |
|---|---|
| `f133371` | M6-0 加固：`LLM_MAX_OUTPUT_TOKENS`（默认 1024）、`_chat_json` 解析失败重试一次、2 条新单测 |
| `3059f79` | 前端视觉重构：`App.tsx` 展示层、`App.css` 设计系统、新增 `icons.tsx`、`index.html` 元信息 |
| `dee1ab8` | 协作规范：新增 `AGENTS.md`，`.gitignore` 忽略本地 `.workbuddy/` 记忆目录 |

M6-0 代码改动明细（原 6 个文件，+78/-12）：

1. 新增 `LLM_MAX_OUTPUT_TOKENS`（默认 1024），请求带 `max_tokens`，控制成本/延迟；
2. `_chat_json`：模型返回不可解析时**重试一次**，两次失败才抛 `LLMError`（补齐 D-021）；
3. 新增两条单测：第一次坏 JSON、第二次成功 → 返回成功；两次坏 JSON → 抛 `LLMError`；
4. 测试文件新增 `_provider()` 构造 `OpenAICompatProvider`。

提交前修掉的格式问题：`openai_compat.py:220` 行尾空格、`test_llm.py` 末尾缺换行。注意 `ruff check . --fix` **修不了行尾空格**（D-013 规则集不含 W291），当时是精确按字节修的；`git diff --check` 现已干净。

> `.env` 新增变量已同步 `.env.example`；无数据库结构改动（无需迁移）、无接口语义变化（README API 一节无需更新）。

---

## 6. 已知问题与风险

### 6.1 当前环境

1. **Docker Desktop 运行中**（2026-12-16 实测）：开发 db + 生产三容器 healthy，`136 passed`；生产容器因 `unless-stopped` 自动恢复。
2. **真实模型已配置并验收**：生产 `data-prod/llm.json` 为 `deepseek` / `deepseek-flash`；`.env` 里 `LLM_PROVIDER` 仍是 `fake`（不联网，供开发/CI 用），两者不冲突。
3. **代理**：全局 GitHub 代理 `127.0.0.1:7890` 已失效，push/pull 会失败；用 `git -c "http.proxy=" -c "https.proxy=" ...` 临时绕过，**不要改全局配置**。`api.github.com` 直连可用。
4. **本机 `.env` 存有生产认证凭据**（`REQUIRE_AUTH=true` + `$$` 转义的 hash + secret）：跑测试前设 `$env:REQUIRE_AUTH="false"`；跑生产 compose 命令前 `Remove-Item Env:REQUIRE_AUTH`。详见 `02-env-notes.md` §5。

### 6.2 Git / 流程

5. **PR #34 ~ #40 全部合并**，main 到 `36b2208`；功能分支已清理、无在途分支。squash merge 后已合并分支的 `-d` 可能误判未合并，用 `-D` 清理（已执行）。
6. **阶段 0 收尾已完成**：`git diff --check` 干净、136 passed、ruff 全绿、`nginx -t` 与 `compose config` 通过、CI 三 job 全绿、main 同步。
7. **uv.lock 曾被镜像源污染**：`UV_DEFAULT_INDEX` 设成清华源时，`uv lock` / `uv run` 可能把 lock 里 URL 全改写。
   - 锁文件只用官方源；
   - 日常用 `uv run --frozen`；
   - 看到 lock 几百行 diff 先怀疑 index。

### 6.3 上线前必须解决

8. **HTTPS 未做**（认证已完成）：单用户登录已保护 `/api/*`。转发头链路的两处隐患已在 M6-2 前置修复中处理
   （`nginx.conf` 用 `map` 透传 `X-Forwarded-Proto`、compose 给 uvicorn 加 `--forwarded-allow-ips`），
   并加了 secure cookie 回归测试；但 **Caddy / 域名 / VPS 都还没配**，`secure` 仍未真正开启。
   **在 HTTPS 完成前仍不得把 8080 或任何 API 暴露公网**。
9. **线上部署未做**：域名已有，云服务器未买；大陆区域要 ICP 备案，推荐香港/新加坡免备案。
10. **演示数据**：不能把个人真实笔记放公网；上线前要 seed 一套演示数据。
11. **备份**：生产已纳入 `drill.py`，但备份与数据同盘，**不防整机/磁盘损坏**；异地副本暂缓（用户确认接受）。
12. **计划任务**：`KnowledgeAgentProdBackup` 依赖 Docker Desktop 运行，默认只在用户登录时跑；
    `DisallowStartIfOnBatteries` / `StopIfGoingOnBatteries` 已改为 `false`、`StartWhenAvailable=true`（2026-12-22），
    `LastTaskResult=0`；新备份 `backups/prod/20261222-110258` 为 2/2/2、文件 2/2 SHA256 全等。

### 6.4 数据隔离

13. 开发/生产已分开：
    - DB：`personal-agent_pgdata` vs `knowledge-agent-prod_pgdata`
    - 上传/配置：`backend/data` vs `backend/data-prod`
    - 之前共用时在开发 uploads 留过一个生产测试文件 `078a8e...md`；2026-12-14 检查已不存在。
14. 生产设置不会继承开发设置；DeepSeek key 要在生产 UI 单独配置。

---

## 7. 运行手册

### 7.1 启动生产（本机演示）

```powershell
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
# 等 docker info 能输出
cd D:\personal-agent
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
curl.exe -sS -o NUL -w "%{http_code}`n" http://127.0.0.1:8080/
```

期望：`db/api/web` 全部 healthy，仅 web 映射 `127.0.0.1:8080`。

### 7.2 跑测试

测试需要开发 Postgres（5432）：

```powershell
cd D:\personal-agent
docker compose up -d db
cd backend
$env:REQUIRE_AUTH="false"
uv run --frozen python -m pytest -q
uv run --frozen ruff check .
```

期望：**136 passed**、ruff 全绿。2026-12-16 实测：136 passed in 18.39s、All checks passed（含 2 条 secure cookie 回归测试）。

> 测试库是 `knowledge_test`；不要指向生产库。
> **本机 `.env` 存有生产认证凭据**，跑测试前必须设 `$env:REQUIRE_AUTH="false"`（非空值，PowerShell 能正常设置），
> 否则中间件启用会让所有 `/api/*` 返回 401。不要用 `$env:AUTH_PASSWORD_HASH=""` 做隔离——PowerShell 会把它当"删除变量"。
> 详见 `02-env-notes.md` §5。CI 没有 `.env`，无需此前缀。

### 7.3 前端

```powershell
cd D:\personal-agent\frontend
pnpm install --frozen-lockfile
pnpm lint
pnpm build
```

### 7.4 备份演练

开发：

```powershell
cd D:\personal-agent\backend
uv run --frozen python scripts\drill.py
```

生产：

```powershell
cd D:\personal-agent\backend
uv run --frozen python scripts\drill.py `
  --compose-file ..\docker-compose.prod.yml `
  --uploads-dir ..\backend\data-prod\uploads `
  --label prod
```

生产包装脚本：`backend/scripts/backup-prod.ps1`；计划任务 `KnowledgeAgentProdBackup` 每天 03:00，保留 7 份。

### 7.5 常用检查

```powershell
docker compose -f docker-compose.prod.yml logs --tail=100 api
docker compose -f docker-compose.prod.yml exec -T db psql -U knowledge -d knowledge -c "\dt"
git status -sb
git diff --stat
```

---

## 8. 下一步（按顺序）

### 第一步：M6-0 真实模型验收 ✅ 已完成

2026-12-15 完成，完整证据见 `docs/handoff/06-real-model-acceptance.md`：

- 配置：生产 UI → `provider=deepseek` / `model=deepseek-flash` / base URL 留空，key 只写不读；`POST /api/settings/llm/test` → `{"ok":true,"provider":"deepseek"}`
- 四项验收全通过：真实中文建议、RAG `grounded=true` 且引用正确、错误降级 503 但手动 CRUD/检索可用、耗时（suggestions 1.073 s / ask 1.001 s）与成本已记录
- 已知约束：`answer_question` 把整个 question 当 ILIKE 子串检索，问句须是笔记里的连续短语，否则返回 `no_results`

> 旧模型名 `deepseek-chat` 已失效；2026-12 官方 API 名为 `deepseek-flash` / `deepseek-v4-pro`。生产 key 在 UI 单独配置，不继承开发环境。

### 第二步：M6-1 认证 ✅ 已完成（2026-12-16，PR #39 已合并）

实现与早期计划的差异：`APP_ENV` / `AUTH_USERNAME` / `AUTH_COOKIE_SECURE` / `/api/auth/me` **均未采用**，见 D-029。

- 配置：`REQUIRE_AUTH`（总开关，默认 false）/ `AUTH_PASSWORD_HASH`（scrypt）/ `AUTH_SECRET`（cookie 签名）
- 路由：`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/status`
- 中间件只保护 `/api/`，白名单 `/health` 与 `/api/auth/*`；启用条件为 `require_auth and hash and secret`
- 模块级 `validate_auth_config()` fail-fast：`REQUIRE_AUTH=true` 缺凭据即抛 `RuntimeError` 拒绝启动
- 前端启动查 `/api/auth/status` 做 gating；401 统一跳登录（`ensureOk` 排除 `/api/auth/`，避免"密码错误"被误判成会话失效）
- `.env` 里 hash 的 `$` 必须写 `$$`；本机跑测试设 `$env:REQUIRE_AUTH="false"`，生产 compose 命令前清会话变量（见 `02-env-notes.md` §5）
- 测试：**136 passed**（`test_auth_config.py` 6 例；`test_auth_routes.py` 10 例，含 2 条 secure cookie 回归）、ruff 全绿
- 生产端到端闭环通过：错误密码 → 正确密码 → F5 保持登录 → CRUD → 退出 → 退出后刷新；
  `/api/auth/status` = `auth_enabled: true`，未登录 `/api/entries` = 401

> 收口动作（**已完成 2026-12-16**）：提交 M6-1d（`a8086ef`）与文档同步（`7022e63`）→ push `feat/m6-1-auth` → 开 PR **#39** → CI 三 job 全绿 → squash 合并为 `25ed2df`（5 commits / 23 files / +822 −59）；已同步本地 main 并删除合并分支。

### 第三步：M6-2 线上部署（**未执行，项目收口时暂停**）

> 用户 2026-12-16 决定项目到此为止，以下方案**仅作后续重启时的参考**，不要擅自执行。
> 其中"转发头链路"两项已在收口 PR 中提前修好（nginx 透传 + uvicorn `--forwarded-allow-ips`）。

推荐：

- 阿里云/腾讯云**香港轻量应用服务器**，2C2G / Ubuntu 24.04，免 ICP 备案；
- 已有域名加 A 记录；
- Caddy 自动 HTTPS，反代到生产 compose 的 web；
- 防火墙只开 22（限制来源）、80、443；**不要把 8080 暴露公网**；
- 服务器上单独 `.env`（hash 仍需 `$$` 转义）、`data-prod`、数据库卷；
- 认证已完成；转发头链路（nginx 透传 + uvicorn `forwarded_allow_ips`）已作为 M6-2 前置修复完成，
  剩下的是 Caddy 自动 HTTPS 与服务器本身；上线后用登录响应的 `Set-Cookie` 实测是否带 `Secure`。

### 第四步：M6-3 演示数据（**未执行，项目收口时暂停**）

- 用 seed 脚本或 API 导入 6–10 条技术笔记（Docker、PostgreSQL、RAG、FastAPI 等）；
- 不放个人真实笔记；
- README 加线上地址、演示账号（如需要）、截图；
- 面试时展示：导入 → AI 建议 → 确认写入 → 检索 → 带引用问答。

---

## 9. 协作约束（给接手的 agent）

- 用户使用中文；解释先给结论，再给命令/代码。
- 用户偏好自己执行终端操作；**不要擅自改环境、删数据、启动/停止生产栈**，先说明。
- 文档修改前先确认；代码改动要给 diff/完整片段。
- **绝不提交**：`.env`、API key、`backend/data/`、`backend/data-prod/`、`backups/`、`node_modules/`、`.venv/`。
- **绝不对生产执行**：`docker compose -f docker-compose.prod.yml down -v`（会删 `knowledge-agent-prod_pgdata`）。
- 真实模型 key 只通过 UI 或本地 `.env` 配置，不写进聊天、文档、日志。
- 认证已完成但 HTTPS 未做；**上线前不要把端口/服务暴露到公网**（见 §6.3）。
- 备份同盘、无异地副本是用户已知并接受的限制；不要声称有灾备。

---

## 10. 文档索引

| 文档 | 内容 |
|---|---|
| `docs/01-srs.md` | 需求、验收标准、业务规则 |
| `docs/02-design.md` | 技术设计、数据流、测试方案 |
| `docs/handoff/00-project-state.md` | 项目状态、目录、坑、进度 |
| `docs/handoff/01-decisions.md` | D-001 ~ D-030 决策（D-029 认证方案、D-030 V1 检索边界） |
| `docs/handoff/02-env-notes.md` | 本机环境差异；§5 为 M6-1 认证环境变量坑 |
| `docs/handoff/03-issue-log.md` | 问题全记录 |
| `docs/handoff/04-backup-restore.md` | 备份/恢复/RPO/RTO |
| `docs/handoff/05-agent-context.md` | 当前真实状态快照（本文） |
| `docs/handoff/06-real-model-acceptance.md` | M6-0 真实模型四项验收证据 |
| `README.md` | 快速开始、API 表、部署 |

---

## 11. 最近一次验证记录

- 2026-12-04：生产三容器 healthy；同源上传/提问/重启持久化通过；M5-3 生产 drill PASS（1/1/1，文件 1/1）；计划任务 `LastTaskResult=0`。
- 2026-12-04：真实模型适配层改动完成，**109 tests passed**；但当时未配置 key。
- 2026-12-14（上午）：Docker 未启动，测试 109 errors（连接拒绝）；LLM 配置仍为 fake；M6 改动未提交。
- 2026-12-14（下午）：4 容器 healthy；**109 passed**、`ruff check .` 全绿、`pnpm lint`/`pnpm build` 通过；PR #34、#35、#36 依次合并，CI 三 job（Lint & Test / Docker build / Frontend lint & build）全 success；`git diff --check` 干净。
- 2026-12-15：M6-0 真实模型四项验收全部通过（`deepseek-flash`）；发现 `deepseek-chat` 模型名已失效、`no_results` 的检索子串约束；详见 `06-real-model-acceptance.md`。
- 2026-12-16：M6-1 认证完成（M6-1a~d）。`134 passed`、ruff 全绿、`pnpm lint/build` 通过；生产 `build api` + `build web` 后三容器 healthy，`/api/auth/status` = `auth_enabled: true`、未登录 `/api/entries` = 401；浏览器 7 步闭环（错误密码 → 正确密码 → F5 保持登录 → CRUD → 退出 → 退出后刷新）全部通过。踩坑见 `02-env-notes.md` §5 与 `03-issue-log.md` I 节。

- 2026-12-16（收口）：转发头链路修复（nginx `map` 透传 `X-Forwarded-Proto`、compose 加 `--forwarded-allow-ips`）+ 2 条 secure cookie 回归测试；CI 等价 `nginx -t` 与真实 uvicorn 探针均通过；诊断「问知识库」检索现象并确认为 V1 边界（D-030 / J-2）；文档全量同步到 `25ed2df` / 136 passed。**用户决定项目到此收口**，收口提交见 `git log`。
- 2026-12-22：PR #40 已合并为 `36b2208`；本地 main 同步、旧分支已删；修复备份任务电池条件后 `LastTaskResult=0`，新备份 `backups/prod/20261222-110258` 校验 `2,2,2`、文件 2/2 SHA256 全等、PASS；`REQUIRE_AUTH=false` 下 **136 passed**、ruff 全绿。工作区随后仅剩本次文档同步改动。

> **项目已收口，无待办里程碑。** 接手时先读 D-030（V1 检索边界）与 §8 第三步的"未执行"标注；除非用户重新要求上线，否则不要启动 M6-2/M6-3，也不要按旧快照重配模型、重做认证或补提交。

# Knowledge Agent

> 用 Agent 把「读过的技术资料」变成「记得住、找得到、可追溯」的知识。
>
> An AI-assisted personal knowledge base: an Agent-driven tool that turns scattered
> technical materials into searchable, traceable knowledge.

![CI](https://github.com/littlesimlp/knowledge-agent/actions/workflows/ci.yml/badge.svg)
![Python](https://img.shields.io/badge/python-3.12-blue)
![FastAPI](https://img.shields.io/badge/FastAPI-0.146-009688)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791)

**当前状态：V1 本地单用户版已阶段性归档（2026-12-24）；未上公网，M6-2 线上部署与
M6-3 演示数据暂缓。** 当前可用范围、部署缺口、运行方式和未决运维问题，以
[`docs/handoff/07-stage-archive.md`](docs/handoff/07-stage-archive.md) 为准。

---

## 这是什么

学习 AI / Agent / 软件工程时，我们持续接触论文、文档、代码片段和个人笔记。
这些资料读过了、存下了，但几个月后既想不起内容，也搜不到位置，于是重复搜索、重复阅读。

本项目要解决的就是这个问题：一个可以长期积累、组织、检索和更新的个人技术百科。

**三条不可违背的业务规则：**

1. AI 是辅助，不是知识库运行的必要条件——模型不可用时，手动增删改查和关键词检索照常工作。
2. 原始输入与来源必须保留，可追溯。
3. 内容相关 ≠ 内容相同。**绝不自动合并**；AI 对已有内容的修改**必须经用户确认**。

## 技术栈

| 层 | 选型 | 状态 |
|---|---|---|
| 后端 | Python 3.12 + FastAPI + uvicorn | ✅ 已使用 |
| ORM | SQLAlchemy 2.x（async）+ asyncpg | ✅ 已使用 |
| 数据库迁移 | Alembic（async 模板） | ✅ 已使用 |
| 数据库 | PostgreSQL 16（Docker） | ✅ 已使用 |
| 容器编排 | Docker Compose | ✅ 已使用 |
| 依赖管理 | uv（`pyproject.toml` + `uv.lock`） | ✅ 已使用 |
| 测试 | pytest + pytest-asyncio + httpx | ✅ 已使用 |
| Lint | ruff（显式规则集） | ✅ 已使用 |
| CI | GitHub Actions（真实 PostgreSQL + 镜像 smoke test + 前端 lint/build） | ✅ 已使用 |
| 文件解析 | PyMuPDF、Markdown/TXT 解析 | ✅ 已使用 |
| 前端 | React 19 + TypeScript + Vite（Oxlint） | ✅ 已使用 |

架构为**模块化单体**，不采用微服务。所有数据库访问都是异步的。

## 快速开始

### 前置要求

| 工具 | 版本 | 说明 |
|---|---|---|
| git | 任意较新版本 | |
| Docker Desktop | 含 Docker Compose v2 | **必需**，数据库跑在容器里 |
| uv | 0.10+ | 本地开发（跑测试 / lint / 迁移）需要 |

> Python 不需要自己装——`uv` 会按 `.python-version` 自动准备 3.12。

### 五步启动

```bash
# 1. 克隆
git clone https://github.com/littlesimlp/knowledge-agent.git
cd knowledge-agent

# 2. 创建本地配置（.env 不进版本库）
cp .env.example .env
#    然后编辑 .env，把 POSTGRES_PASSWORD 改成你的密码

# 3. 构建并启动（首次会下载镜像，约 1–3 分钟）
docker compose up -d

# 4. 确认服务健康
docker compose ps
#    db   → Up (healthy)
#    api  → Up (healthy)

# 5. 验证接口
curl http://127.0.0.1:8000/health
#    {"status":"ok"}
```

交互式 API 文档：<http://127.0.0.1:8000/docs>

> **Windows PowerShell 用户注意**：`curl` 在 PowerShell 5.1 里是 `Invoke-WebRequest` 的别名，
> 输出不是原始 JSON。请改用 `curl.exe http://127.0.0.1:8000/health`。
> 写数据（POST / PATCH）建议直接用 `/docs` 页面，避免命令行引号转义问题。

### 本地开发模式（推荐日常使用）

容器里的 API 是构建那一刻的快照，改代码要重新 build。日常开发应让 **API 跑在宿主机、数据库仍在容器**：

```bash
docker compose stop api          # 释放 8000 端口，避免冲突
cd backend
uv run uvicorn app.main:app --reload --port 8000
```

改完代码存盘即自动重载。容器里的 api 只在 CI 和部署验证时使用。

### 生产部署（同源）

生产用独立 compose 项目，只暴露 `127.0.0.1:8080`：

```powershell
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
```

- 访问 <http://127.0.0.1:8080>；`web` 托管静态文件并把 `/api` 反代到 `api:8000`
- `db` / `api` 不映射宿主端口；生产数据库卷 `knowledge-agent-prod_pgdata`、
  上传目录 `backend/data-prod/` 均与开发环境独立
- `api` 启动时自动执行 `alembic upgrade head`
- 更新：`git pull` → `build` → `up -d`；`down` 不带 `-v` 不会删数据
- 生产备份：
  ```powershell
  cd backend
  uv run python scripts\drill.py --compose-file ..\docker-compose.prod.yml --uploads-dir ..\backend\data-prod\uploads --label prod
  ```
  备份落在 `backups/prod/`；**同盘备份，不能防整机/磁盘损坏**（暂无异地副本）。
- 每天 03:00 的 Windows 计划任务 `KnowledgeAgentProdBackup` 会自动执行上述备份，
  保留最近 7 份；日志在 `backups/prod/last-run.log`。
- 国内网络构建慢时，可覆盖 build arg：
  ```powershell
  $env:UV_DEFAULT_INDEX = "https://pypi.tuna.tsinghua.edu.cn/simple"
  $env:PIP_INDEX_URL   = "https://pypi.tuna.tsinghua.edu.cn/simple"
  docker compose -f docker-compose.prod.yml build
  ```

> ⚠️ 备份与数据在同一块盘，只能防误删/坏数据，**不能防整机或磁盘损坏**；异地副本暂缓。

### 常用命令

```bash
# 数据库
docker compose up -d                                   # 启动 db（和 api）
docker compose ps                                      # 查看状态
docker compose logs -f db                              # 跟踪日志
docker compose exec -T db psql -U knowledge -d knowledge   # 进 psql
docker compose down                                    # 停止（数据保留在卷里）

# 后端
cd backend
uv run python -m pytest -q                             # 跑测试
uv run ruff check .                                    # 跑 lint
uv run alembic current                                 # 当前迁移版本
uv run alembic upgrade head                            # 应用未执行的迁移
```

> ⚠️ **永远不要执行 `docker compose down -v`** ——那个 `-v` 会连数据卷一起删除，本地数据不可恢复。
>
> ⚠️ **本地不要在开发库上执行 `alembic downgrade`** ——它会 DROP 表。需要验证迁移可逆性时切到测试库（见下）。

### 数据库迁移

首次部署、或拉取到含新迁移的代码后，必须在容器内执行迁移：

```bash
docker compose exec api alembic upgrade head
```

查看当前迁移版本：

```bash
docker compose exec api alembic current
# 3d2cb6bc4b94 (head)
```

> ⚠️ **不要在开发库上执行 `alembic downgrade`**——它会 DROP 表，且不保留数据。
> 需要验证迁移可逆性时，切到测试库 `knowledge_test` 再跑（CI 里已经自动做这件事）。

## 前端

界面已覆盖完整闭环：导入文件 → 列表/详情 → 让 AI 生成整理建议 → 手动编辑 → 确认保存（PATCH）。
还支持查看来源原文（弹窗，按需拉全文）与删除条目（二次确认，连带清理来源）。
AI 只填充草稿，用户点保存才写库。

```bash
# 终端 1：后端（开发模式用本地 uvicorn，改代码自动重启）
docker compose stop api
cd backend && uv run uvicorn app.main:app --reload --port 8000

# 终端 2：前端
cd frontend
pnpm install
pnpm dev            # http://127.0.0.1:5173
```

## 测试

测试使用**独立的数据库** `knowledge_test`，每个测试跑在一个事务里并回滚，不会污染开发数据。

首次运行前需要建一次测试库：

```bash
docker compose exec -T db psql -U knowledge -d knowledge -c "create database knowledge_test;"
```

然后：

```bash
cd backend
uv run python -m pytest -q
# 136 passed
```

测试用 `httpx.AsyncClient` + `ASGITransport` 在进程内直连 ASGI 应用，**不启动真实服务、不占端口**。

> 本机 `.env` 启用了 `REQUIRE_AUTH` 时，先在 `backend/` 下执行 `$env:REQUIRE_AUTH="false"` 再跑测试；否则原有接口测试会返回 401。不要用空串清 `.env` 里的认证变量，见 `docs/handoff/02-env-notes.md` §5。

## API 接口

| 方法 | 路径 | 状态码 | 说明 |
|---|---|---|---|
| GET | `/health` | 200 | 存活探针，不查库、不调模型 |
| POST | `/api/entries` | 201 | 创建知识条目 |
| GET | `/api/entries` | 200 | 列出条目（按创建时间倒序） |
| GET | `/api/entries/{id}` | 200 / 404 | 获取单条 |
| PATCH | `/api/entries/{id}` | 200 / 404 | 部分更新（只改传入的字段） |
| DELETE | `/api/entries/{id}` | 204 / 404 | 删除（连带清理孤儿来源与文件） |
| GET | `/api/entries/{id}/sources` | 200 / 404 | 条目关联的来源（**不含全文**） |
| GET | `/api/sources/{id}` | 200 / 404 | 来源详情（含 `extracted_text` 全文） |
| GET | `/api/search` | 200 / 422 | 检索：`q` 必填，可选 `keyword` / `limit` |
| POST | `/api/ask` | 200 / 422 / 503 | 检索 + 模型回答，返回可核实引用与 `grounded` |
| GET | `/api/settings/llm` | 200 | 读取 LLM 配置（key 打码） |
| PUT | `/api/settings/llm` | 200 / 422 | 保存配置；`api_key` 不传=保持，`clear_api_key`=清除 |
| DELETE | `/api/settings/llm` | 204 | 恢复 `.env` 配置 |
| POST | `/api/settings/llm/test` | 200 / 503 | 用当前配置测试模型连接 |
| POST | `/api/imports/text` | 201 / 422 | 导入粘贴文本（JSON） |
| POST | `/api/imports/file` | 201 / 413 / 415 / 422 | 导入文本文件（multipart） |
| POST | `/api/suggestions` | 200 / 422 / 503 | 对一段纯文本求 AI 整理建议（**不落库**） |
| POST | `/api/entries/{id}/suggestions` | 200 / 404 / 422 / 503 | 对已有条目求建议（**不落库**） |

### 导入一篇笔记（推荐方式）

```bash
curl -X POST http://127.0.0.1:8000/api/imports/file \
  -F "file=@我的笔记.md" \
  -F "title=笔记标题" \
  -F "category=Docker"
```

一次导入会写入三条记录：

1. `knowledge_sources` —— **原文全文**（`extracted_text`）+ 文件路径 + 200 字展示片段
2. `knowledge_entries` —— 知识条目（`content` 缺省等于原文）
3. `knowledge_entry_sources` —— 两者的关联

上传的文件落在 `backend/data/uploads/<uuid>.<ext>`（已 gitignore，不会进库）。
**磁盘文件名是重新生成的 uuid**，原始文件名只保存在 `source_name` 字段里用于展示——
这是防止路径穿越的必要措施。

支持的类型：`.txt` / `.md` / `.markdown` / `.pdf`，单文件默认上限 5 MB。

PDF 的两个特殊处理：

- **扫描件检测**：没有文字层（平均每页少于 25 字符）会返回 422 并说明需要 OCR——当前不支持 OCR
- **噪音清理**：自动删除每页重复的页眉/页脚和在 60% 以上页面出现的短行，以及纯数字页码
  （保守策略：宁可留下噪音，也不误删正文）

### 让 AI 给出整理建议

```bash
curl -X POST http://127.0.0.1:8000/api/entries/<id>/suggestions
```

返回标题 / 摘要 / 分类 / 关键词建议，**不会修改条目**。前端把建议填进可编辑草稿，
用户点「保存」才走 `PATCH /api/entries/<id>`。

- `422`：条目正文为空白，不浪费模型调用
- `503`：模型不可用（未配 key、超时、返回不可解析）——调用方应**降级为手动填写**，不要阻塞用户
- 默认 `LLM_PROVIDER=fake`，返回固定建议、不联网；接真实模型见下方「环境变量」

> 创建示例（不使用导入接口时）：

```bash
curl -X POST http://127.0.0.1:8000/api/entries \
  -H "Content-Type: application/json" \
  -d '{"title":"标题","content":"正文","category":"分类"}'
```

> 时间字段（`created_at` / `updated_at`）返回 **UTC**，由前端负责转换为本地时间。
> 更新接口是 `PATCH`（部分更新），不是 `PUT`（整体替换）。
>
> ⚠️ **多行文本不要走 JSON 接口**——JSON 字符串不允许裸换行，会报 `422 Invalid control character`。
> 真实笔记请用上面的 `multipart` 文件接口。

### 检索笔记

```bash
curl "http://127.0.0.1:8000/api/search?q=连接池&limit=10"
curl "http://127.0.0.1:8000/api/search?q=docker&keyword=docker"
```

返回 `[{ "entry": {...}, "snippet": "..." }]`，按「标题命中优先、其次最近更新」排序。

中文**不能**用 PostgreSQL 全文检索的 `simple` 配置：它会把「数据库连接池」整体当成一个 token，
搜「数据库」匹配不到（实测）。所以改用 `ILIKE` 子串检索，并用 `pg_trgm` 的 GIN 索引加速；
`keyword` 走 `keywords @>` 精确过滤。取舍见决策 D-025。

已知边界：没有词干/相关度排序；查询少于 3 个字符时 trigram 索引用不上，会退化为顺序扫描。

### 问知识库

```bash
curl -X POST http://127.0.0.1:8000/api/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"Docker 数据卷和绑定挂载的区别？","limit":5}'
```

返回：

```json
{
  "answer": "...",
  "citations": [{ "entry_id": "...", "title": "...", "snippet": "..." }],
  "grounded": true,
  "reason": "ok",
  "provider": "deepseek"
}
```

三种结果：

- `reason=ok` + `grounded=true`：至少有一条真实引用；
- `reason=no_results` + `grounded=false`：检索为空，**不调用模型**，直接返回固定话术；
- `reason=ungrounded` + `grounded=false`：模型没给出合法引用，丢弃回答，返回固定话术。

引用用编号（`[1] [2]`）而不是 UUID：服务端只做整数区间校验，模型编不出一个"看起来像真的"的 id。
`503` 表示模型不可用，前端应提示后让用户改用手动检索。取舍见 D-026。

### 在界面里配置模型

侧栏「设置」可配置 provider / base_url / model / api_key。配置保存在
`backend/data/llm.json`，**优先级高于 `.env`**，保存后立即生效；「恢复 .env」会删除该文件。

- key 只写不读回：接口只返回「是否已配置」和后 4 位；
- 文件不进数据库，也不进 `drill.py` 的备份包，恢复后需要重新填；
- 单用户认证已上线（M6-1，见 D-029）：`REQUIRE_AUTH=true` 时 `/api/*` 需登录，
  `/health` 与 `/api/auth/*` 为白名单；服务仍只绑 `127.0.0.1`，**HTTPS 未做，不得暴露公网**。

## 项目结构

```
knowledge-agent/
├── docker-compose.yml            # 开发：db + api 两个服务
├── docker-compose.prod.yml       # 生产：db + api + web（nginx），只暴露 127.0.0.1:8080
├── .env.example                  # 环境变量模板（.env 不进库）
├── .github/
│   ├── workflows/ci.yml          # CI：lint + 迁移可逆性 + test + docker build
│   └── pull_request_template.md
├── docs/
│   ├── 01-srs.md                 # 需求规格说明书
│   ├── 02-design.md              # 技术设计与实施基线
│   ├── handoff/                  # 项目状态、决策记录（新人先读这个）
│   └── journal/                  # 作者学习心得（内容不进库）
├── frontend/                     # React 19 + TS + Vite（M3）
│   ├── Dockerfile                # 多阶段构建：pnpm build → nginx
│   ├── nginx.conf                # 静态文件 + /api 反代到 api:8000
│   ├── vite.config.ts            # host 127.0.0.1 + /api 代理到 8000
│   └── src/
│       ├── App.tsx               # 列表 + 详情 + 建议 + 上传 + 提问 + 设置
│       ├── api.ts                # 只写相对路径的 fetch 封装
│       └── types.ts              # 与后端 schema 手工对齐
└── backend/
    ├── Dockerfile
    ├── pyproject.toml
    ├── uv.lock                   # 精确依赖锁定，必须提交
    ├── alembic/                  # 迁移脚本（versions/ 下为生成物）
    ├── app/
    │   ├── main.py               # 应用入口
    │   ├── core/config.py        # 配置（DB_* / LLM_*）
    │   ├── db/                   # 引擎、session、Base
    │   ├── models/               # ORM 模型
    │   ├── schemas/              # 请求/响应契约
    │   ├── parsers/              # txt / md / pdf 解析 + 页眉页码清理
    │   ├── services/             # 业务服务（导入、删除、落盘、检索、问答、配置、llm/ 适配层）
    │   └── api/routes/           # ask / entries / imports / search / settings / suggestions / sources
    ├── data/                     # 上传文件落盘（已 gitignore）
    └── tests/                    # 136 个 pytest（独立测试库 + 事务回滚）
```

## 环境变量

`.env` 由 `.env.example` 复制而来，**不进入版本库**。

| 变量 | 用途 |
|---|---|
| `POSTGRES_USER` | 数据库用户名 |
| `POSTGRES_PASSWORD` | 数据库密码（本地开发用，不要复用真实密码） |
| `POSTGRES_DB` | 数据库名 |
| `LLM_PROVIDER` | `fake`（默认，不联网）/ `deepseek` / `siliconflow` |
| `LLM_API_KEY` | 真实 key；也可在界面「设置」里配置（优先于 `.env`） |
| `LLM_BASE_URL` | 留空则用 provider 默认地址 |
| `LLM_MODEL` | 必须显式填（如 `deepseek-flash`），不设默认值；模型名以平台当前文档为准，见 `docs/handoff/06-real-model-acceptance.md` |
| `LLM_TIMEOUT_SECONDS` | 模型调用超时，默认 30 秒 |
| `LLM_MAX_INPUT_CHARS` | 送给模型的正文上限，默认 8000 字符 |

应用侧的连接参数（`DB_HOST` 等）默认值为本机 `127.0.0.1:5432`；在 Docker Compose 里会被覆盖成服务名 `db`。
所以同一份配置既能在容器里跑、也能在宿主机跑。

> 界面里保存的配置写入 `backend/data/llm.json`，优先于上表；删除该文件即回退到 `.env`。

新增配置项时，**必须同步更新 `.env.example`**，否则其他人拉下来会启动失败。

## 协作流程

> `main` 是受保护分支：**任何人都不直接推送 `main`**，所有改动必须走 Pull Request 且 CI 通过。

### 一次完整的改动

```bash
# 1. 同步主干
git checkout main
git pull --rebase

# 2. 建分支（命名规范见下）
git checkout -b feat/knowledge-source-model

# 3. 开发并提交
git add -A
git commit -m "feat(db): add knowledge source model"

# 4. 推送
git push -u origin feat/knowledge-source-model

# 5. 在 GitHub 上点 "Compare & pull request"，按模板填写描述
# 6. 等 CI 变绿 → 至少 1 人 Approve → Squash and merge
# 7. 合并后删除分支
```

### 分支命名

| 前缀 | 用途 | 示例 |
|---|---|---|
| `feat/` | 新功能 | `feat/knowledge-crud` |
| `fix/` | 缺陷修复 | `fix/db-timeout` |
| `docs/` | 仅文档 | `docs/api-contract` |
| `refactor/` | 重构（不改行为） | `refactor/split-routers` |
| `chore/` | 构建、依赖、配置 | `chore/bump-deps` |

多人并行时可加人名前缀：`wx/feat-knowledge-crud`。

### 提交信息规范（Conventional Commits）

```
<type>(<scope>): <description>

feat(api): add knowledge entry CRUD endpoints
fix(db): handle connection pool exhaustion
docs(readme): clarify quick start steps
chore(deps): bump fastapi to 0.147
```

| type | 含义 |
|---|---|
| `feat` | 新功能 |
| `fix` | 修复 bug |
| `docs` | 只改文档 |
| `refactor` | 重构，不改变外部行为 |
| `test` | 只改测试 |
| `chore` | 构建、依赖、工具配置 |
| `ci` | CI 配置 |

### PR 要求

- 描述必须回答三件事：**做了什么 / 为什么 / 怎么验证**
- CI 的 `Lint & Test` 和 `Docker build` 必须全绿
- 涉及数据库结构的改动，**必须同时提交 Alembic 迁移**，并在 PR 里说明迁移是否可逆
- 涉及 `.env` 新增变量，必须同步更新 `.env.example`
- 新增接口或修改接口语义，必须更新本文档的「API 接口」一节

### 不要做的事

| ❌ | 原因 |
|---|---|
| 直接 push `main` | 分支保护会拒绝；即使能推也不要 |
| 提交 `.env` 或任何密钥 | 仓库是 public |
| 提交 `uv.lock` 的冲突残留 | 会让所有人的依赖装不上 |
| 对 `main` 使用 `git push --force` | 会覆盖他人提交；需要时用 `--force-with-lease` |
| 在开发库上跑 `alembic downgrade` | 会 DROP 表，数据不保留 |
| 手工改数据库结构而不写迁移 | 别人拉代码后环境不一致 |
| 把真实知识数据提交进库 | 隐私；`data/` 已在 `.gitignore` |

## 文档索引

| 文档 | 内容 | 读者 |
|---|---|---|
| [`docs/handoff/07-stage-archive.md`](docs/handoff/07-stage-archive.md) | **V1 阶段性归档：功能现状、部署问题、运行与核心模块** | **首先阅读** |
| [`docs/01-srs.md`](docs/01-srs.md) | 需求规格说明书 V1.0 | 所有人 |
| [`docs/02-design.md`](docs/02-design.md) | 技术设计与实施基线 | 所有人 |
| [`docs/handoff/00-project-state.md`](docs/handoff/00-project-state.md) | 归档前的详细项目状态、进度、已知的坑 | 需要查历史细节时阅读 |
| [`docs/handoff/01-decisions.md`](docs/handoff/01-decisions.md) | 技术决策记录（为什么这样选） | 所有人 |
| [`docs/handoff/03-issue-log.md`](docs/handoff/03-issue-log.md) | 问题全记录（现象 → 根因 → 修复） | 所有人 |
| [`docs/handoff/04-backup-restore.md`](docs/handoff/04-backup-restore.md) | 备份与恢复演练、RPO/RTO | 部署/运维 |

## 路线图

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0 | 工程骨架：仓库、FastAPI、PostgreSQL、Docker、CI | ✅ 完成 |
| M1 | 知识条目 CRUD：SQLAlchemy 模型、Alembic 迁移、REST 接口、独立测试库 | ✅ 完成 |
| M2 | 文件解析（PDF / Markdown / TXT）+ 来源记录 | ✅ 完成 |
| M3 | AI 整理建议（标题/摘要/关键词/分类）+ 前端确认式写入 | ✅ 完成 |
| M4 | 检索与基础 RAG 问答 | ✅ 完成 |
| M4-1 | 检索接口：pg_trgm 子串 + keywords 过滤 | ✅ 完成 |
| M4-2 | RAG 问答：检索 + 引用校验 + 前端提问框 | ✅ 完成 |
| M5 | 备份恢复 + 运行时配置 + 真实部署 | ✅ 完成 |
| M5-1a | 手工备份/恢复演练 | ✅ 完成 |
| M5-1b | 一键演练脚本 `scripts/drill.py` | ✅ 完成 |
| M5-2a | 前端配置 provider / model / key | ✅ 完成 |
| M5-2b | 同源部署（nginx + compose） | ✅ 完成 |
| M5-3 | 生产备份覆盖 + 计划任务（保留 7 份） | ✅ 完成 |
| M6 | 真实使用与小范围试用（待规划） | ⬜ |

## License

本项目采用 [AGPL-3.0](LICENSE)。

选择它的原因：PDF 解析依赖 PyMuPDF（AGPL-3.0 双许可），而 AGPL 要求衍生作品以同样许可发布。
详见 `docs/handoff/01-decisions.md` 的 D-017。

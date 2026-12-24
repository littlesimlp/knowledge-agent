# Knowledge Agent V1 阶段性归档

> 归档日期：2026-12-24（Asia/Shanghai）
> 代码基线：`main @ 789f1b7`（仅文档同步）；功能基线 `36b2208`（tag `v1.0.0`）
> 阶段结论：**V1 本地单用户版可运行，阶段性归档；未上线公网。**
>
> 本文是归档入口：说明现在有什么、哪些能用、部署停在哪里、怎样运行和从哪读代码。
> 历史验收细节仍见 `00`～`06`；本文中的“本轮复核”专指 2026-12-24 的检查。

## 1. 归档结论

- 项目目标是把读过的技术资料变成可检索、可追溯的个人知识库。V1 的完整本地闭环已经跑通：**导入文件 → 保存来源 → 查看/编辑条目 → 让 AI 给整理建议 → 用户确认保存 → 关键词/子串检索 → 带引用校验的问答 → 删除**，并加上了单用户登录、同源部署、备份恢复脚本和 CI。
- 这是**本机可用的单用户版本**，不是已上线的公网服务。生产形态的 compose 只发布 `127.0.0.1:8080`；没有公网服务器、域名解析和 TLS。
- 项目暂停在 **M6-2 线上部署 / M6-3 演示数据之前**，是用户决定收口并暂缓推进，不是已定位到某个尚未修好的主流程代码故障。
- 本次归档只新增/更新文档，没有删除数据、停止服务、清理 Docker 卷或修改运行配置，也没有提交或推送 Git。

## 2. 当前状态与验证

### 2.1 代码与运行环境

| 项 | 归档时状态 |
|---|---|
| Git | `main` 与 `origin/main` 同步于 `789f1b7`；该提交仅同步文档，功能基线为 `v1.0.0` 标签所指的 `36b2208`；无在途功能分支 |
| 工作区 | 写归档文档前干净；本轮补跑测试和构建后仅有归档文档改动 |
| 运行环境 | Windows + Docker Desktop；归档复核时 Docker 29.8.2 可用 |
| 生产形态容器 | `knowledge-agent-prod-{web,api,db}-1` 三个容器 healthy；开发库 `personal-agent-db-1` healthy |
| 网络暴露 | 仅生产 `web` 映射 `127.0.0.1:8080`；生产 `db` / `api` 只在 compose 内网，开发库映射 `127.0.0.1:5432` |
| 应用入口实测 | `GET /` 返回 200；`GET /api/auth/status` 返回 `auth_enabled=true`、未登录；未登录 `GET /api/entries` 返回 401 |
| 生产库迁移 | `docker compose -f docker-compose.prod.yml exec -T api alembic current` → `0de511119ced (head)` |

### 2.2 本轮实际复跑

- 后端：在 `backend/` 下临时设置 `REQUIRE_AUTH=false` 后运行 `uv run --frozen python -m pytest -q`：**136 passed in 16.52s**；`uv run --frozen ruff check .`：**All checks passed**。
- 前端：`pnpm lint`：**0 warnings，0 errors**；`pnpm build`：**成功**。
- 本轮**没有**输入登录密码、读取知识内容、发起真实模型调用，也没有重新走导入/编辑/提问的端到端流程；这些项目的最后完整验收记录见 `05-agent-context.md`、`06-real-model-acceptance.md`。本轮实测与历史验收是两类证据，不互相替代。

### 2.3 历史验收依据（不是本轮重跑结果）

- `05-agent-context.md` 记载 2026-12-22：136 passed、ruff 全绿、`pnpm lint/build`、`nginx -t`、`compose config` 通过，CI 三个 job 全绿。
- `06-real-model-acceptance.md` 记载 2026-12-15 在生产形态本地栈验收真实模型：中文整理建议、带引用问答、上游失败时 503 降级且手动 CRUD/检索可用。该记录只说明当时配置与测试数据的验收结果，不代表对所有输入、模型版本或场景的质量保证。
- `05-agent-context.md` 记载 2026-12-16 单用户登录端到端闭环通过。认证相关回归测试现在仍在 136 项测试内。
- 历史计时、成本、条目数等只保存在对应验收记录里，不是当前承诺或容量指标。

## 3. 已实现功能与可用范围

### 3.1 功能清单

| 功能 | 可用入口 | 当前可确认的状态与边界 |
|---|---|---|
| 文件导入与解析 | 前端“导入文件”；`POST /api/imports/file` | 支持 `.txt` / `.md` / `.markdown` / `.pdf`，默认单文件上限 5 MB。成功后一次事务写入条目、来源和关联；上传原文以 UUID 文件名落到数据目录。PDF 只处理有文字层的文档；扫描件因无文字层会返回需要 OCR 的提示，**不支持 OCR**。 |
| 粘贴文本导入 | 仅 API：`POST /api/imports/text` | 创建条目、来源和关联；当前前端没有粘贴文本入口。 |
| 查看、编辑、删除 | 前端列表、详情、编辑表单、来源原文弹窗；条目 CRUD API | 可查看条目、修改标题/摘要/分类/关键词/正文并确认保存、二次确认删除。删除条目时连带删除不再被引用的来源记录与磁盘文件，事务提交后才删文件。前端没有“新建空白条目”表单；直接创建走 `POST /api/entries`。 |
| AI 整理建议 | 前端对已选条目生成建议；API 可对一段纯文本或已有条目生成 | 返回标题、摘要、关键词、分类建议，**不落库**；用户点保存后才走 `PATCH /api/entries/{id}`。默认 `fake` 不联网；支持 DeepSeek / SiliconFlow 的 OpenAI 兼容接口。模型失败返回 503，手动 CRUD 和检索仍可用。真实模型配置的可用性仅以 `06-real-model-acceptance.md` 的历史验收为据。 |
| 关键词/子串检索 | `GET /api/search?q=...`；`/api/ask` 内部也调用它 | 对 `title`、`content` 做逐字连续子串匹配（`ILIKE` + `pg_trgm` 索引），可按 `keywords` 精确过滤。**没有**分词、同义词、语义检索或相关度模型。标题命中优先，其次最近更新。 |
| 带引用问答 | 前端“问知识库”；`POST /api/ask` | 先取检索候选；无结果直接返回 `no_results`，不调模型；有候选才调模型并校验引用编号，无合法引用则返回 `ungrounded` 固定话术。引用只到条目和片段，不到来源页码/行号。`grounded=true` 只表示编号通过服务端校验，不等于每句话都经事实核验。 |
| 单用户认证 | 前端登录页/退出；`/api/auth/{login,logout,status}` | scrypt 口令哈希 + HMAC 签名的无状态 cookie；保护 `/api/*`，白名单为 `/health` 与 `/api/auth/*`；`REQUIRE_AUTH=true` 缺凭据会拒绝启动。只有一个共享口令和一个默认空间，没有用户表、角色/细粒度权限、密码找回或单人会话撤销。 |
| 模型配置 | 前端“设置”；`/api/settings/llm*` | 可改 provider、base_url、model、api_key 并测试连接；配置保存到 `backend/data[-prod]/llm.json`，优先于 `.env`，保存后无需重启；key 只写不读回。该文件不进 Git、不进数据库备份包，恢复后要重新配置。 |
| 本地同源部署 | `docker-compose.prod.yml`，访问 `http://127.0.0.1:8080` | nginx 托管构建后的前端并反代 `/api/` 到 `api:8000`；仅 loopback 发布。`api` 启动先 `alembic upgrade head`。这是本机部署，不是公网上线。 |
| 备份/恢复演练 | `backend/scripts/drill.py`、`backup-prod.ps1`、Windows 计划任务 `KnowledgeAgentProdBackup` | 对数据库 + 上传目录做备份、恢复到临时库、比对行数与 SHA-256。历史演练通过；**归档当天最近一次计划任务失败，详见 §4.3，不计为成功备份**。 |

### 3.2 界面与 API 的差别

以下能力在代码/API 中存在，但不是当前网页上的独立入口，验收或演示时不要混说：

- 前端左侧“筛选条目”只是对**已加载到浏览器的条目**做本地字符串筛选；真正调用后端子串检索的独立结果页没有接在前端，`/api/ask` 会在后台使用检索。
- `POST /api/imports/text`（粘贴文本导入）、`POST /api/entries`（直接建条目）、`POST /api/suggestions`（对任意纯文本求建议）是 API 能力，当前前端没有对应完整表单。
- 开发时可直接打开 API 交互文档 `http://127.0.0.1:8000/docs`（后端在宿主机 8000 运行时）。

### 3.3 已知能力边界与未实现项

- **检索是 V1 的明确边界，不是待修 bug**：`/api/ask` 把整个 `question` 当子串检索；长自然语言问句、跨标点/换行片段、只存在于 `summary` / `keywords` / `category` 的词、语义相近但用词不同的问法都可能返回 `no_results`。演示/使用时用 2–8 字且原样出现在标题或正文中的短关键词或短语。前端提问框实例目前仍是长问句形式，容易误导，属于已知展示不一致。
- PDF 不做 OCR；页眉/页脚清理采用保守规则，宁可留噪音；少于 3 个字符的查询用不上 trigram 索引，会退化为顺序扫描（功能仍可用，并非硬错误）。
- 需求文档中的“重复提示与知识关联/图谱”没有查到实现；数据模型预留了条目—来源多对多，为后续关联留了位置，但当前没有重复检测、自动合并或知识图谱 UI。数据中的 `workspace_id` 固定为占位默认空间，不能当作已有多租户隔离。
- 没有结构化 AI 耗时/token/失败统计，也没有上游 `usage` 记录或指标看板；`NFR-06` 的可观测性部分未落地，相关耗时/成本仅是历史手工记录。
- 多用户、独立知识空间、配额、密码找回、公网多实例、队列/异步任务、向量数据库、扫描件 OCR 均未实现或在 SRS 中明确留待后续，不要当作隐藏功能。

## 4. 部署问题：卡在哪里、试过什么、还缺什么

### 4.1 已经跑通的部分

- 开发栈：Docker 里的 PostgreSQL + 宿主机 FastAPI；以及前端 Vite 代理，均被历史验收使用过。
- 生产形态本地栈：`db + api + web(nginx)`，只暴露 `127.0.0.1:8080`；同源上传、问答、重启持久化、开发/生产卷隔离均有历史验收。归档复核时三容器 healthy、生产入口 200、认证启用且未登录 API 返回 401。
- 单用户认证：M6-1 已完成，并在本地生产入口做了历史端到端闭环；当前实时状态只读验证到 `auth_enabled=true` 和 401。
- 模型接入：真实供应商链路在 2026-12-15 用本地生产栈和虚构小样本验收过；默认开发/CI 仍用 fake，不访问网络。
- 备份：开发与生产备份恢复演练曾通过；生产计划任务在 2026-12-22 曾 `LastTaskResult=0` 并校验通过。**但此后有一次失败，见下。**

### 4.2 公网部署尚未解决的事项

| 事项 | 状态 / 尚未解决 | 性质 |
|---|---|---|
| 线上主机与域名接入 | 没有已购买并配置的云服务器；已有域名但未配置到线上主机；未执行 M6-2 的建机、防火墙、部署步骤 | 未开始的外部部署工作，不阻塞本机演示 |
| HTTPS / 反向代理 | Caddy、TLS 证书、域名入口均未配置；当前只有本机 HTTP `127.0.0.1:8080` | 未完成；**HTTPS 完成前不要把 8080 或任何 API 暴露到公网** |
| `Secure` cookie 在真实 HTTPS 入口生效 | 已提前修好转发头链路并加回归测试：nginx 透传 `X-Forwarded-Proto`，uvicorn 信任内网转发头；但真正经过 Caddy/TLS 的 `Set-Cookie` 尚未实测 | 前置代码已做，端到端仍待上线验证；当前 HTTP 本机访问没有真正开启 `Secure` |
| 演示数据与对外展示 | M6-3 暂缓；未准备可公开的演示数据，也不能用个人真实笔记做公网材料 | 暂缓，不影响本地自用 |
| 真实 HTTPS 边界/多用户访问 | 只有单用户口令；没有面向多用户、配额、找回密码、会话单独撤销；API 仅适合内网/回环 | 产品范围限制；要公开服务时必须重新评估，不是改端口即可 |

结论：**没有发现“本地主流程起不来”的未解故障；尚未跨过的是从本机演示到公网服务的最后一公里，以及对应安全/运维条件。项目当前仍是按决定暂缓，而非承诺马上上线。**

### 4.3 当前未决运维问题：今天的自动备份没有成功

- 2026-12-24 09:35 的计划任务 `KnowledgeAgentProdBackup` 上次运行 `LastTaskResult=3221225786`（`0xC000013A`，非成功状态；通常表示进程被中断，具体原因本轮未定位）。
- 该次新建的 `backups/prod/20261224-093519/` **没有任何文件**；`backups/prod/last-run.log` 只有时间标题，没有 `result : PASS` 或可用的 manifest/校验结果。按时段看，当时 Docker 尚未就绪；随后约 10:08 Docker Desktop 才启动，**但这只是时间相关性，未做根因确认**。
- 最后一份可核实成功备份是 `backups/prod/20261222-110258/`（历史记录与文件存在，归档前最近一次成功校验）。不要把今天目录存在或计划任务下次时间为明天当作备份成功。
- 任务仍处于 Ready，下次计划为 2026-12-25 03:00。**重新启用项目或继续长期运行前，应先确认 Docker 已健康，再人工重跑生产备份演练，核对日志 `PASS`、行数/哈希校验和备份文件；本轮归档没有代跑或修改它。**

### 4.4 未完全解决的恢复与运维风险

- 备份和数据在同一台机器/同一块盘，不能防整机或磁盘损坏；没有异地副本，也没有已实现的加密备份。
- `.env`、`backend/data/llm.json` 和 `backend/data-prod/llm.json` 不在备份包里；恢复环境后要重新配置凭据/模型 key。文档与记录不得写入真实值。
- 备份任务依赖 Windows 登录会话和 Docker Desktop；机器关机、睡眠或 Docker 未就绪时可能跳过/失败。历史上的电池条件已放宽并曾验证，但今天的结果说明仍不能把“计划存在”当作“每晚必然有成功备份”。
- 已踩过并已被配置/文档收敛的坑：`.env` 的 scrypt hash 中 `$` 要写成 `$$` 才能穿过 Compose；PowerShell 空串会删环境变量；会话里残留的 `REQUIRE_AUTH=false` 会压过 `.env` 污染生产；镜像重建要覆盖所有有改动的服务。它们不是新功能，但恢复工作时要先读 `02-env-notes.md` §5 与 `03-issue-log.md` I/J 节。

## 5. 怎么运行与配置依赖

### 5.1 依赖与前置

| 用途 | 依赖 | 配置/锁定位置 |
|---|---|---|
| 数据库与部署运行时 | Docker Desktop（含 Compose v2）；本机实测 Docker 29.8.2 / Compose v5.6.0 记录 | `docker-compose.yml`、`docker-compose.prod.yml`；PostgreSQL `16-alpine` |
| 后端本地开发/测试/备份 | Python 3.12（由 uv 下载管理）、uv（本机 0.10.11） | `backend/.python-version`、`backend/pyproject.toml`、`backend/uv.lock` |
| Python 库 | FastAPI 0.146 系、SQLAlchemy 2.x async + asyncpg、Alembic、PyMuPDF、httpx、pydantic-settings、pytest、ruff 等 | `pyproject.toml` 声明范围，`uv.lock` 精确定版；不要用系统 Anaconda Python |
| 前端开发/构建 | Node 24（本机 24.20.0）、pnpm 10.30.3（前端 Dockerfile 固定同版本） | `frontend/package.json`、`frontend/pnpm-lock.yaml`；React 19 + TS + Vite 8 + Oxlint |

不是必须安装本机 PostgreSQL：开发和测试数据库都跑在 Docker。只运行本机生产形态栈时，Docker 是核心；`uv`/Node 主要用于本地开发、测试或维护。迁移里启用了 `pg_trgm`。

### 5.2 环境变量与凭据

- 根目录 `.env` 不进 Git；模板是 `.env.example`。新机器复制后必须改 `POSTGRES_PASSWORD` 等；不要复用真实密码，更不要把实际 `.env`、API key、密码贴在文档/日志/聊天里。
- 变量分组：
  - `POSTGRES_USER/PASSWORD/DB`：Compose 的数据库账号/库名；容器内后端由 Compose 注入 `DB_HOST=db` 及对应 `DB_*`。
  - `LLM_PROVIDER` 默认 `fake`；真实可用 `deepseek` / `siliconflow`。`LLM_MODEL` 必须显式写（具体模型名以供应商当前文档/控制台为准，历史验收曾用 `deepseek-flash`，不要假设旧名字永久有效）；`LLM_API_KEY`、`LLM_BASE_URL` 可选，超时/输入字数/输出 token 上限有默认值。
  - `REQUIRE_AUTH`、`AUTH_PASSWORD_HASH`、`AUTH_SECRET`：生产认证开关与凭据。生产 compose 默认 `true`，缺 hash/secret 会 fail-fast 拒绝启动。口令 hash 由 `app.core.auth.hash_password` 生成；`AUTH_SECRET` 用高熵随机值，不写文档。
- 运行时覆盖：前端“设置”写 `backend/data/llm.json`（开发）或 `backend/data-prod/llm.json`（生产），优先级为**运行时文件 > 环境变量/.env > 默认值**。这两个文件已被 `.gitignore`，不在数据库/备份内。
- 本机 `.env` 已存在，不能当模板提交。当前 `.env` 带生产认证配置，且 Compose 对 shell 环境变量优先：**本地跑测试/开发 uvicorn 时在该 shell 临时设 `$env:REQUIRE_AUTH="false"`；执行生产 compose 命令前在 shell 中 `Remove-Item Env:REQUIRE_AUTH`，避免残留值覆盖 `.env` 的 true。** 不要把生产数据卷/目录与开发目录混用。
- `uv` 的统一写法是 `uv run --frozen ...`；国内镜像加速只在构建参数/环境临时指定，不要让 `uv lock` 把 `uv.lock` 的来源 URL 改写。前端用 `pnpm install --frozen-lockfile`。

### 5.3 常用命令（PowerShell，仓库根目录）

#### 本机生产形态栈（当前归档时正在运行）

```powershell
cd D:\personal-agent
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
curl.exe -sS http://127.0.0.1:8080/api/auth/status
```

打开 <http://127.0.0.1:8080>。已有镜像/源码未变时 `up -d` 即可；首次或改动代码后先 `docker compose -f docker-compose.prod.yml build`。不要执行带 `-v` 的 down：`docker compose -f docker-compose.prod.yml down -v` 会删除生产卷 `knowledge-agent-prod_pgdata`。需要停止时只用不带 `-v` 的 stop/down，并先得到用户同意。

先把 `.env` 配好才启动；`.env.example` 的 `REQUIRE_AUTH=true` 配空凭据是故意的 fail-fast 模板，不是可直接启动的最终配置。开发和生产数据目录/卷分开：

- 开发库卷 `personal-agent_pgdata`、上传/设置 `backend/data/`；
- 生产库卷 `knowledge-agent-prod_pgdata`、上传/设置 `backend/data-prod/`。

#### 本地开发（热更新）

```powershell
cd D:\personal-agent
docker compose up -d db
cd backend
uv sync --frozen
$env:REQUIRE_AUTH = "false"   # 仅当前 shell；本机 .env 带生产认证时必须
uv run --frozen uvicorn app.main:app --reload --port 8000
```

另一个终端：

```powershell
cd D:\personal-agent\frontend
pnpm install --frozen-lockfile
pnpm dev
```

开发地址 <http://127.0.0.1:5173>，Vite 把 `/api` 代理到 `http://127.0.0.1:8000`；API 文档 <http://127.0.0.1:8000/docs>。如果开发 compose 的 `api` 容器占了 8000，先 `docker compose stop api`。日常改代码用宿主机 uvicorn；容器里的镜像是构建时快照，不会自动热更新。

#### 测试与检查

```powershell
cd D:\personal-agent
docker compose up -d db
cd backend
$env:REQUIRE_AUTH = "false"
uv run --frozen python -m pytest -q
uv run --frozen ruff check .
```

2026-12-24 本轮结果：136 passed（16.52s）、ruff 全通过。首次新环境若提示 `knowledge_test` 不存在，需按 README 在开发库容器里创建一次测试库；不要指向生产库。

```powershell
cd D:\personal-agent\frontend
pnpm lint
pnpm build
```

2026-12-24 本轮结果：lint 0 warnings/0 errors，build 成功。CI 配置在 `.github/workflows/ci.yml`：后端 lint + 迁移 upgrade/downgrade + pytest，Docker build/smoke test + nginx 语法，前端 lint + build。

#### 生产备份（先确认 Docker 健康，再执行）

```powershell
cd D:\personal-agent\backend
uv run --frozen python scripts\drill.py `
  --compose-file ..\docker-compose.prod.yml `
  --uploads-dir ..\backend\data-prod\uploads `
  --label prod
```

预期日志包含 `result : PASS`，备份目录有 dump、uploads 包、校验清单，并核对行数和文件 SHA-256。归档当天任务失败过；先读 `backups/prod/last-run.log` 并重跑验证，不要假定自动备份已恢复。

### 5.4 数据与迁移

- 三张业务表：`knowledge_entries`（标题、正文、摘要、分类、关键词数组、时间戳、占位 `workspace_id`）；`knowledge_sources`（来源类型/名称/URL/路径、完整 `extracted_text`、短片段）；`knowledge_entry_sources`（多对多关联）。`alembic_version` 由 Alembic 维护。
- 当前 head 是 `0de511119ced`（pg_trgm 扩展 + 标题/正文 GIN 索引）；生产容器启动会先 `alembic upgrade head`。仅在测试库做 downgrade 验证；**不要在开发库/生产库执行 `alembic downgrade`**。
- 上传文件在 `backend/data/uploads/<uuid>.<ext>`（开发）或 `backend/data-prod/uploads/`（生产）；数据库存相对路径，不存文件本体。原文件名只用于展示，磁盘名由 UUID 重写。

## 6. 核心模块怎样组织

### 6.1 后端（`backend/app/`）

| 模块 | 职责 |
|---|---|
| `main.py` | FastAPI 入口；注册 8 个 router；HTTP 认证中间件；`/health`；根路径跳转 `/docs` |
| `core/config.py` | pydantic-settings 配置：DB（兼容 `DB_*` / `POSTGRES_*`）、LLM、认证、数据目录、上传上限等；优先级 环境变量 > `.env` > 默认值 |
| `core/auth.py`、`core/session.py` | scrypt 口令哈希/常量时间校验；HMAC 签名无状态 cookie（`ka_session`，7 天 TTL）；启用认证启动检查 |
| `db/` | async SQLAlchemy engine、`AsyncSession`、`get_session`、DeclarativeBase |
| `models/` | ORM：`KnowledgeEntry`、`KnowledgeSource`、`KnowledgeEntrySource`；`workspace_id` 当前为固定默认空间 |
| `schemas/` | Pydantic 请求/响应契约（与 ORM 分开）；含 `keywords` 规范化、LLM 设置/问答契约等 |
| `api/routes/` | HTTP 适配层：`auth`、`entries`、`imports`、`sources`、`search`、`ask`、`suggestions`、`settings`；依赖注入会话与 LLM，做状态码映射 |
| `parsers/` | 可插拔文本解析：`text.py`（多编码回退）、`pdf.py`（PyMuPDF + 扫描件判定）、`cleanup.py`（保守页眉/页脚/页码清理）、`base.py`（ParseStatus/ParseResult）、`__init__.py`（后缀白名单/分发） |
| `services/imports.py` | 把来源、条目、关联作为一个事务写入；导入接口共用这一份规则 |
| `services/entries.py` | 删除条目后清理无其他引用的来源/文件；判断路径必须位于 data 目录内；事务提交后再删除文件 |
| `services/storage.py` | 把上传字节写到 data 目录，UUID 重命名，返回相对路径 |
| `services/search.py` | 转义 ILIKE 通配符，按标题/正文子串检索，可选 keywords 精确过滤，生成展示 snippet |
| `services/ask.py` | RAG 编排：检索 → 无命中直接兜底 → 调模型 → 校验编号并去重 → 映射真实条目引用；无合法引用则 `ungrounded` |
| `services/llm_config.py`、`services/llm/` | 运行时配置（文件覆盖 env，key 打码/只写）；`LLMProvider` 协议、`FakeProvider`、`OpenAICompatProvider`、工厂；真实模型失败映射到 LLM 错误 |
| `alembic/` + `alembic.ini` | 异步迁移脚本与版本；head `0de511119ced` |
| `scripts/drill.py`、`scripts/backup-prod.ps1` | 备份→恢复→校验演练；生产每日任务包装脚本 |

### 6.2 前端（`frontend/`）

| 模块 | 职责 |
|---|---|
| `src/App.tsx` | 单页主要界面与状态：加载条目、导入、过滤、选择/编辑/保存、AI 建议草稿、删除确认、来源弹窗、提问、设置弹窗、主题、登录态 gating；未使用 router 或 UI 组件库 |
| `src/Login.tsx` | 单用户登录表单与错误提示 |
| `src/api.ts` | 全部 fetch 封装；相对路径；`credentials: same-origin`；401 统一发出未授权事件（排除认证接口自身的密码错误）；文件上传使用 FormData，不手动设 Content-Type |
| `src/types.ts` | 与后端 schema 手工对齐的 TS 类型 |
| `src/icons.tsx`、`src/App.css` | 内联 SVG 图标；CSS 变量设计系统、深浅主题与响应式样式 |
| `frontend/nginx.conf` | 生产同源：静态文件 + `/api/` 反代 `api:8000`；透传 `X-Forwarded-Proto`；请求体上限 6 MB、模型超时 60s |
| `frontend/Dockerfile` | Node 24 构建 → nginx 1.27 运行时镜像 |
| `frontend/vite.config.ts` | 开发绑定 `127.0.0.1:5173`，将 `/api` 代理到 `127.0.0.1:8000`；不加 CORS |

### 6.3 关键调用链（读代码顺序）

1. **导入文件**：`App.tsx handleUpload` → `POST /api/imports/file` → `routes/imports.py`（后缀/大小校验、落盘）→ `parsers` → `services/imports.create_entry_with_source` → 三张表。导入立即产生可浏览条目和来源，不需要模型。
2. **AI 建议、确认保存**：选中条目 → `POST /api/entries/{id}/suggestions` → `api/deps.py` 取 LLM provider → `llm_config`/适配器 → 返回建议、不写库 → 前端填可编辑表单 → 用户点保存 → `PATCH /api/entries/{id}`。失败时手动编辑/保存不被阻塞。
3. **问答**：`POST /api/ask` → `services/ask.answer_question` → `services/search.search_entries`；无命中即返回固定 no_results（不调模型）；有命中才把候选编号交给 provider → 校验引用编号、映射 `Citation` → 结果给前端。`grounded` 是引用结构防线，不是事实核验。
4. **删除**：`DELETE /api/entries/{id}` → `services/entries.delete_entry_cascade`（统计其他引用 → 删除条目/孤儿来源 → commit）→ 路由层 `remove_files` 在提交成功后删文件并记录失败日志。
5. **认证**：前端启动 `GET /api/auth/status` → 未登录显示 `Login` → `POST /api/auth/login` 校验 scrypt、签 cookie → 之后所有 `/api/*` 由 `main.py auth_guard` 校验；401 触发未授权事件回登录态。`/health` 与认证接口白名单。

### 6.4 测试与部署物料

- 后端测试在 `backend/tests/`，15 个文件、136 项；`conftest.py` 用真实 PostgreSQL 的独立测试库 `knowledge_test` + 每测试事务回滚 + `dependency_overrides` 注入 session，`httpx.ASGITransport` 直连 ASGI 应用。不要为了测试改生产逻辑或把测试指向生产库。
- 部署：根目录 `docker-compose.yml`（db + api）与 `docker-compose.prod.yml`（db + api + web）；后端 Dockerfile 用 `uv sync --frozen --no-dev` 后启动 uvicorn，生产 compose 覆盖 command 为迁移后启动并信任内网转发头；前端镜像用 pnpm 构建静态文件后交给 nginx。
- 版本与陷阱背景见 `01-decisions.md`（特别是 D-025 检索、D-026 引用、D-027 模型配置、D-028 生产部署、D-029 单用户认证、D-030 检索边界）、`02-env-notes.md`、`03-issue-log.md`、`04-backup-restore.md`。`docs/01-srs.md` 是最初需求与验收标准；若与后续已接受的 V1 边界冲突，以决策记录和归档状态说明为准。

## 7. 如果将来重新启用，先做什么

1. 先确认目标：是继续本地自用、做交付演示，还是重启公网 M6-2。不要默认要上线；`M6-2` / `M6-3` 仍属于未获重新确认的范围。
2. 确认 Docker Desktop 已启动并 `docker compose -f docker-compose.prod.yml ps` 三容器 healthy；不要动数据卷。若只是长期移交，保留现有卷与 `data-prod`，不要运行 `down -v`。
3. **优先复核备份**：查看今天的失败目录/日志与任务结果，Docker 健康后人工重跑生产备份并确认 `PASS`；在此之前把最后可核实成功备份 `20261222-110258` 视为恢复基线。
4. 若恢复公网：重新确认服务器、域名/TLS、Caddy、防火墙和凭证策略；真实 HTTPS 下实测登录响应 `Set-Cookie` 的 `Secure`，不要把“本地转发头修复通过”说成“线上 HTTPS 已验证”。在此之前只保留 loopback 访问。
5. 若要改功能，先读 `AGENTS.md` 与决策记录；V1 的短子串检索边界是已确认取舍，不要把它当普通缺陷直接“修”成别的检索方案。改代码后至少跑上述 136 项后端测试、ruff、前端 lint/build；涉及容器/迁移时重建对应镜像并验证真实入口。

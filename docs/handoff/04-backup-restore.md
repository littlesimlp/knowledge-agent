# 备份与恢复演练（M5-1 / M5-3）

> 状态：**M5-1a / M5-1b / M5-3 已完成（2026-11-06 / 11-10 / 12-03）**；
> 计划任务已配置。
> 结论：开发与生产都完成过“备份 → 独立库/目录恢复 → 行数与哈希校验”，全部通过。

## 1. 备份范围

| 对象 | 位置 | 是否进备份 |
|---|---|---|
| PostgreSQL 数据库 `knowledge` | Docker 卷 `personal-agent_pgdata` | ✅ `pg_dump -Fc` |
| 上传文件 | `backend/data/uploads/`（bind mount） | ✅ `tar.gz` |
| 代码 | git 仓库 | ❌ 由 git 管理 |
| `.env` / 密钥 | 本机文件 | ❌ **不进备份包**，单独存密码管理器 |
| 前端保存的 LLM 配置 | `backend/data/llm.json` | ❌ 含 key，不进备份包；恢复后重新填 |
| **生产数据** | 卷 `knowledge-agent-prod_pgdata` + `backend/data-prod/` | ✅ `drill.py --label prod`（M5-3） |
| 备份产物 | `backups/`（本机） | ❌ 已 gitignore |

## 2. 一次完整备份

```powershell
cd D:\personal-agent
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$dir = "backups\$ts"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

# 数据库：容器内落盘再复制，避免 PowerShell 弄坏二进制
docker compose exec -T db pg_dump -U knowledge -d knowledge -Fc -f /tmp/knowledge.dump
docker compose cp db:/tmp/knowledge.dump "$dir\knowledge.dump"
docker compose exec -T db rm -f /tmp/knowledge.dump

# 上传文件：保留 uploads/ 前缀
tar -czf "$dir\uploads.tar.gz" -C backend\data uploads

# 每个上传文件的 SHA256，恢复后逐个比对
Get-ChildItem backend\data\uploads -File |
  Get-FileHash -Algorithm SHA256 |
  Select-Object Hash, @{n='Name';e={ Split-Path $_.Path -Leaf }} |
  Export-Csv "$dir\uploads-sha256.csv" -NoTypeInformation -Encoding UTF8
```

## 3. 恢复到独立环境

```powershell
# 一次性恢复库，不碰 knowledge
docker compose exec -T db psql -U knowledge -d knowledge -c "drop database if exists knowledge_restore;"
docker compose exec -T db psql -U knowledge -d knowledge -c "create database knowledge_restore;"

docker compose cp "$dir\knowledge.dump" db:/tmp/knowledge.dump
docker compose exec -T db pg_restore -U knowledge -d knowledge_restore --no-owner /tmp/knowledge.dump
docker compose exec -T db rm -f /tmp/knowledge.dump

# 解包到独立目录
$restore = "$dir\restore-data"
New-Item -ItemType Directory -Force -Path $restore | Out-Null
tar -xzf "$dir\uploads.tar.gz" -C $restore
```

## 4. 校验

```powershell
# 行数：两个库各跑一次，逐项比较
$sql = "select (select count(*) from knowledge_entries) as entries, (select count(*) from knowledge_sources) as sources, (select count(*) from knowledge_entry_sources) as links;"
docker compose exec -T db psql -U knowledge -d knowledge -c $sql
docker compose exec -T db psql -U knowledge -d knowledge_restore -c $sql

# 文件：数量 + 全量 SHA256（无输出 = 完全一致）
$orig = Get-ChildItem backend\data\uploads -File |
  ForEach-Object { "$($_.Name) $((Get-FileHash $_.FullName -Algorithm SHA256).Hash)" } |
  Sort-Object
$copy = Get-ChildItem "$restore\uploads" -File |
  ForEach-Object { "$($_.Name) $((Get-FileHash $_.FullName -Algorithm SHA256).Hash)" } |
  Sort-Object
Compare-Object $orig $copy
```

## 5. 用恢复数据启动应用

```powershell
cd D:\personal-agent\backend
$env:DB_NAME = "knowledge_restore"
$env:DATA_DIR = (Resolve-Path "..\backups\<时间戳>\restore-data").Path
uv run uvicorn app.main:app --port 8001
```

另一个终端：

```powershell
(Invoke-RestMethod http://127.0.0.1:8001/api/entries).Count
curl.exe -sS "http://127.0.0.1:8001/api/search?q=Docker"

$body = @{ question = "Docker"; limit = 5 } | ConvertTo-Json
$res = Invoke-RestMethod -Uri "http://127.0.0.1:8001/api/ask" -Method Post -ContentType "application/json" -Body $body
$res.grounded
$res.citations.Count
```

> `/api/ask` 不要用 `curl.exe -d '{"question":"Docker"}'`：PowerShell 会吞掉引号，后端收到 `{question:Docker}`，
> 返回 `422 json_invalid`。这是命令写法问题，不是接口问题。

## 6. 本次演练记录（2026-11-06）

| 项 | 值 |
|---|---|
| 环境 | Windows + Docker Desktop；PostgreSQL 16-alpine |
| 备份目录 | `backups/20261106-153526/` |
| `knowledge.dump` | 22.9 KB |
| `uploads.tar.gz` | 358.4 KB |
| 备份耗时 | 1.8 s |
| 恢复耗时 | 2.8 s |
| entries / sources / links | 6 / 6 / 6（开发库与恢复库一致） |
| 上传文件 | 4 / 4，SHA256 全部一致 |
| 恢复库接口 | `/api/entries` 200、`/api/search` 200、`/api/ask` 200（`grounded=true`，1 条引用） |
| 开发库 | 演练前后 6 / 6 / 6，未变 |

## 7. 判定标准

1. 三张表行数逐项相等；
2. 上传文件数量相等，且 SHA256 全等；
3. 应用连恢复库能启动，`entries` / `search` / `ask` 正常；
4. 原开发库在演练前后不变。

## 8. RPO / RTO

| 指标 | 含义 | 当前 |
|---|---|---|
| RPO | 最多能接受丢多少数据 | 手工阶段：重大变更前备份；目标每日一次（M5-1b 后） |
| RTO | 从备份到服务可用 | 本次恢复 2.8 s；含人工操作目标 < 10 分钟 |

> 2.8 s 只是 `pg_restore` + 解包的时间，不含找文件、改配置、启动应用的耗时。

## 9. 已知限制

- 备份和数据在同一台机器（`D:\personal-agent\backups`），**不能防整机/磁盘损坏**。
  本项目暂无云存储，**异地副本暂缓**；这是已知且接受的限制，不要误以为有灾备。
- 备份未加密；dump 包含全部知识正文，注意存放权限。
- `.env` 和 `backend/data/llm.json` 不在包内；恢复后需要单独还原配置、重新填 key。
- 脚本已覆盖本地演练，但依赖本机 Docker Compose；CI 里还没有自动跑恢复演练。
- `knowledge_restore` 是一次性库，演练后应删除，避免占用。
- 生产恢复测试仍在**同一个 PostgreSQL 容器**里建临时库，只验证 dump 可恢复，
  不能防容器/卷所在磁盘损坏。

## 10. M5-1b 一键演练（2026-11-10）

脚本 `backend/scripts/drill.py`，在 `backend/` 下运行：

```powershell
uv run python scripts\drill.py
uv run python scripts\drill.py --keep-restore
```

流程：`pg_dump` → 打包 uploads → 恢复到 `knowledge_restore` → 比对行数与 SHA256。
全部一致 `exit 0`；不一致或命令失败 `exit 1`；成功默认删除恢复库，失败或 `--keep-restore` 时保留。

### 本次结果

| 运行 | 结果 | 备份 | 恢复 | 行数 | 文件 |
|---|---|---|---|---|---|
| 首次 | PASS | 11.1 s | 2.6 s | 6,6,6 vs 6,6,6 | 4 vs 4，SHA256 全等 |
| 二次（`--keep-restore`） | PASS | 1.4 s | 2.4 s | 6,6,6 vs 6,6,6 | 4 vs 4，SHA256 全等 |
| 停 db 后 | FAIL | — | — | — | 退出码 1，`result : FAIL` |

首次 11.1 s 是冷启动（容器/文件缓存未热），二次 1.4 s 更接近稳定值。

## 11. 生产环境（M5-3，2026-12-03）

```powershell
cd D:\personal-agent\backend
uv run python scripts\drill.py `
  --compose-file ..\docker-compose.prod.yml `
  --uploads-dir ..\backend\data-prod\uploads `
  --label prod
```

- 备份落 `backups/prod/<时间戳>/`，与开发 `backups/dev/` 分开；
- 只创建/删除生产容器里的 `knowledge_restore`，不动 `knowledge`；
- 本次结果：dump 8.3 KB、uploads 0.3 KB、备份 1.6 s、恢复 2.6 s；
  行数 1/1/1、文件 1/1 SHA256 全等；演练后生产 API 仍返回原条目。

## 12. 计划任务（2026-12-03）

- 任务名：`KnowledgeAgentProdBackup`
- 触发：每天 03:00（Windows Task Scheduler）
- 执行：`backend/scripts/backup-prod.ps1` → `uv run --frozen python scripts\drill.py ... --label prod`
- 保留：`backups/prod/` 下最近 **7** 份时间戳目录
- 日志：`backups/prod/last-run.log`
- 验证：手动 `Start-ScheduledTask` 后 `LastTaskResult=0`，日志 `result : PASS`
- 限制：任务默认只在**用户登录时**运行；机器关机/睡眠会跳过

## 13. 之后

1. 异地副本暂缓（无云存储），同盘备份不防整机/磁盘损坏；
2. 每季度完整演练一次并更新本文件。

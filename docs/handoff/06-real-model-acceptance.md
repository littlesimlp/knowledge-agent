# 真实模型验收记录（M6-0）

> 日期：2026-12-15（Asia/Shanghai）
> 环境：生产栈 `docker-compose.prod.yml`，仅 `127.0.0.1:8080` 暴露到宿主，**未上公网**
> 配置来源：`backend/data-prod/llm.json`（UI 保存，优先级高于 `.env`）
> 密钥：只经 UI 写入，本文档、日志、命令输出均不记录 key 或打码片段

---

## 1. 结论

**四项验收全部通过。** 真实模型链路（配置 → 请求 → JSON 解析 → 引用校验）可用；模型不可用时错误被明确降级为 503，手动 CRUD 与检索不受影响；确认「AI 只是辅助」这条业务规则在真实模型下依然成立。

| # | 验收项 | 结果 |
|---|---|---|
| A1 | 真实中文整理建议 | ✅ `provider=deepseek`，标题/摘要/关键词/分类贴合内容 |
| A2 | `grounded` 与引用编号 | ✅ `grounded=true` / `reason=ok`，引用指向正确条目；空检索走 `no_results` 不调模型 |
| A3 | 错误降级但手动功能可用 | ✅ 503 + 明确 detail；GET/SEARCH/POST/DELETE 全部正常 |
| A4 | 耗时与成本 | ✅ 手工记录（见 §5）；项目尚无自动可观测性 |

---

## 2. 前置状态

- 阶段 0 收尾完成：`main` = `78e09cd`（PR #34 / #35 / #36 依次合并），CI 三 job 全绿，`git diff --check` 干净。
- 本机：4 容器 healthy（生产 db/api/web + 开发 db）、`109 passed`、`ruff check .` 全绿、前端 lint/build 通过。
- 适配层加固已随 PR #35 合并：`LLM_MAX_OUTPUT_TOKENS=1024`、`_chat_json` 解析失败重试一次（补齐 D-021）。

---

## 3. 实际配置

| 项 | 值 | 说明 |
|---|---|---|
| provider | `deepseek` | `app/services/llm/__init__.py` 的工厂按名字选实现 |
| base_url | 留空 | 自动用 `https://api.deepseek.com/v1` |
| model | `deepseek-flash` | **2026-12 官方 API 名**；旧名 `deepseek-chat` 已失效 |
| api_key | 已配置 | 只写不读，`GET /api/settings/llm` 仅返回 `api_key_configured=true` |
| timeout | 30 s | `.env` |
| max_input_chars | 8000 | `.env` |
| max_output_tokens | 1024 | M6-0 新增，控制成本/延迟 |

> **踩坑**：首次配置时把 model 填成了 `deepseek`（照 provider 名填），且指导里给的 `deepseek-chat` 本身也已过时，服务端返回 400：
> `The supported API model names are deepseek-flash, deepseek-v4-pro, but you passed deepseek.`
> 按服务端实际返回改为 `deepseek-flash` 后，`POST /api/settings/llm/test` 返回 `{"ok":true,"provider":"deepseek"}`。
> 定价参考（官方定价页，空闲时段，每百万 tokens）：`deepseek-flash` 输入 1 元 / 输出 4 元，`deepseek-v4-pro` 输出 27 元；验收选 flash，支持 JSON Output 且最便宜。

---

## 4. 验收项与证据

测试数据刻意做成「只有这条笔记能回答」：项目代号 `KA-LIGHTHOUSE`、心跳端口 `7419`、`tide_window=37 秒`，均为虚构值，排除模型用自身知识编造。

先导入（一次事务写入来源 + 条目 + 关联）：

```text
POST /api/imports/text
{"text":"灯塔调度器的心跳端口是 7419，配置文件固定在 /etc/lighthouse/harbor.toml。tide_window 默认值 37 秒。…项目代号 KA-LIGHTHOUSE。","title":"灯塔调度器运维备忘"}
→ 201，entry.id = 76d91ff1-c605-45a2-be61-2ad485ebf6bf
```

### A1 真实中文整理建议（不落库）

```text
POST /api/entries/76d91ff1-.../suggestions
→ 200
{
  "title": "灯塔调度器心跳与配置要点",
  "summary": "灯塔调度器心跳端口 7419，配置位于 /etc/lighthouse/harbor.toml，tide_window 默认 37 秒，建议用 lighthousectl restart --soft 重启。",
  "keywords": ["灯塔调度器","心跳端口","tide_window","软重启","harbor.toml"],
  "category": "运维配置",
  "provider": "deepseek"
}
```

结论：全部字段为贴合内容的中文，不是 `FakeProvider` 的固定值。建议**不落库**，前端填进可编辑草稿，用户点保存才 `PATCH /api/entries/{id}`。

### A2 grounded 与引用编号

```text
POST /api/ask  {"question":"灯塔调度器的心跳端口","limit":5}
→ 200
{
  "answer": "灯塔调度器的心跳端口是 7419。",
  "citations": [{"entry_id":"76d91ff1-...","title":"灯塔调度器运维备忘","snippet":"…"}],
  "grounded": true, "reason": "ok", "provider": "deepseek"
}
```

对照组（库里不存在的内容）：

```text
POST /api/ask  {"question":"量子纠缠实验记录","limit":5}
→ {"answer":"知识库中没有找到相关内容。","citations":[],
   "grounded":false,"reason":"no_results","provider":"deepseek"}
```

结论：回答准确、引用精确指向唯一相关条目、编号经服务端整数区间校验（D-026）；检索为空时**不调用模型**（`ask.py:41`），既省钱又防编造。

> **必须知道的检索约束**：`answer_question` 把**整个 question** 当 ILIKE 子串检索（`ask.py:40` → `search.py:51` 的 `%{query}%`）。所以问句必须是笔记里**原样存在的连续短语**；README 里那种自然语言整句提问在真实库里会命中不了、返回 `no_results`。本次用「灯塔调度器的心跳端口」这个连续短语才命中。

### A3 错误降级但手动功能可用

为避免反复粘贴密钥，用**无效 model** 制造等价的上游失败（链路与错误 key 一致：上游 400 → `LLMError` → `llm_unavailable` → 503）：

```text
PUT /api/settings/llm {"provider":"deepseek","base_url":"","model":"deepseek-flash-invalid"}   # 不传 api_key = 保持原值
POST /api/settings/llm/test
→ 503
{"detail":"AI 暂时不可用：模型服务返回 400：{\"error\":{\"message\":\"The supported API model names are deepseek-flash, deepseek-v4-pro, but you passed deepseek-flash-invalid. …\"}"}
```

同一时刻的手动功能：

| 请求 | 结果 |
|---|---|
| `GET /api/entries` | 200 |
| `GET /api/search?q=KA-LIGHTHOUSE` | 200 |
| `POST /api/entries`（manual-check） | 201 |
| `DELETE /api/entries/{新 id}` | 204（测试数据当场清理） |

恢复：`PUT` 把 model 改回 `deepseek-flash` → `POST /api/settings/llm/test` 返回 `{"ok":true,"provider":"deepseek"}`；最终配置与验收前一致。

结论：错误 detail **明确且不含 key**，AI 挂掉不阻塞手动增删改查与检索，符合 `01-srs.md` 的「AI 只是辅助」规则。

### A4 耗时与成本

用 `curl -w "%{time_total}"` 实测（含网络往返，非纯模型耗时）：

| 调用 | time_total |
|---|---|
| `POST /api/entries/{id}/suggestions` | 1.073 s |
| `POST /api/ask` | 1.001 s |

成本：按 `deepseek-flash` 空闲时段输入 1 元 / 输出 4 元每百万 tokens，配合 `max_input_chars=8000`、`max_output_tokens=1024`，单次量级为**几厘钱**；精确 token 用量在 DeepSeek 控制台查询。

> **如实记录的缺口**：项目目前不暴露上游 `usage`，也没有结构化的耗时/失败统计，`NFR-06`（能看到 AI 请求耗时/失败）尚未落地，本次耗时为手工测量。建议后续补请求日志（provider / 耗时 / 结果码 / 失败原因），这是很好的加分项。

---

## 5. 复查命令

```powershell
curl.exe -sS http://127.0.0.1:8080/api/settings/llm
curl.exe -sS -X POST http://127.0.0.1:8080/api/settings/llm/test
curl.exe -sS -X POST "http://127.0.0.1:8080/api/entries/<id>/suggestions"
```

中文 body 请写成 UTF-8 无 BOM 文件再用 `--data-binary @file`，避免 PowerShell 5.1 按 GBK 传递命令行参数导致乱码。

---

## 6. 本次发现 / 后续待办

| # | 问题 | 建议 | 归属 |
|---|---|---|---|
| 1 | 整句自然语言提问因 ILIKE 子串匹配而 `no_results` | 对 question 做关键词提取/分词后再检索，或引入向量检索；补一条测试用例 | 待评估 |
| 2 | 仓库内 `deepseek-chat` 示例过时 | 文档类已随本次提交同步为 `deepseek-flash`；`.env.example` 注释、前端设置面板 placeholder、测试代码里的字符串待同步 | 见下 |
| 3 | `docker-compose.prod.yml` 的 api environment 缺 `LLM_MAX_OUTPUT_TOKENS` | `config.py` 默认 1024 故功能正常；补一行 `LLM_MAX_OUTPUT_TOKENS: ${LLM_MAX_OUTPUT_TOKENS:-1024}` 让生产可配 | ✅ 已修复（分支 `fix/prod-compose-web`） |
| 4 | 生产 `web` 容器仍是美化前的旧前端镜像 | 重建 web 镜像并替换容器（**不要** `down -v`） | ✅ 已修复（见下方补充） |
| 5 | `NFR-06` 可观测性未落地 | 记录 provider / 耗时 / 成功失败 / 失败原因 | 加分项 |

> 本提交只改文档与验收记录；`.env.example`、`frontend/src/App.tsx`、`backend/tests/` 中的过时字符串属于项目文件，改动由用户确认后再做，避免混入无关 PR。

### 2026-12-15 补充：#3 / #4 已修复

补配置行后先跑 `docker compose ... up -d --build web --dry-run`，发现一个**容易踩的坑**：该命令并不只动 web——compose 会把 `depends_on` 的 api 一起 reconcile，因 `api.environment` 变更而计划 `Image knowledge-agent-prod-api Building` + `api Recreate`，等于重新构建 713 MB 的 api 镜像。故改用三步精确控制，全程不重新 build api 镜像、不动 db、不删卷：

```bash
docker compose -f docker-compose.prod.yml build web
docker compose -f docker-compose.prod.yml up -d --no-deps --no-build --wait web
docker compose -f docker-compose.prod.yml up -d --no-deps --no-build --wait api
```

第 3 步用现有 api 镜像重建容器，让新 env 真正注入；api 无状态，数据在 `pgdata` 卷与 `./backend/data-prod` 挂载里，重启无数据风险。

**修复后验证**：三容器 healthy（db 保持 `Up 44 minutes`，未被触碰）；`docker inspect` 确认 api env 含 `LLM_MAX_OUTPUT_TOKENS=1024`；web 首页返回新版 `index-BIx3e4eS.css` / `index-DLJXakzF.js` 与中文标题；灯塔条目数据保留；`POST /api/settings/llm/test` 仍返回 `{"ok":true,"provider":"deepseek"}`。

> 注意：容器内 `LLM_PROVIDER=fake` 来自 `.env`，但 UI 保存的 `backend/data-prod/llm.json` 优先级更高（见 `settings.py`），重启后真实模型配置不丢。

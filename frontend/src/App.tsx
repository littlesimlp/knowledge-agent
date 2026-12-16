import { useEffect, useRef, useState } from "react";

import "./App.css";
import { api, UNAUTHORIZED_EVENT } from "./api";
import Login from "./Login";
import {
  IconAlert,
  IconBook,
  IconCheck,
  IconChevron,
  IconClock,
  IconEmpty,
  IconFile,
  IconLayers,
  IconLogout,
  IconLink,
  IconLogo,
  IconMoon,
  IconSearch,
  IconSend,
  IconSettings,
  IconSparkles,
  IconSun,
  IconTrash,
  IconUpload,
  IconX,
} from "./icons";
import type {
  AskResponse,
  AuthStatus,
  KnowledgeEntry,
  KnowledgeSource,
  KnowledgeSourceDetail,
  LLMSettings,
  LLMSettingsUpdate,
  Suggestion,
} from "./types";

const ACCEPT = ".txt,.md,.markdown,.pdf";

/** 确认表单的草稿：关键词在输入框里用逗号分隔，比数组好编辑 */
interface Draft {
  title: string;
  summary: string;
  category: string;
  keywords: string;
}

/** 设置弹窗的草稿；api_key 留空表示不修改 */
interface SettingsForm {
  provider: string;
  base_url: string;
  model: string;
  api_key: string;
}

type Theme = "light" | "dark";

function toDraft(entry: KnowledgeEntry): Draft {
  return {
    title: entry.title,
    summary: entry.summary ?? "",
    category: entry.category ?? "",
    keywords: (entry.keywords ?? []).join(", "),
  };
}

function fromSuggestion(suggestion: Suggestion, entry: KnowledgeEntry): Draft {
  return {
    title: suggestion.title ?? entry.title,
    summary: suggestion.summary ?? entry.summary ?? "",
    category: suggestion.category ?? entry.category ?? "",
    keywords: suggestion.keywords.join(", "),
  };
}

/** 逗号（中英文）或空白分隔 → 去空 → 去重 */
function parseKeywords(raw: string): string[] {
  const parts = raw
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
  return Array.from(new Set(parts));
}

/** 列表卡片的一句话预览；优先用摘要，其次正文开头 */
function preview(entry: KnowledgeEntry): string {
  const text = (entry.summary || entry.content || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "暂无内容";
  return text.length > 76 ? `${text.slice(0, 76)}…` : text;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function App() {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [selected, setSelected] = useState<KnowledgeEntry | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sources, setSources] = useState<KnowledgeSource[]>([]);
  const [viewingSource, setViewingSource] =
    useState<KnowledgeSourceDetail | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [question, setQuestion] = useState("");
  const [askingQuestion, setAskingQuestion] = useState(false);
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<LLMSettings | null>(null);
  const [settingsForm, setSettingsForm] = useState<SettingsForm>({
    provider: "fake",
    base_url: "",
    model: "",
    api_key: "",
  });
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsTesting, setSettingsTesting] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("ka-theme");
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [logoutBusy, setLogoutBusy] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);

  async function refresh(preferredId?: string) {
    const list = await api.listEntries();
    setEntries(list);
    const target =
      (preferredId && list.find((item) => item.id === preferredId)) || list[0];
    setSelected(target ?? null);
    setSuggestion(null);
    setDraft(target ? toDraft(target) : null);
  }

  useEffect(() => {
    api
      .authStatus()
      .then(setAuth)
      // 老后端没有该路由时按「认证未启用」放行，不把页面卡死
      .catch(() => setAuth({ authenticated: false, auth_enabled: false }));
  }, []);

  useEffect(() => {
    if (auth === null || (auth.auth_enabled && !auth.authenticated)) return;
    refresh()
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
    // 只在登录态变化时拉一次；登录成功后会自然重拉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth]);

  // 切换条目时重新拉来源。依赖用 id 而不是对象：保存后 setSelected 会换对象，
  // 但来源没变，不该重复请求。
  useEffect(() => {
    const entryId = selected?.id;
    if (!entryId) {
      setSources([]);
      return;
    }

    let cancelled = false;
    // 先清空，避免加载期间短暂显示上一条条目的来源
    setSources([]);
    api
      .listEntrySources(entryId)
      .then((list) => {
        if (!cancelled) setSources(list);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });

    return () => {
      cancelled = true;
    };
  }, [selected?.id]);

  // 换条目就撤销"待确认删除"，避免把确认状态带到别的条目上
  useEffect(() => {
    setConfirmDelete(false);
  }, [selected?.id]);

  // Esc 关闭原文 / 设置弹窗
  useEffect(() => {
    if (!viewingSource && !settingsOpen) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setViewingSource(null);
        setSettingsOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewingSource, settingsOpen]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("ka-theme", theme);
  }, [theme]);

  useEffect(() => {
    function onUnauthorized() {
      setAuth({ authenticated: false, auth_enabled: true });
      setError(null);
      setNotice(null);
      setSettingsOpen(false);
      setViewingSource(null);
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  async function handleLogout() {
    setLogoutBusy(true);
    try {
      await api.logout();
    } catch {
      // 请求失败也回到登录页，避免停留在可能已失效的会话
    }
    // 清空内存中的知识内容，登出后界面不残留数据
    setEntries([]);
    setSelected(null);
    setAnswer(null);
    setDraft(null);
    setSources([]);
    setAuth({ authenticated: false, auth_enabled: true });
    setLogoutBusy(false);
  }

  async function openEntry(id: string) {
    setError(null);
    setNotice(null);
    setSuggestion(null);
    try {
      const entry = await api.getEntry(id);
      setSelected(entry);
      setDraft(toDraft(entry));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // 立刻清空，保证再选同一个文件也能触发 onChange
    event.target.value = "";
    if (!file) return;

    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const result = await api.uploadFile(file);
      await refresh(result.entry.id);
      setNotice(
        `已导入「${result.source.source_name}」：解析出 ${result.entry.content.length} 个字符`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function askSuggestion() {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setSuggestion(null);
    setAsking(true);
    try {
      const result = await api.suggestForEntry(selected.id);
      setSuggestion(result);
      setDraft(fromSuggestion(result, selected));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAsking(false);
    }
  }

  async function saveDraft() {
    if (!selected || !draft) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const updated = await api.updateEntry(selected.id, {
        title: draft.title.trim() || selected.title,
        summary: draft.summary.trim() || null,
        category: draft.category.trim() || null,
        keywords: parseKeywords(draft.keywords),
      });
      setSelected(updated);
      setDraft(toDraft(updated));
      setSuggestion(null);
      setEntries((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setNotice("已保存");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function resetDraft() {
    setSuggestion(null);
    setDraft(selected ? toDraft(selected) : null);
    setNotice(null);
    setError(null);
  }

  async function openSource(sourceId: string) {
    setError(null);
    try {
      setViewingSource(await api.getSource(sourceId));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleDelete() {
    if (!selected) return;

    // 第一次点击只进入确认态，第二次点击才真正删除（D-020 的二次确认）
    if (!confirmDelete) {
      setConfirmDelete(true);
      setNotice(null);
      return;
    }

    const title = selected.title;
    setError(null);
    setNotice(null);
    setDeleting(true);
    try {
      await api.deleteEntry(selected.id);
      setConfirmDelete(false);
      setViewingSource(null);
      setAnswer(null);
      await refresh();
      setNotice(`已删除「${title}」，无其它引用的来源与原文一并清理`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleAsk() {
    const trimmed = question.trim();
    if (!trimmed) return;

    setError(null);
    setNotice(null);
    setAskingQuestion(true);
    try {
      setAnswer(await api.ask(trimmed));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAskingQuestion(false);
    }
  }

  async function openSettings() {
    setViewingSource(null);
    setSettingsOpen(true);
    setSettingsLoading(true);
    setSettingsMessage(null);
    try {
      const data = await api.getLlmSettings();
      setSettings(data);
      setSettingsForm({
        provider: data.provider,
        base_url: data.base_url,
        model: data.model,
        api_key: "",
      });
    } catch (e) {
      setSettingsMessage(`读取失败：${(e as Error).message}`);
    } finally {
      setSettingsLoading(false);
    }
  }

  async function persistSettings(clearKey = false) {
    const payload: LLMSettingsUpdate = {
      provider: settingsForm.provider,
      base_url: settingsForm.base_url,
      model: settingsForm.model,
    };
    if (clearKey) {
      payload.clear_api_key = true;
    } else if (settingsForm.api_key.trim()) {
      payload.api_key = settingsForm.api_key.trim();
    }

    const data = await api.saveLlmSettings(payload);
    setSettings(data);
    setSettingsForm({
      provider: data.provider,
      base_url: data.base_url,
      model: data.model,
      api_key: "",
    });
    return data;
  }

  async function saveSettings() {
    setSettingsSaving(true);
    setSettingsMessage(null);
    try {
      await persistSettings();
      setSettingsMessage("已保存，立即生效");
    } catch (e) {
      setSettingsMessage(`保存失败：${(e as Error).message}`);
    } finally {
      setSettingsSaving(false);
    }
  }

  async function testSettings() {
    setSettingsTesting(true);
    setSettingsMessage(null);
    try {
      // 先保存，再测试，避免"改了没保存却以为在测新配置"
      await persistSettings();
      const result = await api.testLlmSettings();
      setSettingsMessage(`连接成功（${result.provider}）`);
    } catch (e) {
      setSettingsMessage(`连接失败：${(e as Error).message}`);
    } finally {
      setSettingsTesting(false);
    }
  }

  async function clearApiKey() {
    setSettingsSaving(true);
    setSettingsMessage(null);
    try {
      await persistSettings(true);
      setSettingsMessage("已清除密钥");
    } catch (e) {
      setSettingsMessage(`清除失败：${(e as Error).message}`);
    } finally {
      setSettingsSaving(false);
    }
  }

  async function resetSettings() {
    setSettingsSaving(true);
    setSettingsMessage(null);
    try {
      await api.resetLlmSettings();
      await openSettings();
      setSettingsMessage("已恢复 .env 配置");
    } catch (e) {
      setSettingsMessage(`恢复失败：${(e as Error).message}`);
    } finally {
      setSettingsSaving(false);
    }
  }

  const canSubmitSettings =
    settingsForm.provider === "fake" || settingsForm.model.trim().length > 0;

  const dirty =
    selected !== null &&
    draft !== null &&
    (draft.title !== selected.title ||
      draft.summary !== (selected.summary ?? "") ||
      draft.category !== (selected.category ?? "") ||
      draft.keywords !== (selected.keywords ?? []).join(", "));

  const filteredEntries = entries.filter((entry) => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;

    return [
      entry.title,
      entry.summary ?? "",
      entry.category ?? "",
      (entry.keywords ?? []).join(" "),
      entry.content,
    ].some((field) => field.toLowerCase().includes(q));
  });

  if (auth === null) {
    return <div className="login-loading">正在检查登录状态……</div>;
  }

  if (auth.auth_enabled && !auth.authenticated) {
    return <Login onSuccess={setAuth} />;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <IconLogo size={21} />
          </span>
          <div className="brand-text">
            <strong>Knowledge Agent</strong>
            <span>个人技术百科</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={openSettings}
            title="AI 设置"
            aria-label="AI 设置"
          >
            <IconSettings size={17} />
          </button>
        </div>

        <div className="sidebar-body">
          <label className={"upload" + (uploading ? " busy" : "")}>
            <IconUpload size={17} />
            <span>{uploading ? "正在解析……" : "导入文件"}</span>
            <span className="upload-ext">TXT · MD · PDF</span>
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPT}
              onChange={handleUpload}
              disabled={uploading}
            />
          </label>
          <p className="hint upload-hint">单文件上限 5 MB，原文与来源都会保留</p>

          <div className="sidebar-divider" />

          <div className="filter-row">
            <div className="filter">
              <IconSearch size={15} />
              <input
                value={filterQuery}
                placeholder="筛选条目"
                onChange={(event) => setFilterQuery(event.target.value)}
                aria-label="筛选条目"
              />
              {filterQuery && (
                <button
                  type="button"
                  className="filter-clear"
                  onClick={() => setFilterQuery("")}
                  aria-label="清除筛选"
                >
                  <IconX size={13} />
                </button>
              )}
            </div>
            <span className="count-pill">{filteredEntries.length}</span>
          </div>

          {loading && <p className="muted loading-line">正在加载知识库……</p>}

          <nav className="entry-list" aria-label="知识条目列表">
            {!loading && filteredEntries.length === 0 && (
              <p className="muted list-empty">
                {entries.length === 0
                  ? "还没有条目，先导入一份资料吧"
                  : "没有匹配的条目"}
              </p>
            )}
            {filteredEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={"entry-card" + (selected?.id === entry.id ? " active" : "")}
                onClick={() => openEntry(entry.id)}
              >
                <span className="entry-card-title">{entry.title}</span>
                <span className="entry-card-preview">{preview(entry)}</span>
                <span className="entry-card-foot">
                  {entry.category ? (
                    <span className="badge">{entry.category}</span>
                  ) : (
                    <span className="badge muted-badge">未分类</span>
                  )}
                  <span className="entry-date">{formatDate(entry.created_at)}</span>
                </span>
              </button>
            ))}
          </nav>
        </div>

        <footer className="sidebar-foot">
          <span className="status">
            <span className="status-dot" />
            本地运行 · AI 辅助
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            title={theme === "light" ? "切换到深色" : "切换到浅色"}
            aria-label="切换主题"
          >
            {theme === "light" ? <IconMoon size={16} /> : <IconSun size={16} />}
          </button>
        </footer>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumbs">
            <span>知识库</span>
            <IconChevron size={13} />
            <strong>{selected ? selected.title : "全部条目"}</strong>
          </div>
          <div className="topbar-right">
            <span className="chip">
              <IconLayers size={14} /> {entries.length} 条知识
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={openSettings}
            >
              <IconSettings size={15} /> 设置
            </button>
            {auth.auth_enabled && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void handleLogout()}
                disabled={logoutBusy}
              >
                <IconLogout size={15} /> 退出
              </button>
            )}
          </div>
        </header>

        <div className="main-scroll">
          {error && (
            <div className="alert alert-error" role="alert">
              <IconAlert size={17} />
              <span>{error}</span>
              <button
                type="button"
                className="icon-btn alert-close"
                onClick={() => setError(null)}
                aria-label="关闭提示"
              >
                <IconX size={14} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert alert-success" role="status">
              <IconCheck size={17} />
              <span>{notice}</span>
              <button
                type="button"
                className="icon-btn alert-close"
                onClick={() => setNotice(null)}
                aria-label="关闭提示"
              >
                <IconX size={14} />
              </button>
            </div>
          )}

          <section className="ask-panel">
            <div className="ask-head">
              <span className="ask-head-icon">
                <IconSparkles size={19} />
              </span>
              <div>
                <h2>问知识库</h2>
                <p>回答只依据已保存的条目，并给出可核实的引用</p>
              </div>
            </div>
            <form
              className="ask-form"
              onSubmit={(event) => {
                event.preventDefault();
                void handleAsk();
              }}
            >
              <IconSearch size={18} className="ask-form-icon" />
              <input
                value={question}
                maxLength={500}
                placeholder="例如：Docker 数据卷和绑定挂载的区别？"
                onChange={(event) => setQuestion(event.target.value)}
                disabled={askingQuestion}
                aria-label="向知识库提问"
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={askingQuestion || !question.trim()}
              >
                <IconSend size={15} />
                {askingQuestion ? "检索中……" : "提问"}
              </button>
            </form>

            {answer && (
              <div className={"answer" + (answer.grounded ? "" : " ungrounded")}>
                <div className="answer-label">
                  <span className={"answer-dot" + (answer.grounded ? "" : " dim")} />
                  {answer.grounded ? "已核实引用" : "无可靠依据"}
                </div>
                <p className="answer-text">{answer.answer}</p>

                {answer.citations.length > 0 && (
                  <div className="citations">
                    <span className="muted">依据</span>
                    {answer.citations.map((citation) => (
                      <button
                        key={citation.entry_id}
                        type="button"
                        className="citation"
                        title={citation.snippet}
                        onClick={() => void openEntry(citation.entry_id)}
                      >
                        <IconFile size={13} />
                        {citation.title}
                      </button>
                    ))}
                  </div>
                )}

                <p className="hint">
                  {answer.grounded
                    ? `回答来自 ${answer.provider}${answer.provider === "fake" ? "（未配置真实模型）" : ""}`
                    : answer.reason === "no_results"
                      ? "知识库里还没有相关内容，可以导入资料后再问。"
                      : "为避免展示没有依据的回答，这次不显示模型输出。"}
                </p>
              </div>
            )}
          </section>

          {!selected && !error && (
            <div className="empty-state">
              <span className="empty-art">
                <IconEmpty size={88} />
              </span>
              <h2>从一份资料开始</h2>
              <p>导入 PDF、Markdown 或文本，AI 会给出整理建议，由你确认后再写入知识库。</p>
              <span className="empty-steps">
                <span>导入</span>
                <IconChevron size={12} />
                <span>AI 建议</span>
                <IconChevron size={12} />
                <span>确认保存</span>
                <IconChevron size={12} />
                <span>检索问答</span>
              </span>
            </div>
          )}

          {selected && draft && (
            <article className="entry-detail">
              <header className="detail-header">
                <span className="eyebrow">
                  <IconBook size={14} /> 知识条目
                </span>
                <h1>{selected.title}</h1>
                <div className="meta-row">
                  {selected.category ? (
                    <span className="badge badge-accent">{selected.category}</span>
                  ) : (
                    <span className="badge">未分类</span>
                  )}
                  <span className="meta-item">
                    <IconClock size={13} /> {formatDateTime(selected.created_at)}
                  </span>
                  <span className="meta-item">
                    <IconFile size={13} /> {selected.content.length} 字
                  </span>
                  <span className="meta-item">
                    <IconLayers size={13} /> {sources.length} 个来源
                  </span>
                </div>
                {selected.summary && (
                  <p className="detail-summary">{selected.summary}</p>
                )}
              </header>

              <div className="action-bar">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={askSuggestion}
                  disabled={asking}
                >
                  <IconSparkles size={16} />
                  {asking ? "AI 正在阅读……" : "让 AI 给出整理建议"}
                </button>
                {suggestion && (
                  <span className="chip">
                    建议来自 {suggestion.provider}
                    {suggestion.provider === "fake" && "（未配置真实模型）"}
                  </span>
                )}
                <span className="spacer" />
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={handleDelete}
                  disabled={deleting || saving}
                >
                  <IconTrash size={15} />
                  {deleting ? "删除中……" : confirmDelete ? "确认删除？" : "删除"}
                </button>
                {confirmDelete && (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                    >
                      取消
                    </button>
                    <span className="hint danger-hint">
                      条目、来源与原文一并清除，不可恢复
                    </span>
                  </>
                )}
              </div>

              <section className="card draft-card">
                <div className="card-head">
                  <h3>确认信息</h3>
                  <span className="chip">AI 建议只填草稿</span>
                </div>
                <p className="hint card-hint">
                  这些字段会被保存。AI 建议只是填充，改完点保存才生效。
                </p>

                <div className="fields">
                  <label className="field field-wide">
                    <span>标题</span>
                    <input
                      value={draft.title}
                      maxLength={200}
                      onChange={(e) =>
                        setDraft({ ...draft, title: e.target.value })
                      }
                    />
                  </label>

                  <label className="field field-wide">
                    <span>摘要</span>
                    <textarea
                      rows={2}
                      value={draft.summary}
                      onChange={(e) =>
                        setDraft({ ...draft, summary: e.target.value })
                      }
                    />
                  </label>

                  <label className="field">
                    <span>分类</span>
                    <input
                      value={draft.category}
                      maxLength={100}
                      onChange={(e) =>
                        setDraft({ ...draft, category: e.target.value })
                      }
                    />
                  </label>

                  <label className="field">
                    <span>关键词</span>
                    <input
                      value={draft.keywords}
                      placeholder="用逗号分隔，最多 8 个"
                      onChange={(e) =>
                        setDraft({ ...draft, keywords: e.target.value })
                      }
                    />
                    <span className="hint">
                      将保存为 {parseKeywords(draft.keywords).length} 个
                    </span>
                  </label>
                </div>

                <div className="card-foot actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={saveDraft}
                    disabled={saving || !dirty}
                  >
                    {saving ? "保存中……" : "保存"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetDraft}
                    disabled={saving || !dirty}
                  >
                    放弃修改
                  </button>
                  {dirty && <span className="hint unsaved">有未保存的修改</span>}
                </div>
              </section>

              <section className="card">
                <div className="card-head">
                  <h3>正文</h3>
                  <span className="chip">{selected.content.length} 字</span>
                </div>
                <pre className="content">{selected.content}</pre>
              </section>

              <section className="card sources-card">
                <div className="card-head">
                  <h3>来源</h3>
                  <span className="chip">{sources.length}</span>
                </div>
                {sources.length === 0 ? (
                  <p className="muted sources-empty">这条条目没有关联来源</p>
                ) : (
                  <ul className="source-list">
                    {sources.map((source) => (
                      <li key={source.id}>
                        <span className="source-icon">
                          <IconFile size={17} />
                        </span>
                        <div className="source-info">
                          <span className="source-name">{source.source_name}</span>
                          <span className="hint">
                            {source.source_type} · {formatDateTime(source.created_at)}
                          </span>
                        </div>
                        <span className="badge">{source.source_type}</span>
                        {source.source_url && (
                          <a
                            className="source-link"
                            href={source.source_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <IconLink size={13} /> 原始链接
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openSource(source.id)}
                        >
                          查看原文
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </article>
          )}
        </div>
      </main>

      {viewingSource && (
        <div className="modal-backdrop" onClick={() => setViewingSource(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={`来源原文：${viewingSource.source_name}`}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div className="modal-heading">
                <span className="modal-icon">
                  <IconFile size={19} />
                </span>
                <div>
                  <h2>{viewingSource.source_name}</h2>
                  <p className="hint">
                    {viewingSource.source_type} ·{" "}
                    {formatDateTime(viewingSource.created_at)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setViewingSource(null)}
                aria-label="关闭"
              >
                <IconX size={17} />
              </button>
            </header>
            <pre className="content modal-content">
              {viewingSource.extracted_text ?? "这条来源没有保存原文。"}
            </pre>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
          <div
            className="modal settings-modal"
            role="dialog"
            aria-modal="true"
            aria-label="AI 设置"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div className="modal-heading">
                <span className="modal-icon accent">
                  <IconSettings size={19} />
                </span>
                <div>
                  <h2>AI 设置</h2>
                  <p className="hint">
                    保存在 backend/data/llm.json，不进数据库，也不进备份
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(false)}
                aria-label="关闭"
              >
                <IconX size={17} />
              </button>
            </header>

            {settingsLoading ? (
              <p className="muted settings-loading">加载中……</p>
            ) : (
              <>
                <div className="settings-fields">
                  <label className="field">
                    <span>Provider</span>
                    <select
                      value={settingsForm.provider}
                      onChange={(event) =>
                        setSettingsForm({
                          ...settingsForm,
                          provider: event.target.value,
                        })
                      }
                    >
                      <option value="fake">fake（不联网）</option>
                      <option value="deepseek">deepseek</option>
                      <option value="siliconflow">siliconflow</option>
                    </select>
                  </label>

                  <label className="field">
                    <span>Model</span>
                    <input
                      value={settingsForm.model}
                      maxLength={200}
                      placeholder="deepseek-chat / Qwen/Qwen2.5-7B-Instruct"
                      onChange={(event) =>
                        setSettingsForm({
                          ...settingsForm,
                          model: event.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="field">
                    <span>Base URL（留空用默认地址）</span>
                    <input
                      value={settingsForm.base_url}
                      maxLength={2048}
                      placeholder="https://api.deepseek.com/v1"
                      onChange={(event) =>
                        setSettingsForm({
                          ...settingsForm,
                          base_url: event.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="field">
                    <span>API Key</span>
                    <input
                      type="password"
                      value={settingsForm.api_key}
                      maxLength={2048}
                      autoComplete="off"
                      placeholder={
                        settings?.api_key_configured
                          ? `已配置 ${settings.api_key_hint ?? ""}，留空不修改`
                          : "sk-..."
                      }
                      onChange={(event) =>
                        setSettingsForm({
                          ...settingsForm,
                          api_key: event.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                {!canSubmitSettings && (
                  <p className="hint settings-tip">真实模型必须填写 Model</p>
                )}

                {settingsMessage && (
                  <p className="settings-message">{settingsMessage}</p>
                )}

                <div className="modal-foot actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={saveSettings}
                    disabled={!canSubmitSettings || settingsSaving}
                  >
                    {settingsSaving ? "保存中……" : "保存"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={testSettings}
                    disabled={!canSubmitSettings || settingsTesting || settingsSaving}
                  >
                    {settingsTesting ? "测试中……" : "测试连接"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={clearApiKey}
                    disabled={!settings?.api_key_configured || settingsSaving}
                  >
                    清除密钥
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetSettings}
                    disabled={settingsSaving}
                  >
                    恢复 .env
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

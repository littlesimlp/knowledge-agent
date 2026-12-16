import type {
  AskResponse,
  AuthStatus,
  EntryPatch,
  ImportResult,
  KnowledgeEntry,
  KnowledgeSource,
  KnowledgeSourceDetail,
  LLMSettings,
  LLMSettingsUpdate,
  LLMTestResult,
  Suggestion,
} from "./types";

/**
 * 所有请求都用相对路径。
 * 开发时由 Vite proxy 转发到后端；生产时前后端同源，代码不用改。
 */
const BASE = "";
/** 会话失效事件：由 App 监听并统一切到登录页。 */
export const UNAUTHORIZED_EVENT = "ka:unauthorized";

/** 统一的失败处理：后端把用户可读说明放在 detail 里，优先展示它。 */
async function ensureOk(response: Response, path: string): Promise<void> {
  if (response.ok) return;

  // 登录接口自身的 401 是「密码错误」，不是会话失效，不能触发跳转
  if (response.status === 401 && !path.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  let detail = `请求失败（HTTP ${response.status}）`;
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") {
      detail = body.detail;
    }
  } catch {
    // 响应不是 JSON，保留默认说明
  }
  throw new Error(detail);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  await ensureOk(response, path);

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const api = {
  authStatus: () => request<AuthStatus>("/api/auth/status"),

  login: (password: string) =>
    request<AuthStatus>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),

  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  listEntries: () => request<KnowledgeEntry[]>("/api/entries"),

  getEntry: (id: string) => request<KnowledgeEntry>(`/api/entries/${id}`),

  suggestForEntry: (id: string) =>
    request<Suggestion>(`/api/entries/${id}/suggestions`, { method: "POST" }),

  updateEntry: (id: string, patch: EntryPatch) =>
    request<KnowledgeEntry>(`/api/entries/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteEntry: (id: string) =>
    request<void>(`/api/entries/${id}`, { method: "DELETE" }),

  /** 条目关联的来源元数据（不含全文，避免列表响应过大） */
  listEntrySources: (entryId: string) =>
    request<KnowledgeSource[]>(`/api/entries/${entryId}/sources`),

  /** 来源详情：只有点"查看原文"时才拉全文 */
  getSource: (sourceId: string) =>
    request<KnowledgeSourceDetail>(`/api/sources/${sourceId}`),

    /** 提问：后端检索 + 模型回答 + 引用校验 */
  ask: (question: string, limit = 5) =>
    request<AskResponse>("/api/ask", {
      method: "POST",
      body: JSON.stringify({ question, limit }),
    }),

    getLlmSettings: () => request<LLMSettings>("/api/settings/llm"),

  saveLlmSettings: (payload: LLMSettingsUpdate) =>
    request<LLMSettings>("/api/settings/llm", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  resetLlmSettings: () =>
    request<void>("/api/settings/llm", { method: "DELETE" }),

  testLlmSettings: () =>
    request<LLMTestResult>("/api/settings/llm/test", { method: "POST" }),

  /**
   * 上传文件。
   *
   * 注意：**不要**手动设置 Content-Type。multipart 的
   * `boundary` 由浏览器生成，手动设会导致后端解析失败。
   */
  uploadFile: async (file: File, title?: string): Promise<ImportResult> => {
    const form = new FormData();
    form.append("file", file);
    if (title) {
      form.append("title", title);
    }

    const response = await fetch(`${BASE}/api/imports/file`, {
      credentials: "same-origin",
      method: "POST",
      body: form,
    });
    await ensureOk(response, "/api/imports/file");
    return (await response.json()) as ImportResult;
  },
};
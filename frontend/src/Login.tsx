import { useState, type FormEvent } from "react";

import { api } from "./api";
import { IconAlert, IconLogo } from "./icons";
import type { AuthStatus } from "./types";

interface Props {
  onSuccess: (status: AuthStatus) => void;
}

export default function Login({ onSuccess }: Props) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await api.login(password);
      setPassword("");
      onSuccess(status);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <span className="login-mark">
          <IconLogo size={26} />
        </span>
        <h1>Knowledge Agent</h1>
        <p className="login-sub">个人技术百科 · 请输入访问密码</p>

        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <label className="login-field">
            <span>访问密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="密码"
              autoComplete="current-password"
              autoFocus
              disabled={busy}
            />
          </label>

          {error && (
            <div className="alert alert-error" role="alert">
              <IconAlert size={16} />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary login-submit"
            disabled={busy || !password}
          >
            {busy ? "正在登录……" : "登录"}
          </button>
        </form>

        <p className="login-foot">会话保存在本机 Cookie，密码不会写入日志</p>
      </div>
    </div>
  );
}

import { useState } from "react";
import { signIn, signUp } from "../lib/api";

interface Props {
  onAuthed: () => void;
  onToast: (msg: string) => void;
}

export function AuthPage({ onAuthed, onToast }: Props) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!email.trim() || !pwd) {
      setErr("邮箱和密码都要填");
      return;
    }
    setErr("");
    setBusy(true);
    try {
      if (mode === "in") {
        await signIn(email.trim(), pwd);
        onAuthed();
      } else {
        const hint = await signUp(email.trim(), pwd);
        if (hint) {
          setErr(hint);
          setMode("in");
        } else {
          onToast("注册成功");
          onAuthed();
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <h1 className="auth-brand" aria-label="Archive">
        <img className="brand-lockup" src="/brand/lockup.svg" alt="" width={196} aria-hidden="true" />
        <img
          className="brand-lockup brand-lockup-dark"
          src="/brand/lockup-light.svg"
          alt=""
          width={196}
          aria-hidden="true"
        />
      </h1>
      <div className="field" style={{ marginTop: 0 }}>
        <div className="f-label">邮箱</div>
        <input
          className="in-line"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="username"
          spellCheck={false}
        />
      </div>

      <div className="field">
        <div className="f-label">密码</div>
        <input
          className="in-line"
          type="password"
          value={pwd}
          onChange={(e) => setPwd(e.target.value)}
          placeholder="至少 6 位"
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
        />
      </div>

      {err ? <div className="auth-err">{err}</div> : null}

      <button
        className="btn-main"
        style={{ width: "100%", marginTop: 22 }}
        onClick={submit}
        disabled={busy}
      >
        {busy ? "处理中…" : mode === "in" ? "登录" : "注册"}
      </button>

      <div className="auth-switch">
        {mode === "in" ? "还没有账号？" : "已经有账号？"}
        <button
          onClick={() => {
            setMode(mode === "in" ? "up" : "in");
            setErr("");
          }}
        >
          {mode === "in" ? "注册一个" : "去登录"}
        </button>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { fetchHtmlFile, saveHtmlFile } from "../lib/upload";
import { pushBackInterceptor } from "../lib/native";

interface Props {
  /** 存储桶里的对象路径 */
  path: string;
  name: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

/**
 * 原网页存档的阅读层。
 *
 * 为什么不直接新标签打开签名地址：Supabase Storage 会把 HTML 改写成
 * text/plain 再配 CSP sandbox 发出去，浏览器只会显示源码（详见 lib/upload.ts）。
 * 所以内容由前端取（走登录态 + RLS），再用 blob URL 塞进沙箱 iframe 渲染。
 *
 * 为什么 iframe 不加 allow-same-origin：blob URL 的 origin 继承了 App 的 origin，
 * 一旦允许同源，原网页里的脚本就能读 localStorage 里的登录态、冒充用户调接口。
 * 去掉它之后文档被降级成不透明源，脚本只能在自己的框里活动，碰不到 App。
 */
export function HtmlPreview({ path, name, onClose, onToast }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const objUrl = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    setUrl(null);
    setErr("");

    void (async () => {
      try {
        const text = await fetchHtmlFile(path);
        if (!alive) return;
        const u = URL.createObjectURL(new Blob([text], { type: "text/html;charset=utf-8" }));
        objUrl.current = u;
        setUrl(u);
      } catch (e) {
        if (!alive) return;
        setErr(e instanceof Error ? e.message : "原件打不开");
      }
    })();

    return () => {
      alive = false;
      if (objUrl.current) {
        URL.revokeObjectURL(objUrl.current);
        objUrl.current = null;
      }
    };
  }, [path]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /* 安卓返回键 / 左右侧滑：这一层盖在详情页上面，先关它，不要直接退掉详情页 */
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => pushBackInterceptor(() => closeRef.current()), []);

  const download = async () => {
    setSaving(true);
    try {
      await saveHtmlFile(path, name);
      onToast("已存成 .html，双击就能用浏览器打开");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "下载失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="html-preview" role="dialog" aria-modal="true" aria-label={`原网页：${name}`}>
      <div className="hp-bar">
        <button className="hp-back" onClick={onClose}>
          <Icon name="back" size={15} />
          返回
        </button>
        <span className="hp-name" title={name}>
          {name}
        </span>
        <button className="tool-btn" onClick={() => void download()} disabled={saving}>
          {saving ? "准备中" : "下载"}
        </button>
      </div>

      {err ? (
        <div className="hp-msg">{err}</div>
      ) : url ? (
        <iframe
          className="hp-frame"
          src={url}
          title={name}
          sandbox="allow-scripts allow-forms allow-popups"
        />
      ) : (
        <div className="hp-msg">正在取原件…</div>
      )}
    </div>
  );
}

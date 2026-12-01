import { useEffect, useRef } from "react";
import { pushBackInterceptor } from "../lib/native";

interface Props {
  open: boolean;
  title: string;
  /** 副标题：说清后果，别让人误点 */
  desc?: string;
  confirmText?: string;
  cancelText?: string;
  /** 危险操作：确认按钮走红色 */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 轻确认弹窗。样式直接吃 .sheet / .sheet-mask——那是项目里已有的浮层语言
 * （手机端从底部升起，桌面端居中），不另起一套视觉。
 *
 * 为什么不用 window.confirm：安卓 WebView 里的原生弹窗长得和 App 完全两回事，
 * 而且按钮文案、深浅色都不可控。
 */
export function ConfirmDialog({
  open,
  title,
  desc,
  confirmText = "确定",
  cancelText = "取消",
  danger = false,
  onConfirm,
  onCancel,
}: Props) {
  /* 外部每次渲染都可能给新函数，用 ref 兜住，避免监听器反复解绑 */
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  /* 安卓返回键：弹窗盖在页面上，先关它，别直接退掉整页 */
  useEffect(() => {
    if (!open) return;
    return pushBackInterceptor(() => cancelRef.current());
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="sheet-mask"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {desc ? <p>{desc}</p> : null}
        <div className="confirm-ops">
          <button className="btn-outline" onClick={onCancel}>
            {cancelText}
          </button>
          <button
            className={danger ? "btn-main btn-danger" : "btn-main"}
            onClick={onConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { Icon, type IconName } from "./Icon";
import { docToText, emptyDoc, isDoc } from "../lib/doc";
import { richExtensions } from "../lib/richtext";
import { canUpload, imageFilesFrom, uploadImage } from "../lib/upload";
import type { RichDoc } from "../lib/types";

interface Props {
  doc: RichDoc | null;
  onChange: (doc: RichDoc, plain: string) => void;
  placeholder?: string;
  /** 编辑区最小高度，笔记型记录给得高一些 */
  minHeight?: number;
  onToast?: (msg: string) => void;
}

interface PromptState {
  kind: "link" | "image";
  value: string;
}

function normalizeUrl(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (/^(javascript|data|vbscript|file):/i.test(v)) return null;
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  return `https://${v}`;
}

const isImageUrl = (v: string) => /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(v);

interface ToolProps {
  name?: IconName;
  label?: string;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function Tool({ name, label, title, active, disabled, onClick }: ToolProps) {
  return (
    <button
      type="button"
      className={`rte-tool ${active ? "on" : ""} ${label ? "txt" : ""}`}
      title={title}
      aria-label={title}
      disabled={disabled}
      /* 关键：按下时不抢走编辑器焦点，否则选区会丢 */
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {name ? <Icon name={name} size={15} /> : label}
    </button>
  );
}

export function RichEditor({ doc, onChange, placeholder, minHeight = 180, onToast }: Props) {
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const lastJson = useRef<string>("");
  const busyRef = useRef(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const toastRef = useRef(onToast);
  toastRef.current = onToast;
  const phRef = useRef(placeholder ?? "写点什么…");
  phRef.current = placeholder ?? "写点什么…";

  const uploadRef = useRef<(files: File[]) => void>(() => {});
  const [uploading, setUploading] = useState(false);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [tick, setTick] = useState(0);

  const extensions = useMemo(
    () => [
      ...richExtensions,
      Placeholder.configure({
        placeholder: () => phRef.current,
        emptyEditorClass: "rte-empty",
      }),
    ],
    [],
  );

  const editor = useEditor({
    extensions,
    content: (isDoc(doc) ? doc : emptyDoc()) as JSONContent,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: "prose rte-prose" },
      handlePaste(_view, event) {
        const files = imageFilesFrom(event.clipboardData);
        if (files.length === 0) return false;
        event.preventDefault();
        uploadRef.current(files);
        return true;
      },
      handleDrop(view, event, _slice, moved) {
        if (moved) return false;
        const files = imageFilesFrom(event.dataTransfer);
        if (files.length === 0) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (coords && editorRef.current) {
          editorRef.current.chain().focus().setTextSelection(coords.pos).run();
        }
        uploadRef.current(files);
        return true;
      },
    },
    onUpdate({ editor: ed }) {
      const json = ed.getJSON() as RichDoc;
      lastJson.current = JSON.stringify(json);
      onChangeRef.current(json, docToText(json));
    },
  });

  /**
   * StrictMode 下 effect 会 mount → cleanup → 再 mount，
   * 重连时拿到的可能是已经 destroy 的实例，光判 null 挡不住，得看 isDestroyed。
   */
  const live = editor && !editor.isDestroyed ? editor : null;
  editorRef.current = live;

  /* 外部改了内容（AI 提炼、抓网页简介、切换编辑对象）时同步进来 */
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const next = JSON.stringify(doc ?? null);
    if (next === lastJson.current) return;
    lastJson.current = next;
    editor.commands.setContent((isDoc(doc) ? doc : emptyDoc()) as JSONContent, {
      emitUpdate: false,
    });
  }, [doc, editor]);

  /* 工具条激活态跟着选区走，手动订阅，避免每次输入都整页重渲染 */
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const bump = () => setTick((n) => n + 1);
    editor.on("transaction", bump);
    editor.on("selectionUpdate", bump);
    editor.on("focus", bump);
    editor.on("blur", bump);
    return () => {
      editor.off("transaction", bump);
      editor.off("selectionUpdate", bump);
      editor.off("focus", bump);
      editor.off("blur", bump);
    };
  }, [editor]);

  const toast = useCallback((msg: string) => {
    toastRef.current?.(msg);
  }, []);

  uploadRef.current = (files: File[]) => {
    if (!canUpload) {
      toast("本地模式不能上传图片，先把 Supabase 配上");
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    setUploading(true);

    void (async () => {
      try {
        for (const file of files) {
          const url = await uploadImage(file);
          editorRef.current?.chain().focus().setImage({ src: url, alt: "" }).run();
        }
      } catch (e) {
        toast(e instanceof Error ? e.message : "图片上传失败");
      } finally {
        busyRef.current = false;
        setUploading(false);
      }
    })();
  };

  const openPrompt = (kind: "link" | "image") => {
    if (!live) return;
    const prev = kind === "link" ? (live.getAttributes("link").href as string | undefined) : "";
    setPrompt({ kind, value: prev ?? "" });
  };

  const applyPrompt = () => {
    if (!live || !prompt) return;
    const url = normalizeUrl(prompt.value);
    if (!url) {
      if (!prompt.value.trim()) {
        live.chain().focus().extendMarkRange("link").unsetLink().run();
      } else {
        toast("这个地址不能用");
      }
      setPrompt(null);
      return;
    }

    const { from, to } = live.state.selection;

    if (prompt.kind === "image" || (from === to && isImageUrl(url))) {
      live.chain().focus().setImage({ src: url, alt: "" }).run();
      setPrompt(null);
      return;
    }

    if (from === to) {
      toast("先选中要加链接的文字");
      return;
    }

    live.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    setPrompt(null);
  };

  const pickFile = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      if (files.length) uploadRef.current(files);
    };
    input.click();
  };

  if (!live) {
    return (
      <div className="rte" style={{ minHeight }}>
        <div className="rte-loading">编辑器加载中…</div>
      </div>
    );
  }

  const ed = live;
  const on = (name: string) => ed.isActive(name);
  void tick; // 选区变化时触发重渲染

  /** 只有真的点中了一张图才弹宽度条；导入完光标落在末尾的图上时不算 */
  const picked = (ed.state.selection as unknown as { node?: { type?: { name?: string } } }).node;
  const imgSelected = picked?.type?.name === "image" && ed.isFocused;

  return (
    <div className="rte">
      <div className="rte-toolbar">
        <Tool
          label="正文"
          title="普通段落"
          active={on("paragraph")}
          onClick={() => ed.chain().focus().setParagraph().run()}
        />
        <Tool
          label="H2"
          title="大标题"
          active={ed.isActive("heading", { level: 2 })}
          onClick={() => ed.chain().focus().toggleHeading({ level: 2 }).run()}
        />
        <Tool
          label="H3"
          title="小标题"
          active={ed.isActive("heading", { level: 3 })}
          onClick={() => ed.chain().focus().toggleHeading({ level: 3 }).run()}
        />
        <span className="rte-sep" />
        <Tool
          name="bold"
          title="加粗"
          active={on("bold")}
          onClick={() => ed.chain().focus().toggleBold().run()}
        />
        <Tool
          name="italic"
          title="斜体"
          active={on("italic")}
          onClick={() => ed.chain().focus().toggleItalic().run()}
        />
        <Tool
          name="underline"
          title="下划线"
          active={on("underline")}
          onClick={() => ed.chain().focus().toggleUnderline().run()}
        />
        <Tool
          name="strike"
          title="删除线"
          active={on("strike")}
          onClick={() => ed.chain().focus().toggleStrike().run()}
        />
        <span className="rte-sep" />
        <Tool
          name="list"
          title="无序列表"
          active={on("bulletList")}
          onClick={() => ed.chain().focus().toggleBulletList().run()}
        />
        <Tool
          name="listOrdered"
          title="有序列表"
          active={on("orderedList")}
          onClick={() => ed.chain().focus().toggleOrderedList().run()}
        />
        <Tool
          name="quote"
          title="引用"
          active={on("blockquote")}
          onClick={() => ed.chain().focus().toggleBlockquote().run()}
        />
        <Tool
          name="code"
          title="代码块"
          active={on("codeBlock")}
          onClick={() => ed.chain().focus().toggleCodeBlock().run()}
        />
        <Tool name="rule" title="分割线" onClick={() => ed.chain().focus().setHorizontalRule().run()} />
        <span className="rte-sep" />
        <Tool name="link" title="插入链接" active={on("link")} onClick={() => openPrompt("link")} />
        <Tool name="image" title="插入图片" onClick={pickFile} />
        <span className="rte-sep" />
        <Tool
          name="undo"
          title="撤销"
          disabled={!ed.can().undo()}
          onClick={() => ed.chain().focus().undo().run()}
        />
        <Tool
          name="redo"
          title="重做"
          disabled={!ed.can().redo()}
          onClick={() => ed.chain().focus().redo().run()}
        />
      </div>

      {imgSelected ? (
        <div className="rte-imgsize">
          <span className="rte-imgsize-k">图片宽度</span>
          {(
            [
              ["25%", "小"],
              ["50%", "中"],
              ["75%", "大"],
              ["100%", "整行"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`rte-size ${String(ed.getAttributes("image").width ?? "") === value ? "on" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => ed.chain().updateAttributes("image", { width: value }).run()}
            >
              {label}
            </button>
          ))}
          {ed.getAttributes("image").width ? (
            <button
              type="button"
              className="rte-size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => ed.chain().updateAttributes("image", { width: null }).run()}
            >
              还原
            </button>
          ) : null}
        </div>
      ) : null}

      {prompt ? (
        <div className="rte-prompt">
          <input
            autoFocus
            className="rte-prompt-in"
            value={prompt.value}
            placeholder={prompt.kind === "link" ? "粘贴链接，先选中文字再点确定" : "粘贴图片地址"}
            onChange={(e) => setPrompt({ ...prompt, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyPrompt();
              } else if (e.key === "Escape") {
                setPrompt(null);
              }
            }}
            spellCheck={false}
          />
          <button type="button" className="tool-btn solid" onClick={applyPrompt}>
            确定
          </button>
          <button type="button" className="tool-btn" onClick={() => setPrompt(null)}>
            取消
          </button>
        </div>
      ) : null}

      <div className="rte-body" style={{ minHeight }}>
        <EditorContent editor={ed} />
      </div>

      <div className="rte-foot">
        {uploading ? (
          <span className="rte-hint">
            <span className="spinner" />
            图片上传中…
          </span>
        ) : (
          <span className="rte-hint">粘贴图片可插入 · 支持 # 标题、- 列表</span>
        )}
      </div>
    </div>
  );
}

export default RichEditor;

import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent } from "react";
import { Icon } from "../components/Icon";
import { PlatformTag } from "../components/PlatformTag";
import {
  domainOf,
  parseBatch,
  detectPlatform,
  extractCode,
  extractUrls,
  guessCategory,
  type ParsedEntry,
} from "../lib/parse";
import { aiParse } from "../lib/ai";
import { fetchMeta } from "../lib/meta";
import { insertItem, insertMany, updateItem } from "../lib/api";
import { uploadHtmlFile, type SavedFile } from "../lib/upload";
import { docFromText, docIsEmpty, docToText, mergeDocs } from "../lib/doc";
import {
  CATEGORIES,
  isNoteCategory,
  type Item,
  type ItemInput,
  type RichDoc,
} from "../lib/types";

/** 编辑器体积不小，只在真正要写的时候才加载 */
const RichEditor = lazy(() => import("../components/RichEditor"));

interface Props {
  editing?: Item;
  /** 从三级栏热点点「收藏」带进来的预填值 */
  preset?: { title: string; url: string; category: string };
  /** 从哪个分类点进来的新建，默认就选哪个分类 */
  defaultCategory?: string;
  onBack: () => void;
  onSaved: () => void;
  /** 编辑已有记录时才会用到：删除这条 */
  onDelete?: (id: string) => void;
  onToast: (msg: string) => void;
}

type Phase = "idle" | "single" | "batch";
type AiState = "idle" | "loading" | "done" | "fail";
type MetaState = "idle" | "loading" | "ok" | "none";
type AiSlot = "note" | "category" | "tags";

interface BatchRow extends ParsedEntry {
  checked: boolean;
  title: string;
}

function noteFromRaw(raw: string, url: string): string {
  return raw
    .replace(url, "")
    .replace(/(?:提取码|访问码|密码|口令)\s*[:：]?\s*[A-Za-z0-9]{4,8}/g, "")
    .replace(/[?&]pwd=[A-Za-z0-9]{4,8}/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

const SAMPLE = `Figma 设计系统模板合集
https://pan.quark.cn/s/9f2c1a2b
提取码: 8k2m`;

const BATCH_SAMPLE = `GitHub Copilot 提示词合集
https://github.com/github/awesome-copilot
提取码：8k2m

Figma 变量模式教程
https://www.figma.com/community/file/1234567890

iPhone 15 Pro 样机素材
https://pan.baidu.com/s/1XyZq7wd
提取码: q7wd

设计系统检查清单
https://www.notion.so/design-system-checklist`;

export function CapturePage({
  editing,
  preset,
  defaultCategory,
  onBack,
  onSaved,
  onDelete,
  onToast,
}: Props) {
  /** 初始分类：编辑用它原来的，热点收藏用热点判断的，新建用列表页带过来的 */
  const initCat = editing?.category ?? preset?.category ?? defaultCategory ?? "资源";
  /** 技能知识 / 设计灵感 是笔记型：一进来就是空白表单，链接收起 */
  const initNote = isNoteCategory(initCat);

  const [raw, setRaw] = useState("");
  const [phase, setPhase] = useState<Phase>(
    editing || preset?.title || initNote ? "single" : "idle",
  );
  /** 是从粘贴页点进来的吗？决定左上角返回是「重来」还是「资料库」 */
  const [fromIdle, setFromIdle] = useState(false);
  const [saving, setSaving] = useState(false);
  /** 删除要按两次：第一次变成「确认删除」，3 秒内再按才真删 */
  const [delArmed, setDelArmed] = useState(false);

  const [title, setTitle] = useState(editing?.title ?? preset?.title ?? "");
  /** 富文本正文。老记录只有 note 没有 content，进来时转一次 */
  const [doc, setDoc] = useState<RichDoc | null>(() => {
    if (editing?.content) return editing.content;
    const legacy = editing?.note?.trim();
    return legacy ? docFromText(legacy) : null;
  });
  const [category, setCategory] = useState<string>(initCat);
  const [tags, setTags] = useState((editing?.tags ?? []).join(" "));
  const [url, setUrl] = useState(editing?.url ?? preset?.url ?? "");
  const [code, setCode] = useState(editing?.extractCode ?? "");
  const [cover, setCover] = useState<string | null>(editing?.images?.[0] ?? null);
  /** 导入过的原网页存档（桶里的对象路径）。编辑老记录时接着上次的，移除就清空 */
  const [htmlFile, setHtmlFile] = useState<SavedFile | null>(
    editing?.htmlPath ? { path: editing.htmlPath, name: editing.htmlName ?? "原网页.html" } : null,
  );
  /** 笔记型记录默认把链接区收起来，但已经填过链接就保持展开 */
  const [linkOpen, setLinkOpen] = useState(
    !initNote || Boolean(editing?.url || editing?.extractCode || preset?.url),
  );

  const [rows, setRows] = useState<BatchRow[]>([]);

  const [metaState, setMetaState] = useState<MetaState>("idle");
  const [aiState, setAiState] = useState<AiState>("idle");
  const [aiFilled, setAiFilled] = useState({ note: false, category: false, tags: false });

  /** 用户手动改过的字段，抓取结果和 AI 都不再覆盖；也用来控制 AI 角标 */
  const touched = useRef<Record<AiSlot, boolean>>({ note: false, category: false, tags: false });
  const seq = useRef(0);
  const delTimer = useRef<number | null>(null);

  const markTouched = (slot: AiSlot) => {
    touched.current[slot] = true;
    setAiFilled((prev) => (prev[slot] ? { ...prev, [slot]: false } : prev));
  };

  useEffect(() => {
    return () => {
      if (delTimer.current) window.clearTimeout(delTimer.current);
    };
  }, []);

  const askDelete = () => {
    if (!editing || !onDelete) return;
    if (delArmed) {
      if (delTimer.current) window.clearTimeout(delTimer.current);
      onDelete(editing.id);
      return;
    }
    setDelArmed(true);
    delTimer.current = window.setTimeout(() => setDelArmed(false), 3000);
  };

  const resetAi = () => {
    setAiState("idle");
    setAiFilled({ note: false, category: false, tags: false });
    touched.current = { note: false, category: false, tags: false };
  };

  /** 读网页自己声明的简介和封面：快，不等模型 */
  const loadMeta = (target: string) => {
    const thread = seq.current;
    if (!/^https?:\/\//i.test(target)) {
      setMetaState("idle");
      return;
    }
    setMetaState("loading");

    void fetchMeta(target).then((m) => {
      if (thread !== seq.current) return;
      if (!m) {
        setMetaState("none");
        return;
      }
      if (m.image) setCover(m.image);
      if (m.description && !touched.current.note) {
        setDoc((cur) => (docIsEmpty(cur) ? docFromText(m.description as string) : cur));
      }
      setMetaState("ok");
    });
  };

  /** 手动触发的模型提炼，只在你按下时才花钱、才等待 */
  const runAi = () => {
    const text = raw.trim() || [title, url, docToText(doc)].filter(Boolean).join("\n");
    if (!text.trim()) {
      onToast("先写点内容或贴个链接");
      return;
    }
    // 只有链接、没有正文时模型只能编，宁可先让人补一句
    if (text.replace(/https?:\/\/\S+/g, "").trim().length < 8) {
      onToast(metaState === "loading" ? "网页信息还在读取，稍等一下再提炼" : "只给了一个链接，先贴点正文再提炼");
      return;
    }
    setAiState("loading");

    void aiParse(text).then((f) => {
      if (!f) {
        setAiState("fail");
        return;
      }
      const applied = { note: false, category: false, tags: false };
      if (!touched.current.note && f.note) {
        setDoc(docFromText(f.note));
        applied.note = true;
      }
      if (!touched.current.category && f.category) {
        setCategory(f.category);
        applied.category = true;
      }
      if (!touched.current.tags && f.tags?.length) {
        setTags(f.tags.join(" "));
        applied.tags = true;
      }
      setAiFilled(applied);
      setAiState("done");
    });
  };

  const runParse = (text: string) => {
    const entries = parseBatch(text);
    if (entries.length === 0) {
      onToast("没找到链接，可以直接手动填写");
      return;
    }

    if (entries.length === 1) {
      const e = entries[0];
      let n = noteFromRaw(text, e.url);
      const head = n.split("\n")[0]?.trim() ?? "";
      if (head && head === e.title.trim()) {
        n = n.split("\n").slice(1).join("\n").trim();
      }
      seq.current++;
      resetAi();
      setCover(null);
      setTitle(e.title);
      setDoc(n ? docFromText(n) : null);
      setUrl(e.url);
      setCode(e.code ?? "");
      setCategory(guessCategory(e.url));
      setLinkOpen(true);
      setTags("");
      setPhase("single");
      setFromIdle(true);
      loadMeta(e.url);
      return;
    }

    setRows(entries.map((e) => ({ ...e, checked: true, title: e.title })));
    setPhase("batch");
    setFromIdle(true);
  };

  /** 空白表单：什么都不预填，链接和提取码自己敲 */
  const startManual = () => {
    seq.current++;
    resetAi();
    setMetaState("idle");
    setRaw("");
    setTitle("");
    setDoc(null);
    setUrl("");
    setCode("");
    setCover(null);
    setCategory(initCat);
    setLinkOpen(!initNote);
    setTags("");
    setPhase("single");
    setFromIdle(true);
  };

  useEffect(() => {
    if (editing || !import.meta.env.DEV) return;
    const demo = new URLSearchParams(location.search).get("demo");
    if (demo === "single") {
      setRaw(SAMPLE);
      runParse(SAMPLE);
    } else if (demo === "batch") {
      setRaw(BATCH_SAMPLE);
      runParse(BATCH_SAMPLE);
    } else if (demo === "manual") {
      startManual();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pasteAndParse = async () => {
    let text = raw;
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) {
        text = clip;
        setRaw(clip);
      }
    } catch {
      /* 无剪贴板权限时退回手动输入的内容 */
    }
    if (!text.trim()) {
      onToast("先粘一段内容进来");
      return;
    }
    runParse(text);
  };

  const reset = () => {
    seq.current++;
    resetAi();
    setMetaState("idle");
    setPhase("idle");
    setFromIdle(false);
    setRaw("");
    setTitle("");
    setDoc(null);
    setUrl("");
    setCode("");
    setCover(null);
    setHtmlFile(null);
    setCategory(initCat);
    setLinkOpen(!initNote);
    setTags("");
    setRows([]);
  };

  const saveSingle = async () => {
    if (saving) return;
    if (!title.trim() && !url.trim() && docIsEmpty(doc)) {
      onToast("至少写个标题、贴个链接，或者写点内容");
      return;
    }
    const plain = docToText(doc);
    const input: ItemInput = {
      title: title.trim() || "未命名记录",
      url: url.trim() || null,
      platform: detectPlatform(url).key,
      extractCode: code.trim() || null,
      note: plain,
      category,
      tags: tags
        .split(/[\s,，]+/)
        .map((t) => t.replace(/^#/, "").trim())
        .filter(Boolean)
        .slice(0, 6),
      sourceText: raw || null,
      images: cover ? [cover] : [],
      content: doc,
      plain,
      htmlPath: htmlFile?.path ?? null,
      htmlName: htmlFile?.name ?? null,
    };

    setSaving(true);
    try {
      if (editing) {
        await updateItem(editing.id, input);
        onToast("已更新");
      } else {
        await insertItem(input);
        onToast("已保存");
      }
      onSaved();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const saveBatch = async () => {
    const picked = rows.filter((r) => r.checked);
    if (picked.length === 0) {
      onToast("至少勾选一条");
      return;
    }

    setSaving(true);
    try {
      await insertMany(
        picked.map((r) => ({
          title: r.title.trim() || "未命名记录",
          url: r.url,
          platform: r.platform.key,
          extractCode: r.code,
          note: "",
          category: guessCategory(r.url),
          tags: [],
          sourceText: r.raw,
        })),
      );
      onToast(`已创建 ${picked.length} 条记录`);
      onSaved();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "批量保存失败");
    } finally {
      setSaving(false);
    }
  };

  const checkedCount = useMemo(() => rows.filter((r) => r.checked).length, [rows]);

  /* ---------- 导入内容：选 HTML 文件，或直接粘网页正文 ---------- */

  const htmlInput = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);

  /** 把一段 HTML 转成正文。空正文直接放，已有内容就接在后面 */
  const applyHtml = async (raw: string, fileName = "") => {
    // 转换器带着编辑器内核，按需加载，不进首屏
    const { htmlToDoc } = await import("../lib/htmlImport");
    const res = htmlToDoc(raw, fileName);
    if (!res.doc) return null;
    const next = res.doc;
    setDoc((prev) => (docIsEmpty(prev) ? next : mergeDocs(prev, next)));
    if (!title.trim() && res.title) setTitle(res.title);
    setPhase("single");
    setFromIdle(true);
    return res;
  };

  const importHtml = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      onToast("文件超过 10MB，建议只留正文再导入");
      return;
    }
    setImporting(true);
    try {
      const res = await applyHtml(await file.text(), file.name);
      if (!res) {
        onToast("这个文件里没读出能放的内容");
        return;
      }

      /*
       * 正文转好了，再把原件塞进私有桶。
       * 上传失败不算导入失败：正文已经在编辑器里了，少了「看原样」的入口而已，
       * 提示一句就行，不打断保存。
       */
      let archived = false;
      try {
        setHtmlFile(await uploadHtmlFile(file));
        archived = true;
      } catch (err) {
        onToast(err instanceof Error ? err.message : "原件没存上，只导入了正文");
      }

      if (archived) {
        onToast(
          res.droppedImages > 0
            ? `已导入，原件也存了（${res.droppedImages} 张内嵌图片没进正文）`
            : "已导入，原件也存了",
        );
      }
    } catch {
      onToast("导入失败，换个文件试试");
    } finally {
      setImporting(false);
    }
  };

  /**
   * 粘贴时先看剪贴板里的 html。
   * textarea 只取纯文本，网页正文粘进来会变成一堆没格式的字，
   * 所以带结构的正文直接送进编辑器，排版、图片、链接都留住。
   */
  /**
   * 正文粘进来之后补一遍字段：只填空，不动你已经改过的。
   *
   * 链接只在「整段里恰好一个」时才认——文章正文常带引用链接，
   * 直接取第一个很容易把作者主页当成来源。
   */
  const fillAfterPaste = (plain: string) => {
    const found = extractUrls(plain);
    const single = found.length === 1 ? found[0] : null;

    if (!url.trim() && single) {
      setUrl(single);
      if (!touched.current.category) setCategory(guessCategory(single));
      loadMeta(single);
    }

    if (!code.trim()) {
      const c = extractCode(plain);
      if (c) setCode(c);
    }
  };

  const onPasteRich = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const html = cd.getData("text/html");
    const plain = cd.getData("text/plain");
    const flat = plain.replace(/\s+/g, "");
    const urls = (plain.match(/https?:\/\/\S+/gi) ?? []).length;
    const blocks = (html.match(/<(p|h[1-6]|ul|ol|blockquote|pre|figure|table|img)\b/gi) ?? []).length;

    /*
     * 判断是不是「一篇正文」而不是「一串链接」：
     * 三条以上链接直接算清单；一条链接只占几十个字也算清单。
     * 剩下的再看有没有段落结构，有就转成富文本。
     */
    if (urls >= 3) return;
    if (urls > 0 && flat.length / urls < 80) return;

    const article = (blocks >= 2 && flat.length >= 40) || flat.length >= 200;

    if (!article) return;
    e.preventDefault();
    setImporting(true);
    try {
      const res = html && blocks >= 2 ? await applyHtml(html) : null;
      if (res) {
        fillAfterPaste(plain);
        onToast(
          res.droppedImages > 0
            ? `已保留排版，${res.droppedImages} 张内嵌图片被跳过`
            : "已保留网页排版，粘进正文了",
        );
        return;
      }
      // 没有 html 或者转不出来：按纯文本进编辑器，至少分段和换行是对的
      const text = docFromText(plain);
      setDoc((prev) => (docIsEmpty(prev) ? text : mergeDocs(prev, text)));
      setPhase("single");
      setFromIdle(true);
      fillAfterPaste(plain);
      onToast("已粘进正文");
    } catch {
      setRaw((prev) => prev + plain);
      onToast("转换失败，已按纯文本贴进来");
    } finally {
      setImporting(false);
    }
  };

  const pickHtml = () => htmlInput.current?.click();

  /** 技能知识 / 设计灵感 走笔记流：正文在前，链接是可选附件 */
  const noteFirst = isNoteCategory(category);
  const hasLink = Boolean(url.trim() || code.trim());

  const backLabel = editing ? "返回详情" : fromIdle ? "重来" : "资料库";
  const backAction = editing || !fromIdle ? onBack : reset;

  const linkField = (
    <div className="fold">
      <button
        type="button"
        className={`fold-head ${linkOpen ? "on" : ""}`}
        onClick={() => setLinkOpen((v) => !v)}
      >
        <Icon name="link" size={13} />
        <span className="fold-k">
          {noteFirst ? "关联链接" : "链接"}
          {hasLink ? "" : " · 可选"}
        </span>
        {!linkOpen && hasLink ? <span className="fold-val">{domainOf(url)}</span> : null}
        <span className="fold-act">{linkOpen ? "收起" : "展开"}</span>
      </button>

      {linkOpen ? (
        <div className="fold-body">
          <div className="link-box">
            <PlatformTag platform={detectPlatform(url).key} />
            <input
              className="in-line"
              style={{ background: "none", boxShadow: "none", padding: 0 }}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={(e) => {
                if (e.target.value.trim() !== editing?.url) loadMeta(e.target.value.trim());
              }}
              placeholder="https://…（可以留空）"
              spellCheck={false}
            />
          </div>

          <div className="link-box" style={{ marginTop: 8 }}>
            <input
              className="in-line"
              style={{ background: "none", boxShadow: "none", padding: 0 }}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="提取码，没有就留空"
              spellCheck={false}
            />
            {code ? (
              <button
                className="tool-btn"
                style={{ flex: "none" }}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code);
                    onToast("已复制提取码");
                  } catch {
                    onToast("复制失败");
                  }
                }}
              >
                复制
              </button>
            ) : null}
          </div>

          {metaState !== "idle" ? (
            <div className="parse-status">
              {metaState === "loading" ? (
                <>
                  <span className="spinner" />
                  正在读这个网页的标题和简介…
                </>
              ) : metaState === "ok" ? (
                <>
                  <span className="sync-dot live" />
                  已读到网页自带的简介，填进正文了
                </>
              ) : (
                <>
                  <span className="sync-dot" />
                  这个网页没提供简介，自己写或者让 AI 提炼
                </>
              )}
            </div>
          ) : null}

          {cover ? (
            <div className="cover">
              <img src={cover} alt="" loading="lazy" />
              <button className="cover-x" onClick={() => setCover(null)} aria-label="去掉封面">
                ×
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="page capture-page">
      <input
        ref={htmlInput}
        type="file"
        accept=".html,.htm,text/html"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importHtml(f);
        }}
      />

      <button className="detail-back" onClick={backAction}>
        <Icon name="back" size={15} />
        {backLabel}
      </button>

      <h1 className="big-title sm">
        {phase === "batch" ? "确认清单" : editing ? "编辑记录" : "新建记录"}
      </h1>
      {phase === "batch" ? <p className="page-sub">拆出 {rows.length} 条，选要保存的</p> : null}

      {phase === "idle" ? (
        <>
          <div className={`paste-wrap ${raw ? "focus" : ""}`} style={{ marginTop: 20 }}>
            <textarea
              className="paste-area"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              onPaste={onPasteRich}
              placeholder={"把看到的内容整段粘在这里…\n\n例如：\nFigma 设计系统模板\nhttps://pan.quark.cn/s/xxxx\n提取码: 8k2m"}
              spellCheck={false}
            />
            <div className="paste-tools">
              <button className="tool-btn solid" onClick={pasteAndParse}>
                粘贴并解析
              </button>
              <button className="tool-btn" onClick={() => setRaw("")}>
                清空
              </button>
              <span className="paste-tip">
                网页正文直接粘，自动保留排版
                <br />
                链接清单贴在这也行
              </span>
            </div>
          </div>

          <div className="entry-split">
            <button className="entry-btn" onClick={startManual}>
              <span className="entry-k">手动填写</span>
              <span className="entry-d">空表单，自己填标题和链接</span>
            </button>
            <button
              className="entry-btn"
              onClick={() => {
                setRaw(SAMPLE);
                runParse(SAMPLE);
              }}
            >
              <span className="entry-k">看个例子</span>
              <span className="entry-d">用示例内容演示一遍</span>
            </button>
          </div>
        </>
      ) : null}

      {phase === "single" ? (
        <>
          <div className="field" style={{ marginTop: 20 }}>
            <div className="f-label">
              标题<span className="ai-tag">自动</span>
            </div>
            <input
              className="in-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={noteFirst ? "这篇笔记叫什么" : "这条记录叫什么"}
            />
          </div>

          {noteFirst ? null : linkField}

          <div className="field">
            <div className="f-label">
              <span>
                {noteFirst ? "正文" : "备注"}
                {aiFilled.note ? <span className="ai-tag">AI</span> : null}
              </span>
              <span className="label-acts">
                {/* HTML 导入只对笔记型分类有意义：软件包 / 资源是链接记录，不提供 */}
                {noteFirst ? (
                  <button
                    type="button"
                    className="ai-action"
                    onClick={pickHtml}
                    disabled={importing}
                    title="把 .html 文件转成图文正文"
                  >
                    {importing ? "读取中" : "导入 HTML"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ai-action"
                  onClick={runAi}
                  disabled={aiState === "loading"}
                  title="需要时再调用模型，不用等"
                >
                  {aiState === "loading" ? (
                    <>
                      <span className="spinner" />
                      提炼中
                    </>
                  ) : aiState === "done" ? (
                    "重新提炼"
                  ) : aiState === "fail" ? (
                    "AI 不可用，重试"
                  ) : (
                    "AI 提炼"
                  )}
                </button>
              </span>
            </div>

            <Suspense fallback={<div className="rte rte-skeleton">编辑器准备中…</div>}>
              <RichEditor
                doc={doc}
                onChange={(next) => {
                  markTouched("note");
                  setDoc(next);
                }}
                placeholder={
                  noteFirst
                    ? "随手写：概念、步骤、截图、参考链接…"
                    : "为什么值得存？关键点、用法、待办…"
                }
                minHeight={noteFirst ? 280 : 170}
                onToast={onToast}
              />
            </Suspense>
          </div>

          {/* 原件存档条：只在导入过 .html 时出现，正文和原件是两份，互不影响 */}
          {htmlFile ? (
            <div className="file-chip">
              <Icon name="stack" size={13} />
              <span className="f-name">{htmlFile.name}</span>
              <span className="f-tag">原网页已存档</span>
              <button type="button" onClick={() => setHtmlFile(null)}>
                移除
              </button>
            </div>
          ) : null}

          {noteFirst ? linkField : null}

          <div className="field">
            <div className="f-label">
              分类{aiFilled.category ? <span className="ai-tag">AI</span> : null}
            </div>
            <div className="cat-row">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  className={`chip ${category === c ? "on" : ""}`}
                  onClick={() => {
                    markTouched("category");
                    setCategory(c);
                    if (!hasLink) setLinkOpen(!isNoteCategory(c));
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <div className="f-label">
              标签{aiFilled.tags ? <span className="ai-tag">AI</span> : null}
            </div>
            <input
              className="in-line"
              value={tags}
              onChange={(e) => {
                markTouched("tags");
                setTags(e.target.value);
              }}
              placeholder="空格分隔，如 设计 网盘 效率"
            />
          </div>

          <div className="detail-actions">
            <button className="btn-main" onClick={saveSingle} disabled={saving}>
              {saving ? "保存中…" : editing ? "保存修改" : "保存到资料库"}
            </button>
            {editing ? (
              <button
                className={`btn-outline detail-del ${delArmed ? "armed" : ""}`}
                onClick={askDelete}
              >
                <Icon name="trash" size={15} />
                {delArmed ? "确认删除" : "删除"}
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      {phase === "batch" ? (
        <>
          <div className="parse-status" style={{ marginTop: 20 }}>
            <span className="sync-dot live" />
            已勾选 {checkedCount} / {rows.length} 条
          </div>

          <ul className="list" style={{ marginTop: 8 }}>
            {rows.map((r, idx) => (
              <li key={`${r.url}-${idx}`} className="batch-item">
                <button
                  className={`check ${r.checked ? "on" : ""}`}
                  onClick={() =>
                    setRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, checked: !x.checked } : x)),
                    )
                  }
                  aria-label={r.checked ? "取消选择" : "选择"}
                >
                  {r.checked ? <Icon name="check" size={10} /> : null}
                </button>

                <div className="row-body">
                  <div className="row-top">
                    <PlatformTag platform={r.platform.key} />
                    <span className="row-domain">{r.platform.name}</span>
                    {r.code ? <span className="row-date">提取码 {r.code}</span> : null}
                  </div>
                  <input
                    className="in-line"
                    style={{ padding: "4px 0", background: "none", boxShadow: "none", fontSize: 13.5 }}
                    value={r.title}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              </li>
            ))}
          </ul>

          <div className="detail-actions">
            <button className="btn-main" onClick={saveBatch} disabled={saving || checkedCount === 0}>
              {saving ? "创建中…" : `创建 ${checkedCount} 条记录`}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

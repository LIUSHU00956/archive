import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { domainOf } from "../lib/parse";
import { pickSearchHint } from "../lib/quotes";
import { PlatformTag } from "../components/PlatformTag";
import { timeAgo } from "../lib/format";
import { webSearch, type WebSearchResponse } from "../lib/webSearch";
import { needsTranslation, translateBatch } from "../lib/translate";
import type { Item } from "../lib/types";

interface Props {
  items: Item[];
  onOpen: (id: string) => void;
  /**
   * 把站外结果收进资料库：跳新建页，链接标题分类都预填好。
   * note 用来带英文原标题 —— 翻译过的结果存进去是中文，
   * 原文得留在正文里，否则以后想找原页面连搜都搜不到。
   */
  onKeep?: (preset: { title: string; url: string; category: string; note?: string }) => void;
}

const WEB_KEY = "archive.webSearch";

function loadWebPref(): boolean {
  try {
    return localStorage.getItem(WEB_KEY) === "1";
  } catch {
    return false;
  }
}

/** 站外结果的类型 → 站内四个分类，存进资料库时直接用 */
const KIND_CAT: Record<string, string> = {
  教程: "技能知识",
  软件包: "软件包",
  资源: "资源",
  资讯: "技能知识",
  综合杂项: "技能知识",
};

const VIA_LABEL: Record<string, string> = {
  bing: "Bing",
  brave: "Brave",
  jina: "DuckDuckGo",
  ddg: "DuckDuckGo",
};

export function SearchPage({ items, onOpen, onKeep }: Props) {
  const [q, setQ] = useState("");
  /** 每次进页面取一条，进一次换一条；打字过程中不动，否则会很跳 */
  const [hint] = useState(pickSearchHint);

  /** 全局开关：打开后每次查询都带站外结果，记忆到本地 */
  const [webOn, setWebOn] = useState(loadWebPref);
  /** 这一次查询要不要去公网：开关打开时恒为真，否则由「搜一下公网」按钮点亮 */
  const [armed, setArmed] = useState(webOn);
  const [web, setWeb] = useState<WebSearchResponse | null>(null);
  const [webState, setWebState] = useState<"idle" | "loading" | "done" | "fail">("idle");

  /** 翻译是整块的一次性动作，只有「要不要显示中文」这一位状态 */
  const [showZh, setShowZh] = useState(false);
  const [trState, setTrState] = useState<"idle" | "loading" | "done" | "fail">("idle");
  /** 按 url 存译文：同一批结果切换原文/译文不用重新请求 */
  const [trMap, setTrMap] = useState<Record<string, { title: string; snippet: string }>>({});
  const [trErr, setTrErr] = useState("");
  const [trSkipped, setTrSkipped] = useState(0);
  const trCtrl = useRef<AbortController | null>(null);

  const results = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    return items.filter((i) => {
      const hay = [i.title, i.note, i.category, i.url ?? "", ...i.tags].join(" ").toLowerCase();
      return hay.includes(k);
    });
  }, [q, items]);

  // 站外检索：防抖 450ms，换词就取消上一次
  useEffect(() => {
    const term = q.trim();
    if (!armed || term.length < 2) {
      setWeb(null);
      setWebState("idle");
      return;
    }
    setWebState("loading");
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void webSearch(term, ctrl.signal).then((r) => {
        if (ctrl.signal.aborted) return;
        setWeb(r);
        setWebState(r ? "done" : "fail");
      });
    }, 450);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, armed]);

  const toggleWeb = () => {
    const next = !webOn;
    setWebOn(next);
    setArmed(next);
    try {
      localStorage.setItem(WEB_KEY, next ? "1" : "0");
    } catch {
      /* 隐私模式写不进去就算了 */
    }
  };

  // 换词或换了一批结果，译文一律作废：把上一批的中文留在新结果上比不翻更误导
  useEffect(() => {
    trCtrl.current?.abort();
    setShowZh(false);
    setTrState("idle");
    setTrMap({});
    setTrErr("");
    setTrSkipped(0);
  }, [q, web]);

  /** 只有真英文才送去翻，中文条目原样留着 —— 也决定按钮出不出现 */
  const translatable = useMemo(
    () =>
      (web?.results ?? []).filter((r) => needsTranslation(r.title) || needsTranslation(r.snippet)),
    [web],
  );

  const onTranslate = async () => {
    if (trState === "loading") return;

    // 已经翻过就只切显示语言，不再花钱请求
    if (Object.keys(trMap).length) {
      setShowZh((v) => !v);
      return;
    }
    if (!translatable.length) return;

    const ctrl = new AbortController();
    trCtrl.current = ctrl;
    setTrState("loading");
    setTrErr("");

    const res = await translateBatch(
      translatable.map((r) => ({ title: r.title, snippet: r.snippet })),
      ctrl.signal,
    );
    if (ctrl.signal.aborted) return;

    if (!res.ok) {
      setTrState("fail");
      setTrErr(res.error || "翻译没成功，再点一次试试");
      return;
    }

    const next: Record<string, { title: string; snippet: string }> = {};
    translatable.forEach((r, i) => {
      const t = res.items[i];
      // 和原文一模一样说明模型没动这一条，别拿它冒充译文
      if (t && (t.title !== r.title || t.snippet !== r.snippet)) next[r.url] = t;
    });

    setTrMap(next);
    setTrSkipped((web?.results ?? []).length - translatable.length);
    setTrState("done");
    setShowZh(Object.keys(next).length > 0);
  };

  const typed = q.trim();
  const webResults = web?.results ?? [];
  const translated = Object.keys(trMap).length;
  const trLabel =
    trState === "loading" ? "译中" : showZh ? "原文" : translated ? "译文" : "译";

  return (
    <div className="page wide">
      <header className="page-head">
        <div>
          <h1 className="big-title mid">搜索</h1>
        </div>
        <button
          className={`web-toggle ${webOn ? "on" : ""}`}
          onClick={toggleWeb}
          title={webOn ? "已开启：每次搜索都会带站外结果" : "只搜资料库，打开后连公网一起搜"}
        >
          <Icon name="external" size={13} />
          联网
        </button>
      </header>

      <div className="search-box">
        <Icon name="search" size={15} />
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            // 没开开关时，换一个词就收回「搜公网」，避免一直在偷偷联网
            if (!webOn) setArmed(false);
          }}
          placeholder="搜索标题、备注、标签"
          spellCheck={false}
        />
      </div>

      {/* 空态：搜索框里放功能提示，页面中间放一句随机的话，两者互不挤占 */}
      {typed === "" ? (
        <div className="search-quote">{hint}</div>
      ) : (
        <>
          {results.length === 0 ? (
            <div className="empty">
              <h4>资料库里没有</h4>
              <p>还没有包含「{typed}」的记录</p>
            </div>
          ) : (
            <ul className="list">
              {results.map((it) => (
                <li key={it.id} className="row" onClick={() => onOpen(it.id)}>
                  <div className="row-body">
                    <div className="row-top">
                      <PlatformTag platform={it.platform} />
                      {it.url ? <span className="row-domain">{domainOf(it.url)}</span> : null}
                      <span className="row-date">{timeAgo(it.createdAt)}</span>
                    </div>
                    <h3 className="row-title">{it.title}</h3>
                    {it.note ? <p className="row-note">{it.note}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {/* 三段式第二段：站内不多，给一个去公网的入口，点了才发请求 */}
          {results.length < 3 && !armed ? (
            <button className="web-cta" onClick={() => setArmed(true)}>
              {results.length === 0 ? "去公网搜一下" : `站内只有 ${results.length} 条，再去公网找找`}
              <Icon name="external" size={12} />
            </button>
          ) : null}

          {/* 三段式第三段：站外结果单独成块，绝不和站内混排 */}
          {armed ? (
            <section className="web-block">
              <div className="web-head">
                <span className="web-k">站外结果</span>
                <span className="web-meta">
                  {webState === "loading"
                    ? "正在搜…"
                    : webState === "fail"
                      ? "这次没连上"
                      : webResults.length
                        ? `${VIA_LABEL[web?.via ?? ""] ?? "公网"} · ${web?.took ?? 0}ms`
                        : ""}
                </span>
                {/* 全中文的结果不显示这个按钮：点了也没东西可翻 */}
                {webState === "done" && (translatable.length > 0 || translated > 0) ? (
                  <button
                    className={`web-tr ${showZh ? "on" : ""}`}
                    onClick={() => void onTranslate()}
                    disabled={trState === "loading"}
                    title={showZh ? "切回英文原标题" : "把英文标题和摘要翻成中文"}
                  >
                    {trLabel}
                  </button>
                ) : null}
              </div>

              {trState === "fail" && trErr ? <p className="web-tr-fail">{trErr}</p> : null}
              {trState === "done" && trSkipped > 0 ? (
                <p className="web-tr-note">
                  已翻 {translated} 条，另有 {trSkipped} 条本来就是中文，没动
                </p>
              ) : null}

              {webState === "loading" ? (
                <ul className="web-list">
                  {[0, 1, 2].map((i) => (
                    <li key={i} className="web-skel" />
                  ))}
                </ul>
              ) : webResults.length ? (
                <ul className="web-list">
                  {webResults.map((r) => {
                    const tr = showZh ? trMap[r.url] : undefined;
                    const titleText = tr?.title || r.title;
                    const snippetText = tr?.snippet || r.snippet;
                    return (
                      <li key={r.url} className="web-row">
                        <div className="web-row-top">
                          <span className="web-kind">{r.kind}</span>
                          <span className="web-domain">{r.domain}</span>
                          {r.repo ? (
                            <span className="web-extra">★ {r.repo.stars.toLocaleString()}</span>
                          ) : null}
                          {onKeep ? (
                            <button
                              className="web-save"
                              onClick={() =>
                                onKeep({
                                  title: titleText,
                                  url: r.url,
                                  category: KIND_CAT[r.kind] ?? "技能知识",
                                  // 译过的结果存中文标题，英文原题留在正文里
                                  note: tr
                                    ? `${r.title}${r.snippet ? `\n\n原文摘要：${r.snippet}` : ""}`
                                    : undefined,
                                })
                              }
                            >
                              存进资料库
                            </button>
                          ) : null}
                        </div>
                        <a
                          className="web-title"
                          href={r.url}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {titleText}
                        </a>
                        {snippetText ? <p className="web-snippet">{snippetText}</p> : null}
                        {/* 机翻最容易把技术名词翻歪，原文得能对照 */}
                        {tr ? <p className="web-origin">{r.title}</p> : null}
                        {r.repo?.latest?.version ? (
                          <p className="web-extra-row">
                            最新 {r.repo.latest.version}
                            {r.repo.latest.platforms?.length
                              ? ` · ${r.repo.latest.platforms.join(" / ")}`
                              : ""}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="web-empty">
                  {webState === "fail"
                    ? "没连上检索服务，稍后再试一次。"
                    : "公网也没找到对得上的内容，换个说法试试。"}
                </p>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

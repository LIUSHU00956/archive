import { useMemo, useState } from "react";
import { Icon } from "../components/Icon";
import { domainOf } from "../lib/parse";
import { pickSearchHint } from "../lib/quotes";
import { PlatformTag } from "../components/PlatformTag";
import { timeAgo } from "../lib/format";
import type { Item } from "../lib/types";

interface Props {
  items: Item[];
  onOpen: (id: string) => void;
}

export function SearchPage({ items, onOpen }: Props) {
  const [q, setQ] = useState("");
  /** 每次进页面取一条，进一次换一条；打字过程中不动，否则会很跳 */
  const [hint] = useState(pickSearchHint);

  const results = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    return items.filter((i) => {
      const hay = [i.title, i.note, i.category, i.url ?? "", ...i.tags].join(" ").toLowerCase();
      return hay.includes(k);
    });
  }, [q, items]);

  return (
    <div className="page wide">
      <header className="page-head">
        <div>
          <h1 className="big-title">搜索</h1>
        </div>
      </header>

      <div className="search-box">
        <Icon name="search" size={15} />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={hint}
          spellCheck={false}
        />
      </div>

      {q.trim() === "" ? (
        <div className="empty">
          <h4>输入关键词开始找</h4>
          <p>
            比如「网盘」「设计系统」
            <br />
            或者直接搜域名 github.com
          </p>
        </div>
      ) : results.length === 0 ? (
        <div className="empty">
          <h4>没有找到</h4>
          <p>换个词试试，或者去资料库里翻</p>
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
    </div>
  );
}

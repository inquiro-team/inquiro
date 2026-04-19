import React, { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useOrgStore } from "../store/useOrgStore.js";
import "./Journal.css";

export const Journal: React.FC = () => {
  const journal = useOrgStore((s) => s.journal);

  const grouped = useMemo(() => {
    const by = new Map<string, typeof journal>();
    for (const e of journal) {
      const day = e.sortKey.slice(0, 10);
      const list = by.get(day) ?? [];
      list.push(e);
      by.set(day, list);
    }
    return Array.from(by.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [journal]);

  return (
    <div className="journal">
      <header className="journal__header">
        <div>
          <h1 className="journal__title">日志</h1>
          <p className="journal__sub">journal.org · {journal.length} 条</p>
        </div>
      </header>

      {journal.length === 0 ? (
        <div className="journal__empty">
          <div className="journal__empty-title">暂无日志</div>
          <div className="journal__empty-sub">
            在 ~/org/journal.org 里用 <code>[YYYY-MM-DD Day HH:MM]</code> 开新段。
          </div>
        </div>
      ) : (
        <div className="journal__timeline">
          {grouped.map(([day, entries]) => (
            <section key={day} className="journal__day">
              <div className="journal__day-head">{formatDay(day)}</div>
              {entries.map((e) => (
                <article key={e.line} className="journal__entry">
                  <div className="journal__entry-time">{e.timestamp.slice(15).trim() || e.sortKey.slice(11)}</div>
                  <div className="journal__entry-body">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{e.body}</ReactMarkdown>
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

function formatDay(day: string): string {
  const d = new Date(day + "T00:00:00");
  const weekday = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
  return `${day} · 周${weekday}`;
}

import React, { useEffect, useMemo, useState } from "react";
import type { AgendaItem } from "../../shared/types.js";
import "./Agenda.css";

type Bucket = "overdue" | "today" | "week" | "later" | "unscheduled";

const BUCKET_LABEL: Record<Bucket, string> = {
  overdue: "过期",
  today: "今日",
  week: "本周",
  later: "之后",
  unscheduled: "未定",
};

export const Agenda: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const list = await window.inquiro.agenda.scan();
        if (!dead) {
          setItems(list);
          setLoading(false);
        }
      } catch (e) {
        if (!dead) {
          setError((e as Error).message);
          setLoading(false);
        }
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  const grouped = useMemo<Record<Bucket, AgendaItem[]>>(() => {
    const today = stripTime(new Date());
    const weekEnd = new Date(today);
    weekEnd.setDate(weekEnd.getDate() + 7);

    const out: Record<Bucket, AgendaItem[]> = {
      overdue: [],
      today: [],
      week: [],
      later: [],
      unscheduled: [],
    };

    for (const it of items) {
      if (it.state === "DONE" || it.state === "CANCELLED") continue;
      const when = it.scheduled ?? it.deadline;
      if (!when) {
        out.unscheduled.push(it);
        continue;
      }
      const d = parseOrgDate(when);
      if (!d) {
        out.unscheduled.push(it);
        continue;
      }
      if (d < today) out.overdue.push(it);
      else if (sameDay(d, today)) out.today.push(it);
      else if (d <= weekEnd) out.week.push(it);
      else out.later.push(it);
    }
    return out;
  }, [items]);

  const counts = useMemo(() => {
    return Object.fromEntries(
      (Object.keys(grouped) as Bucket[]).map((k) => [k, grouped[k].length]),
    ) as Record<Bucket, number>;
  }, [grouped]);

  return (
    <div className="agenda">
      <div className="agenda__top">
        <button className="agenda__back" onClick={onBack}>
          ← 返回
        </button>
        <div>
          <div className="agenda__eyebrow">ORG AGENDA</div>
          <h1 className="agenda__title">日程</h1>
          <div className="agenda__meta">
            {loading ? "正在扫描…" : `${items.length} 条 · 当前 ${countActive(items)} 待办`}
          </div>
        </div>
      </div>

      {error && <div className="agenda__error">{error}</div>}

      <div className="agenda__sections">
        {(["overdue", "today", "week", "later", "unscheduled"] as Bucket[]).map((b) =>
          counts[b] === 0 ? null : (
            <section key={b} className={`agenda__bucket agenda__bucket--${b}`}>
              <div className="agenda__bucket-head">
                <h2>{BUCKET_LABEL[b]}</h2>
                <span className="agenda__bucket-count">{counts[b]}</span>
              </div>
              <ul className="agenda__list">
                {grouped[b].map((it, i) => (
                  <li key={`${it.file}-${it.line}-${i}`} className="agenda__item">
                    <span className={`agenda__state agenda__state--${it.state.toLowerCase()}`}>
                      {it.state}
                    </span>
                    <span className="agenda__item-title">{it.title}</span>
                    <span className="agenda__item-meta">
                      {it.scheduled && <span>⏱ {it.scheduled.split(" ")[0]}</span>}
                      {it.deadline && <span>⏰ {it.deadline.split(" ")[0]}</span>}
                      <span>{it.file}:{it.line}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}

        {!loading && items.length === 0 && (
          <div className="agenda__empty">尚未发现任何 TODO/NEXT/WAITING 项。</div>
        )}
      </div>
    </div>
  );
};

function stripTime(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function parseOrgDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}

function countActive(items: AgendaItem[]): number {
  return items.filter((it) => it.state !== "DONE" && it.state !== "CANCELLED").length;
}

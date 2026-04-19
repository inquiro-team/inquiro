import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useOrgStore } from "../store/useOrgStore.js";
import type { InboxItem, OrgNode } from "../../shared/types.js";
import "./Homepage.css";

type BarTone = "active" | "amber" | "neutral";

interface Bucket {
  name: string;
  items: InboxItem[];
  tone: BarTone;
}

export const Homepage: React.FC<{
  onOpenNode?: (id: string) => void;
}> = ({ onOpenNode }) => {
  const { snapshot, inbox, events, ingest, runIngest, refreshInbox } = useOrgStore();
  const inboxQueue = useOrgStore((s) => s.inboxQueue);
  const feeds = useOrgStore((s) => s.feeds);
  const docs = useOrgStore((s) => s.docs);
  const [docsOpen, setDocsOpen] = useState<"claude" | "readme" | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const [fadingBucket, setFadingBucket] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [dropBucket, setDropBucket] = useState<string>("drafts");
  const lastFinishedRef = useRef<number | null>(null);
  const docsCloseRef = useRef<HTMLButtonElement>(null);
  const docsHeadingId = "docs-dialog-heading";

  const buckets = useMemo<Bucket[]>(() => {
    const by = new Map<string, InboxItem[]>();
    inbox.forEach((item) => {
      const list = by.get(item.bucket) ?? [];
      list.push(item);
      by.set(item.bucket, list);
    });
    return Array.from(by.entries())
      .map<Bucket>(([name, items]) => ({
        name,
        items: items.slice().sort((a, b) => b.size - a.size),
        tone: items.some((i) => i.status === "new") ? "active" : "amber",
      }))
      .sort((a, b) => b.items.length - a.items.length);
  }, [inbox]);

  const todayNodes = useMemo<OrgNode[]>(() => {
    if (!snapshot) return [];
    const today = new Date().toISOString().slice(0, 10);
    return snapshot.nodes.filter((n) => n.date === today).slice(0, 12);
  }, [snapshot]);

  const header = useMemo(() => {
    const now = new Date();
    return { greeting: greetingFor(now), longDate: longDateFor(now) };
  }, []);

  useEffect(() => {
    if (!docsOpen) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    docsCloseRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDocsOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prevFocus?.focus?.();
    };
  }, [docsOpen]);

  useEffect(() => {
    const ts = ingest.lastFinishedAt;
    if (ts == null) return;
    if (lastFinishedRef.current === ts) return;
    lastFinishedRef.current = ts;
    const added = ingest.lastAdded;
    setToast(added > 0 ? `格完 · +${added} 节点` : "格完");
    const prog = ingest.progress;
    if (prog && prog.files.length > 0) {
      const firstFile = prog.files[0];
      const rel = firstFile ? firstFile.split("/")[1] : null;
      if (rel) {
        setFadingBucket(rel);
        window.setTimeout(() => setFadingBucket(null), 900);
      }
    }
    const h = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(h);
  }, [ingest.lastFinishedAt, ingest.lastAdded, ingest.progress]);

  const ingestBusy = Boolean(ingest.activeRunId);

  const totalInbox = inbox.length;
  const totalNodes = snapshot?.stats.totalNodes ?? 0;
  const totalEdges = snapshot?.stats.totalEdges ?? 0;
  const recentIngests = events.length;

  const toggleChecked = (id: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      setDropActive(true);
    }
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDropActive(false);
  };
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDropActive(false);
    const list = Array.from(e.dataTransfer.files ?? []);
    if (list.length === 0) return;
    try {
      const files = await Promise.all(
        list.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })),
      );
      const res = await window.inquiro.org.dropFiles({ bucket: dropBucket, files });
      setToast(res.copied > 0 ? `收到 · ${res.copied} 份落到 raw/${dropBucket}/` : "落地失败");
      void refreshInbox();
      window.setTimeout(() => setToast(null), 2600);
    } catch (err) {
      setToast("落地失败:" + (err as Error).message);
      window.setTimeout(() => setToast(null), 2800);
    }
  };

  return (
    <div
      className={"container" + (dropActive ? " container--drop-active" : "")}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="page-header">
        <div className="header-left">
          <h1 className="greeting">{header.greeting}</h1>
          <div className="date">{header.longDate}</div>
        </div>
        <div className="dropzone-hint">
          <span className="dropzone-hint__label">投入</span>
          <select
            className="dropzone-hint__select"
            value={dropBucket}
            onChange={(e) => setDropBucket(e.target.value)}
            aria-label="投递到哪个 raw 子目录"
          >
            <option value="drafts">drafts</option>
            <option value="clips">clips</option>
            <option value="plaud">plaud</option>
            <option value="researches">researches</option>
            <option value="repos">repos</option>
            <option value="repowiki">repowiki</option>
          </select>
        </div>
      </header>

      <div className="dashboard-columns">
        <div className="active-section">
          <div className="section-header">
            <h2>要格的</h2>
            <div className="section-line" />
            <div className="section-count">
              {totalInbox > 0 ? `${totalInbox} 项 · ${buckets.length} 堆` : "收件箱空"}
            </div>
          </div>

          {buckets.length === 0 ? (
            <EmptyMissions />
          ) : (
            <div className="missions">
              {buckets.map((b) => (
                <BucketCard
                  key={b.name}
                  bucket={b}
                  fading={fadingBucket === b.name}
                  disabled={ingestBusy}
                  onIngestOne={(rel) => void runIngest([rel])}
                  onIngestAll={() => void runIngest(b.items.map((i) => i.relPath))}
                />
              ))}
            </div>
          )}
        </div>

        <div className="deferred-column">
          <div className="section-header">
            <h2>今日生长</h2>
            <div className="section-line" />
            <div className="section-count">{todayNodes.length} 个节点</div>
          </div>

          {todayNodes.length === 0 ? (
            <div className="deferred-empty">今天还没有新节点。</div>
          ) : (
            <div className="deferred-list">
              {todayNodes.map((n) => (
                <DeferredItem
                  key={n.id}
                  node={n}
                  checked={checked.has(n.id)}
                  onToggle={() => toggleChecked(n.id)}
                  onOpen={() => onOpenNode?.(n.id)}
                />
              ))}
            </div>
          )}

          {snapshot && snapshot.stats.islandIds.length > 0 && (
            <div className="deferred-archive">
              <div className="archive-toggle">
                <span>孤岛</span>
                <span className="archive-count">{snapshot.stats.islandIds.length}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="peripheral-strip">
        <div className="peripheral-card">
          <div className="peripheral-head">
            <span className="peripheral-title">ingest 队列</span>
            <span className="peripheral-count">{inboxQueue.length}</span>
          </div>
          {inboxQueue.length === 0 ? (
            <div className="peripheral-empty">inbox.org 空</div>
          ) : (
            <ul className="peripheral-list">
              {inboxQueue.slice(0, 6).map((q) => (
                <li key={q.line} className={`peripheral-item queue-${q.state.toLowerCase()}`}>
                  <span className="queue-state">{q.state}</span>
                  <span className="queue-title" title={q.source ?? ""}>{q.title}</span>
                </li>
              ))}
              {inboxQueue.length > 6 && (
                <li className="peripheral-more">+ {inboxQueue.length - 6}</li>
              )}
            </ul>
          )}
        </div>

        <div className="peripheral-card">
          <div className="peripheral-head">
            <span className="peripheral-title">订阅源</span>
            <span className="peripheral-count">{feeds.length}</span>
          </div>
          {feeds.length === 0 ? (
            <div className="peripheral-empty">elfeed.org 空</div>
          ) : (
            <ul className="peripheral-list">
              {feeds.slice(0, 6).map((f) => (
                <li key={f.line} className="peripheral-item feed-item">
                  <span className="feed-section">{f.subsection || f.section}</span>
                  <a className="feed-url" href={f.url} target="_blank" rel="noreferrer" title={f.url}>
                    {prettyFeedUrl(f.url)}
                  </a>
                </li>
              ))}
              {feeds.length > 6 && (
                <li className="peripheral-more">+ {feeds.length - 6}</li>
              )}
            </ul>
          )}
        </div>

        <div className="peripheral-card">
          <div className="peripheral-head">
            <span className="peripheral-title">项目文档</span>
          </div>
          <div className="peripheral-docs">
            <button
              className="doc-link"
              disabled={!docs.claudeMd}
              onClick={() => setDocsOpen("claude")}
            >
              CLAUDE.md
            </button>
            <button
              className="doc-link"
              disabled={!docs.readme}
              onClick={() => setDocsOpen("readme")}
            >
              README.md
            </button>
          </div>
        </div>
      </section>

      <footer className="page-footer">
        <div className="footer-stats">
          <Stat num={totalNodes} label="节点" />
          <Stat num={totalEdges} label="交叉引用" />
          <Stat num={recentIngests} label="近两周 ingest" />
          {snapshot && snapshot.stats.totalIndexedIds > totalNodes && (
            <Stat num={snapshot.stats.totalIndexedIds} label="索引 ID" />
          )}
        </div>
      </footer>

      {docsOpen && (
        <div
          className="docs-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby={docsHeadingId}
          onClick={() => setDocsOpen(null)}
        >
          <div className="docs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="docs-modal-head">
              <span id={docsHeadingId}>{docsOpen === "claude" ? "CLAUDE.md" : "README.md"}</span>
              <button
                ref={docsCloseRef}
                className="docs-close"
                onClick={() => setDocsOpen(null)}
                aria-label="关闭文档"
              >
                关闭
              </button>
            </div>
            <div className="docs-modal-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {docsOpen === "claude" ? (docs.claudeMd ?? "") : (docs.readme ?? "")}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast-dot" />
          {toast}
        </div>
      )}
    </div>
  );
};

// ─── subcomponents ───────────────────────────────────────────────

const BucketCard: React.FC<{
  bucket: Bucket;
  fading: boolean;
  disabled: boolean;
  onIngestOne: (relPath: string) => void;
  onIngestAll: () => void;
}> = ({ bucket, fading, disabled, onIngestOne, onIngestAll }) => {
  const barClass =
    bucket.tone === "active"
      ? "has-active-bar"
      : bucket.tone === "amber"
        ? "has-amber-bar"
        : "has-neutral-bar";
  return (
    <article className={`mission-card ${barClass}${fading ? " fading" : ""}`}>
      <div className="mission-top">
        <span className="mission-name">{bucket.name}</span>
        <span className={`mission-tag ${bucket.tone === "active" ? "active" : "cooling"}`}>
          {bucket.items.length}
        </span>
      </div>
      <div className="mission-summary">待格的原材料</div>
      <div className="mission-pages">
        {bucket.items.slice(0, 8).map((item) => (
          <div key={item.relPath} className="page-chip">
            <span className="chip-favicon" aria-hidden>◦</span>
            <span className="chip-text">{prettyName(item.relPath)}</span>
            <span className="chip-meta">{fmtSize(item.size)}</span>
            <div className="chip-actions">
              <button
                className="chip-action chip-close"
                disabled={disabled}
                onClick={() => onIngestOne(item.relPath)}
                title="格它"
                aria-label="格它"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
              </button>
            </div>
          </div>
        ))}
        {bucket.items.length > 8 && (
          <div className="page-chip-overflow">+ {bucket.items.length - 8} 个更多</div>
        )}
      </div>
      <div className="actions">
        <button className="action-btn close-tabs" disabled={disabled} onClick={onIngestAll}>
          格完这堆 ({bucket.items.length})
        </button>
      </div>
    </article>
  );
};

const DeferredItem: React.FC<{
  node: OrgNode;
  checked: boolean;
  onToggle: () => void;
  onOpen: () => void;
}> = ({ node, checked, onToggle, onOpen }) => (
  <div className={`deferred-item${checked ? " checked" : ""}`}>
    <input
      type="checkbox"
      className="deferred-checkbox"
      checked={checked}
      onChange={onToggle}
    />
    <div className="deferred-info">
      <button className="deferred-title" onClick={onOpen} type="button">
        {node.title}
      </button>
      <div className="deferred-meta">
        <span>{node.kind}</span>
        {node.confidence && <span>· {node.confidence}</span>}
        {node.xrefs.length > 0 && <span>· {node.xrefs.length} 条引用</span>}
      </div>
    </div>
  </div>
);

const Stat: React.FC<{ num: number; label: string }> = ({ num, label }) => (
  <div className="stat">
    <div className="stat-num">{num}</div>
    <div className="stat-label">{label}</div>
  </div>
);

const EmptyMissions: React.FC = () => (
  <div className="missions-empty-state">
    <div className="empty-checkmark" aria-hidden>
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
      </svg>
    </div>
    <div className="empty-title">收件箱空了。</div>
    <div className="empty-subtitle">
      把 Plaud 录音、剪藏、草稿扔到 ~/org/raw/,它会自动浮上来。
    </div>
  </div>
);

// ─── helpers ─────────────────────────────────────────────────────

function greetingFor(d: Date): string {
  const h = d.getHours();
  if (h < 5) return "还没睡";
  if (h < 11) return "早安";
  if (h < 14) return "午安";
  if (h < 18) return "下午好";
  if (h < 23) return "晚安";
  return "夜深了";
}

function longDateFor(d: Date): string {
  const weekday = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 周${weekday}`;
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

function prettyName(rel: string): string {
  const name = rel.split("/").pop() ?? rel;
  return name
    .replace(/^\d{8}T\d{6}--/, "")
    .replace(/__\w+\.(org|md|txt)$/, "")
    .replace(/\.(org|md|txt)$/, "")
    .replace(/-/g, " ");
}

function prettyFeedUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
    return last ? `${host} · ${last.slice(0, 32)}` : host;
  } catch {
    return url.slice(0, 48);
  }
}

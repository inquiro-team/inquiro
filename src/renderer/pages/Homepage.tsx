import React, { useMemo } from "react";
import { Card } from "../components/Card.js";
import { KindBadge, ConfidenceBadge, CitationCount } from "../components/Badges.js";
import { WatercolorHorizon, WatercolorBloom } from "../components/Watercolor.js";
import { useOrgStore } from "../store/useOrgStore.js";
import type { InboxItem, OrgNode } from "../../shared/types.js";
import "./Homepage.css";

export const Homepage: React.FC<{ onOpenNode: (id: string) => void }> = ({ onOpenNode }) => {
  const { snapshot, inbox, events, claude, ingest, runIngest } = useOrgStore();

  const todayNodes = useMemo(() => {
    if (!snapshot) return [] as OrgNode[];
    const today = new Date().toISOString().slice(0, 10);
    return snapshot.nodes
      .filter((n) => n.date === today)
      .slice(0, 8);
  }, [snapshot]);

  const topCited = useMemo(() => {
    if (!snapshot) return [] as Array<OrgNode & { inDegree: number }>;
    return snapshot.stats.topCited
      .slice(0, 5)
      .map(({ id, inDegree }) => {
        const node = snapshot.nodes.find((n) => n.id === id);
        return node ? { ...node, inDegree } : null;
      })
      .filter((x): x is OrgNode & { inDegree: number } => Boolean(x));
  }, [snapshot]);

  const islands = useMemo(() => {
    if (!snapshot) return [] as OrgNode[];
    return snapshot.stats.islandIds
      .slice(0, 6)
      .map((id) => snapshot.nodes.find((n) => n.id === id))
      .filter((x): x is OrgNode => Boolean(x));
  }, [snapshot]);

  const claudeReady = claude?.installed && !claude?.authError;

  return (
    <div className="home">
      {!claudeReady && <ClaudeBanner claude={claude} />}

      <header className="home__hero">
        <div className="home__hero-left">
          <span className="home__eyebrow">inquiro · {fmtDate(new Date())}</span>
          <h1 className="home__title">
            <span className="home__ge">格</span>物
            <span className="home__by">的今日仪表盘</span>
          </h1>
          <p className="home__blurb">
            {snapshot
              ? `${snapshot.stats.totalNodes} 个节点 · ${snapshot.stats.totalEdges} 条交叉引用 · ${events.length} 次 ingest (近两周)`
              : "正在加载你的知识库..."}
          </p>
        </div>
        <aside className="home__hero-right">
          <StatTile label="实体" value={snapshot?.stats.byKind.entity ?? 0} kind="entity" />
          <StatTile label="概念" value={snapshot?.stats.byKind.concept ?? 0} kind="concept" />
          <StatTile label="源摘要" value={snapshot?.stats.byKind.source ?? 0} kind="source" />
          <StatTile label="分析" value={snapshot?.stats.byKind.analysis ?? 0} kind="analysis" />
        </aside>
      </header>

      <div className="home__grid">
        <Card
          eyebrow="今日生长"
          title="图谱新增的节点"
          meta={snapshot ? `${todayNodes.length} 项` : ""}
          tone="warm"
        >
          {todayNodes.length === 0 ? (
            <EmptyState
              glyph="✶"
              text="今天还没有新节点。"
              hint="从右边的 ingest inbox 拉一条进来,看它在图谱上长出新的连线。"
            />
          ) : (
            <ul className="node-list">
              {todayNodes.map((n) => (
                <NodeRow key={n.id} node={n} onClick={() => onOpenNode(n.id)} />
              ))}
            </ul>
          )}
        </Card>

        <Card
          eyebrow="ingest inbox"
          title="待消化的原材料"
          meta={`${inbox.length} 项`}
          footer={
            inbox.length > 0 && (
              <button
                className="btn btn--ember"
                disabled={!claudeReady || Boolean(ingest.activeRunId)}
                onClick={() => {
                  const first = inbox[0];
                  if (first) void runIngest([first.relPath]);
                }}
              >
                {ingest.activeRunId ? "agent 正在格物..." : "格下一条"}
              </button>
            )
          }
        >
          {inbox.length === 0 ? (
            <EmptyState
              glyph="✓"
              text="收件箱空了。"
              hint="把 Plaud 录音、剪藏、草稿扔到 ~/org/raw/ 任意子目录,它会自动浮上来。"
            />
          ) : (
            <ul className="inbox-list">
              {inbox.slice(0, 6).map((item) => (
                <InboxRow
                  key={item.relPath}
                  item={item}
                  disabled={!claudeReady || Boolean(ingest.activeRunId)}
                  onIngest={() => void runIngest([item.relPath])}
                />
              ))}
            </ul>
          )}
        </Card>

        <Card
          eyebrow="引力"
          title="本周被引用最多"
          meta={`${topCited.length} 项`}
        >
          {topCited.length === 0 ? (
            <EmptyState glyph="↯" text="还没有足够的交叉引用。" />
          ) : (
            <ol className="cited-list">
              {topCited.map((n) => (
                <li key={n.id}>
                  <button className="cited-row" onClick={() => onOpenNode(n.id)}>
                    <span className="cited-row__title">{n.title}</span>
                    <span className="cited-row__inDegree">
                      <CitationCount n={n.inDegree} />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card
          eyebrow="孤岛"
          title="零连线的节点"
          meta={`${snapshot?.stats.islandIds.length ?? 0} 项`}
        >
          {islands.length === 0 ? (
            <EmptyState glyph="○" text="没有孤岛,图谱彼此连通。" />
          ) : (
            <ul className="islands">
              {islands.map((n) => (
                <li key={n.id}>
                  <button className="island-row" onClick={() => onOpenNode(n.id)}>
                    <KindBadge kind={n.kind} />
                    <span className="island-row__title">{n.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="home__events">
        <div className="home__events-head">
          <h2 className="home__events-title">最近的 ingest 事件</h2>
          <WatercolorHorizon className="home__events-horizon" />
        </div>
        {events.length === 0 ? (
          <EmptyState glyph="∅" text="没有 ingest 日志。" />
        ) : (
          <ul className="events">
            {events.slice(0, 8).map((e, i) => (
              <li key={`${e.date}-${i}`} className="events__row">
                <time className="events__date">{e.date}</time>
                <span className="events__title">{e.title}</span>
                <span className="events__delta">
                  {e.added > 0 && <em className="events__add">+{e.added}</em>}
                  {e.modified > 0 && <em className="events__mod">~{e.modified}</em>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

// ── subcomponents ──────────────────────────────────────────────────────────

const ClaudeBanner: React.FC<{ claude: ReturnType<typeof useOrgStore.getState>["claude"] }> = ({
  claude,
}) => {
  const msg = !claude
    ? "正在检测 claude CLI..."
    : !claude.installed
      ? "未检测到 claude CLI。请先安装:npm i -g @anthropic-ai/claude-code"
      : claude.authError
        ? `claude 已装但未登录。运行 claude login。(${claude.authError.slice(0, 100)})`
        : "";
  return (
    <div className="claude-banner" role="alert">
      <span className="claude-banner__dot" />
      {msg}
    </div>
  );
};

const StatTile: React.FC<{ label: string; value: number; kind: string }> = ({ label, value, kind }) => (
  <div className={`stat stat--${kind}`}>
    <span className="stat__value">{value}</span>
    <span className="stat__label">{label}</span>
  </div>
);

const NodeRow: React.FC<{ node: OrgNode; onClick: () => void }> = ({ node, onClick }) => (
  <li>
    <button className="node-row" onClick={onClick}>
      <div className="node-row__head">
        <KindBadge kind={node.kind} />
        {node.confidence && <ConfidenceBadge confidence={node.confidence} />}
        <span className="node-row__title">{node.title}</span>
      </div>
      <p className="node-row__preview">{node.preview}</p>
    </button>
  </li>
);

const InboxRow: React.FC<{
  item: InboxItem;
  disabled: boolean;
  onIngest: () => void;
}> = ({ item, disabled, onIngest }) => (
  <li className="inbox-row">
    <div className="inbox-row__body">
      <span className="inbox-row__bucket">{item.bucket}</span>
      <span className="inbox-row__name">{prettyName(item.relPath)}</span>
      <span className="inbox-row__size">{fmtSize(item.size)}</span>
    </div>
    <button className="btn btn--ghost btn--sm" disabled={disabled} onClick={onIngest}>
      格它
    </button>
  </li>
);

const EmptyState: React.FC<{ glyph: string; text: string; hint?: string }> = ({
  glyph: _glyph,
  text,
  hint,
}) => (
  <div className="empty">
    <WatercolorBloom />
    <span className="empty__text">{text}</span>
    {hint && <span className="empty__hint">{hint}</span>}
  </div>
);

// ── helpers ────────────────────────────────────────────────────────────────

function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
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

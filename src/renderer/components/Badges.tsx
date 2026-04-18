import React from "react";
import type { Confidence, NodeKind } from "../../shared/types.js";
import "./Badges.css";

/* Single-source-of-truth for confidence + kind presentation.
 * Do NOT switch on confidence or kind elsewhere. Go through these. */

const KIND_LABELS: Record<NodeKind, { label: string; glyph: string }> = {
  entity: { label: "实体", glyph: "◆" },
  concept: { label: "概念", glyph: "◇" },
  source: { label: "源摘要", glyph: "§" },
  analysis: { label: "分析", glyph: "∫" },
};

export const KindBadge: React.FC<{ kind: NodeKind }> = ({ kind }) => {
  const { label, glyph } = KIND_LABELS[kind];
  return (
    <span className={`badge badge--kind badge--kind-${kind}`} aria-label={label}>
      <span className="badge__glyph">{glyph}</span>
      {label}
    </span>
  );
};

export const ConfidenceBadge: React.FC<{ confidence: Confidence }> = ({ confidence }) => (
  <span className={`badge badge--conf badge--conf-${confidence.toLowerCase()}`}>
    {confidence}
  </span>
);

export const CitationCount: React.FC<{ n: number }> = ({ n }) => (
  <span className="badge badge--count" title={`${n} 次被引用`}>
    <span className="badge__arrow">↩</span>
    {n}
  </span>
);

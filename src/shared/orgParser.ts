import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type {
  Confidence,
  NodeKind,
  OrgEdge,
  OrgNode,
  OrgSnapshot,
  SourceRef,
} from "./types.js";

// -- Minimal org parser -------------------------------------------------------
// Only extracts what the graph + editor need. NOT a general-purpose org parser.
// Tolerance > completeness: a single malformed file must never crash the app.
//
// Recognized surface:
//   * First-level heading (ignored, skeleton)
//   ** Title  :tag:                     <- node heading (one per node)
//      :PROPERTIES:
//      :ID: 20260408T035306
//      :DATE: [2026-04-08]
//      :SOURCES: raw/... , raw/...
//      :END:
//      Body paragraphs, possibly with [[id:...][label]] xrefs
//      and [source: path § section | HIGH|MED|LOW] inline annotations.
//

const KIND_BY_FILE: Record<string, NodeKind> = {
  "entities.org": "entity",
  "concepts.org": "concept",
  "sources.org": "source",
  "analyses.org": "analysis",
};

const ID_RE = /^:ID:\s+(\S+)/;
const DATE_RE = /^:DATE:\s+\[([0-9-]+)/;
const SOURCES_RE = /^:SOURCES:\s+(.+)$/;
const HEADING_RE = /^(\*{2,})\s+(.+?)(?:\s+(:[\w:]+:))?\s*$/;
const XREF_RE = /\[\[id:([0-9A-Za-z-]+)\](?:\[([^\]]*)\])?\]/g;
const SOURCE_INLINE_RE = /\[source:\s*([^|\]]+?)\s*\|\s*(HIGH|MED|LOW)\s*\]/g;

export interface ParseResult {
  nodes: OrgNode[];
  errors: Array<{ file: string; line: number; message: string }>;
}

export function parseOrgFile(file: string): ParseResult {
  const errors: ParseResult["errors"] = [];
  let content: string;
  try {
    content = readFileSync(file, "utf-8");
  } catch (e) {
    errors.push({
      file,
      line: 0,
      message: `read failed: ${(e as Error).message}`,
    });
    return { nodes: [], errors };
  }

  const name = basename(file);
  const kind: NodeKind = KIND_BY_FILE[name] ?? "concept";
  const lines = content.split("\n");

  const nodes: OrgNode[] = [];
  let current: Partial<OrgNode> | null = null;
  let bodyBuf: string[] = [];
  let inProps = false;

  const commit = () => {
    if (!current || !current.id || !current.title) {
      current = null;
      bodyBuf = [];
      return;
    }
    const rawBody = bodyBuf.join("\n").trimEnd();
    const xrefs = new Set<string>();
    let m: RegExpExecArray | null;
    XREF_RE.lastIndex = 0;
    while ((m = XREF_RE.exec(rawBody))) xrefs.add(m[1]);

    const sourceInlines: SourceRef[] = [];
    SOURCE_INLINE_RE.lastIndex = 0;
    while ((m = SOURCE_INLINE_RE.exec(rawBody))) {
      const [, pathSection, conf] = m;
      const [path, section] = pathSection.split("§").map((s) => s.trim());
      sourceInlines.push({
        path,
        section,
        confidence: conf as Confidence,
      });
    }
    const confidence: Confidence | undefined = sourceInlines.find((s) => s.confidence)?.confidence;

    nodes.push({
      id: current.id,
      title: current.title,
      kind,
      file,
      line: current.line ?? 0,
      date: current.date,
      confidence,
      sources: current.sources ?? sourceInlines,
      preview: excerpt(rawBody),
      rawBody,
      xrefs: Array.from(xrefs),
    });
    current = null;
    bodyBuf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    const headingMatch = HEADING_RE.exec(line);
    // Only second-level (** ) counts as a node; first-level (* ) is a category divider.
    if (headingMatch && headingMatch[1].length === 2) {
      commit();
      current = {
        title: headingMatch[2].trim(),
        line: lineNo,
        sources: [],
      };
      inProps = false;
      continue;
    }

    if (!current) continue;

    if (line.trim() === ":PROPERTIES:") {
      inProps = true;
      continue;
    }
    if (line.trim() === ":END:") {
      inProps = false;
      continue;
    }

    if (inProps) {
      try {
        const idMatch = ID_RE.exec(line.trim());
        if (idMatch) {
          current.id = idMatch[1];
          continue;
        }
        const dateMatch = DATE_RE.exec(line.trim());
        if (dateMatch) {
          current.date = dateMatch[1];
          continue;
        }
        const srcMatch = SOURCES_RE.exec(line.trim());
        if (srcMatch) {
          current.sources = srcMatch[1]
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map<SourceRef>((path) => ({ path, confidence: "MED" as const }));
          continue;
        }
      } catch (e) {
        errors.push({
          file,
          line: lineNo,
          message: `property parse failed: ${(e as Error).message}`,
        });
      }
      continue;
    }

    bodyBuf.push(line);
  }
  commit();

  return { nodes, errors };
}

export function buildSnapshot(orgRoot: string, files: string[]): OrgSnapshot {
  const all: OrgNode[] = [];
  for (const f of files) {
    const r = parseOrgFile(f);
    all.push(...r.nodes);
    if (r.errors.length) {
      // eslint-disable-next-line no-console
      console.warn(`[orgParser] ${f}: ${r.errors.length} parse warning(s)`);
    }
  }

  // Build edges from xrefs.
  const nodeIds = new Set(all.map((n) => n.id));
  const edges: OrgEdge[] = [];
  for (const n of all) {
    for (const x of n.xrefs) {
      if (nodeIds.has(x)) edges.push({ from: n.id, to: x, kind: "xref" });
    }
  }

  // Indegree for top-cited.
  const indeg = new Map<string, number>();
  for (const e of edges) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  const topCited = Array.from(indeg.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, inDegree]) => ({ id, inDegree }));

  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const islandIds = all.filter((n) => (degree.get(n.id) ?? 0) === 0).map((n) => n.id);

  const byKind: OrgSnapshot["stats"]["byKind"] = {
    entity: 0,
    concept: 0,
    source: 0,
    analysis: 0,
  };
  for (const n of all) byKind[n.kind]++;

  return {
    version: Date.now(),
    orgRoot,
    nodes: all,
    edges,
    stats: {
      totalNodes: all.length,
      totalEdges: edges.length,
      byKind,
      islandIds,
      topCited,
      totalIndexedIds: all.length,
    },
  };
}

function excerpt(body: string, max = 240): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return flat.slice(0, max - 1) + "…";
}

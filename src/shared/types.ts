// Core domain types shared between main, preload, and renderer.

export type Confidence = "HIGH" | "MED" | "LOW";

export type NodeKind = "entity" | "concept" | "source" | "analysis";

export interface SourceRef {
  path: string;
  section?: string;
  confidence: Confidence;
}

/**
 * A parsed org heading with org-id that becomes a node in the graph.
 * Corresponds to `** Title :tag:` + `:PROPERTIES: :ID: ...:END:` blocks
 * inside ~/org/{entities,concepts,sources,analyses}.org.
 */
export interface OrgNode {
  id: string;
  title: string;
  kind: NodeKind;
  file: string;
  line: number;
  date?: string;
  confidence?: Confidence;
  sources: SourceRef[];
  /** Plain text body (stripped of org markup), truncated for preview. */
  preview: string;
  /** Full raw block text (used by the editor when opening this node). */
  rawBody: string;
  /** Outgoing cross-references: array of target node IDs. */
  xrefs: string[];
}

/** Directed edge in the knowledge graph. */
export interface OrgEdge {
  from: string;
  to: string;
  /** How we know: xref = `[[id:...]]`, source = node cites another node as SOURCE. */
  kind: "xref" | "source";
}

/**
 * Snapshot loaded once at app startup + on-demand refresh. The renderer
 * keeps this in Zustand; the main process owns the canonical parse.
 */
export interface OrgSnapshot {
  version: number;
  orgRoot: string;
  nodes: OrgNode[];
  edges: OrgEdge[];
  /** Aggregate stats rendered on the homepage. */
  stats: {
    totalNodes: number;
    totalEdges: number;
    byKind: Record<NodeKind, number>;
    islandIds: string[]; // degree == 0
    topCited: Array<{ id: string; inDegree: number }>;
  };
}

/** A file in raw/ that has not yet been ingested (or has drifted). */
export interface InboxItem {
  relPath: string;
  absPath: string;
  status: "new" | "updated";
  /** Bytes, for rough sort / display. */
  size: number;
  /** Guess of kind from path: plaud, drafts, clips, researches, etc. */
  bucket: string;
}

/** Recent ingest events parsed from summary.org "*** [date] ingest | ..." headings. */
export interface IngestEvent {
  date: string; // YYYY-MM-DD
  title: string;
  added: number; // +N
  modified: number; // ~M
  body: string;
}

/** Live status payload pushed from main to renderer during an ingest run. */
export interface IngestProgress {
  runId: string;
  phase: "queued" | "claude" | "lock" | "commit" | "done" | "error";
  files: string[];
  stdoutChunk?: string;
  error?: string;
}

export interface ClaudeCheck {
  installed: boolean;
  version?: string;
  authError?: string;
}

/** IPC channel names — keep in one place so main + preload stay in sync. */
export const IPC = {
  ORG_LOAD: "inquiro:org:load",
  ORG_CHANGED: "inquiro:org:changed",
  ORG_WRITE: "inquiro:org:write",
  INBOX_SCAN: "inquiro:inbox:scan",
  INGEST_RUN: "inquiro:ingest:run",
  INGEST_STDOUT: "inquiro:ingest:stdout",
  INGEST_PROGRESS: "inquiro:ingest:progress",
  CLAUDE_CHECK: "inquiro:claude:check",
  SUMMARY_LOG: "inquiro:summary:log",
} as const;

/** Renderer-side API exposed by preload contextBridge. */
export interface InquiroAPI {
  org: {
    load: () => Promise<OrgSnapshot>;
    write: (args: { file: string; nodeId: string; body: string }) => Promise<{ ok: boolean; backup?: string }>;
    onChanged: (handler: (files: string[]) => void) => () => void;
  };
  inbox: {
    scan: () => Promise<InboxItem[]>;
  };
  ingest: {
    run: (files: string[]) => Promise<{ runId: string }>;
    onStdout: (handler: (runId: string, chunk: string) => void) => () => void;
    onProgress: (handler: (p: IngestProgress) => void) => () => void;
  };
  claude: {
    check: () => Promise<ClaudeCheck>;
  };
  summary: {
    recent: (days?: number) => Promise<IngestEvent[]>;
  };
}

declare global {
  interface Window {
    inquiro: InquiroAPI;
  }
}

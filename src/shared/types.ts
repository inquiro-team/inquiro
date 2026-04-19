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
    /** Total IDs recorded in .orgids (superset of loaded nodes). */
    totalIndexedIds: number;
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

/** IPC channel names — keep in one place so main + preload stay in sync. */
export const IPC = {
  ORG_LOAD: "inquiro:org:load",
  ORG_CHANGED: "inquiro:org:changed",
  ORG_WRITE: "inquiro:org:write",
  ORG_PICK_ROOT: "inquiro:org:pickRoot",
  ORG_CREATE_VAULT: "inquiro:org:createVault",
  ORG_DROP_FILES: "inquiro:org:dropFiles",
  INBOX_SCAN: "inquiro:inbox:scan",
  INGEST_RUN: "inquiro:ingest:run",
  INGEST_STDOUT: "inquiro:ingest:stdout",
  INGEST_PROGRESS: "inquiro:ingest:progress",
  SUMMARY_LOG: "inquiro:summary:log",
  EXEC_RUN: "inquiro:exec:run",
  AGENDA_SCAN: "inquiro:agenda:scan",
  CHAT_ASK: "inquiro:chat:ask",
  CHAT_STREAM: "inquiro:chat:stream",
  CHAT_ABORT: "inquiro:chat:abort",
  JOURNAL_SCAN: "inquiro:journal:scan",
  INBOX_QUEUE_SCAN: "inquiro:inboxQueue:scan",
  FEEDS_SCAN: "inquiro:feeds:scan",
  DOCS_LOAD: "inquiro:docs:load",
} as const;

/** A single turn in an ongoing chat — user message or assistant reply. */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  at: number;
}

/**
 * Streaming event emitted while claude is producing an answer.
 *  - "start"  marks the beginning of a new assistant turn
 *  - "chunk"  carries a piece of stdout text to append
 *  - "done"   claude exited 0, assistant turn is final
 *  - "error"  spawn failed or exit != 0
 */
export type ChatStreamEvent =
  | { askId: string; phase: "start" }
  | { askId: string; phase: "chunk"; text: string }
  | { askId: string; phase: "done" }
  | { askId: string; phase: "error"; error: string };

/** Renderer-side API exposed by preload contextBridge. */
export interface InquiroAPI {
  org: {
    load: () => Promise<OrgSnapshot>;
    write: (args: {
      file: string;
      nodeId: string;
      blocks: unknown[];
    }) => Promise<{ ok: boolean; backup?: string; reason?: string }>;
    onChanged: (handler: (files: string[]) => void) => () => void;
    pickRoot: () => Promise<string | null>;
    createVault: (path: string) => Promise<{ ok: boolean; reason?: string }>;
    dropFiles: (args: {
      bucket: string;
      files: Array<{ name: string; data: ArrayBuffer }>;
    }) => Promise<{ copied: number; paths: string[] }>;
  };
  inbox: {
    scan: () => Promise<InboxItem[]>;
  };
  ingest: {
    run: (files: string[]) => Promise<{ runId: string }>;
    onStdout: (handler: (runId: string, chunk: string) => void) => () => void;
    onProgress: (handler: (p: IngestProgress) => void) => () => void;
  };
  summary: {
    recent: (days?: number) => Promise<IngestEvent[]>;
  };
  exec: {
    run: (args: { lang: string; code: string }) => Promise<ExecResult>;
  };
  agenda: {
    scan: () => Promise<AgendaItem[]>;
  };
  chat: {
    ask: (args: { askId: string; history: ChatTurn[]; question: string }) => Promise<void>;
    abort: (askId: string) => Promise<void>;
    onStream: (handler: (e: ChatStreamEvent) => void) => () => void;
  };
  journal: {
    scan: () => Promise<JournalEntryDTO[]>;
  };
  inboxQueue: {
    scan: () => Promise<InboxQueueDTO[]>;
  };
  feeds: {
    scan: () => Promise<FeedDTO[]>;
  };
  docs: {
    load: () => Promise<DocsPayloadDTO>;
  };
}

export interface JournalEntryDTO {
  timestamp: string;
  sortKey: string;
  body: string;
  line: number;
}
export interface InboxQueueDTO {
  state: string;
  title: string;
  source?: string;
  captured?: string;
  closed?: string;
  line: number;
}
export interface FeedDTO {
  section: string;
  subsection?: string;
  url: string;
  tags: string[];
  line: number;
}
export interface DocsPayloadDTO {
  claudeMd: string | null;
  readme: string | null;
}

/** Result of sandboxed code execution (from a NodeDetail code block). */
export interface ExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
}

/** A TODO/NEXT/WAITING/DONE entry extracted from any .org file. */
export interface AgendaItem {
  file: string;
  line: number;
  state: string;
  title: string;
  scheduled?: string;
  deadline?: string;
}

declare global {
  interface Window {
    inquiro: InquiroAPI;
  }
}

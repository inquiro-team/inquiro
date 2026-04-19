// Parsers for peripheral org files (journal/inbox/elfeed) and .orgids.
// Each parser is tolerant: malformed input returns an empty result rather
// than crashing the app.

export interface JournalEntry {
  /** Raw timestamp as written: "2026-04-09 Thu 23:42". */
  timestamp: string;
  /** ISO-ish prefix for sorting: YYYY-MM-DDTHH:MM. */
  sortKey: string;
  body: string;
  line: number;
}

export interface InboxQueueItem {
  state: "TODO" | "DONE" | "CANCELLED" | "NEXT" | "WAITING" | "HOLD" | string;
  title: string;
  source?: string;
  captured?: string;
  closed?: string;
  line: number;
}

export interface FeedItem {
  section: string;
  subsection?: string;
  url: string;
  tags: string[];
  line: number;
}

const JOURNAL_TS_RE = /^\[(\d{4}-\d{2}-\d{2})\s+\S+\s+(\d{2}:\d{2})\]\s*$/;

export function parseJournal(text: string): JournalEntry[] {
  const lines = text.split("\n");
  const entries: JournalEntry[] = [];
  let current: JournalEntry | null = null;
  let buf: string[] = [];

  const commit = () => {
    if (current) {
      current.body = buf.join("\n").trim();
      entries.push(current);
    }
    current = null;
    buf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const m = JOURNAL_TS_RE.exec(lines[i]);
    if (m) {
      commit();
      const [, date, time] = m;
      current = {
        timestamp: lines[i].slice(1, -1).trim(),
        sortKey: `${date}T${time}`,
        body: "",
        line: i + 1,
      };
      continue;
    }
    if (current) buf.push(lines[i]);
  }
  commit();

  entries.sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1));
  return entries;
}

const INBOX_STATE_RE = /^\*+\s+(TODO|NEXT|WAITING|HOLD|DONE|CANCELLED)\s+(.+)$/;
const INBOX_SOURCE_RE = /^:SOURCE:\s+(.+)$/;
const INBOX_CAPTURED_RE = /^:CAPTURED:\s+(.+)$/;
const INBOX_CLOSED_RE = /^CLOSED:\s+(.+)$/;

export function parseInboxQueue(text: string): InboxQueueItem[] {
  const lines = text.split("\n");
  const items: InboxQueueItem[] = [];
  let current: InboxQueueItem | null = null;
  let inProps = false;

  const commit = () => {
    if (current) items.push(current);
    current = null;
    inProps = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const head = INBOX_STATE_RE.exec(line);
    if (head) {
      commit();
      current = {
        state: head[1],
        title: head[2].replace(/^ingest:\s*/, "").trim(),
        line: i + 1,
      };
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
      const s = INBOX_SOURCE_RE.exec(line.trim());
      if (s) {
        current.source = s[1].trim();
        continue;
      }
      const c = INBOX_CAPTURED_RE.exec(line.trim());
      if (c) {
        current.captured = c[1].trim();
        continue;
      }
    } else {
      const cl = INBOX_CLOSED_RE.exec(line.trim());
      if (cl) current.closed = cl[1].trim();
    }
  }
  commit();
  return items;
}

const FEED_HEADING_RE = /^(\*+)\s+(.+?)(?:\s+(:[\w:]+:))?\s*$/;
const URL_RE = /^https?:\/\/\S+$/;

export function parseElfeed(text: string): FeedItem[] {
  const lines = text.split("\n");
  const items: FeedItem[] = [];
  let section = "";
  let subsection = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const h = FEED_HEADING_RE.exec(line);
    if (h) {
      const level = h[1].length;
      if (level === 2) {
        section = h[2].trim();
        subsection = "";
      } else if (level === 3) {
        const url = h[2].trim();
        const tags = h[3] ? h[3].slice(1, -1).split(":").filter(Boolean) : [];
        if (URL_RE.test(url)) {
          items.push({
            section,
            subsection: subsection || undefined,
            url,
            tags,
            line: i + 1,
          });
        } else {
          subsection = url;
        }
      }
      continue;
    }
    if (URL_RE.test(line)) {
      items.push({
        section,
        subsection: subsection || undefined,
        url: line,
        tags: [],
        line: i + 1,
      });
    }
  }
  return items;
}

/**
 * Parse the elisp s-expression .orgids file into a flat Set of known IDs.
 * Format: ((abs-file "id" "id" ...) (abs-file "id" ...))
 * We do not validate file paths — only harvest the quoted IDs.
 */
export function parseOrgIds(text: string): Set<string> {
  const ids = new Set<string>();
  const QUOTED = /"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = QUOTED.exec(text))) {
    const v = m[1];
    // Skip absolute paths — ID timestamps never contain "/".
    if (v.includes("/")) continue;
    ids.add(v);
  }
  return ids;
}

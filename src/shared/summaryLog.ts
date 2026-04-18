import { readFileSync } from "node:fs";
import type { IngestEvent } from "./types.js";

// Parse the `*** [YYYY-MM-DD Day] ingest | title | +N ~M` headings
// from ~/org/summary.org into a timeline of ingest events for the homepage
// "Today added" + "This week" cards.

const ENTRY_RE = /^\*{3}\s+\[(\d{4}-\d{2}-\d{2})[^\]]*\]\s+(\w+)\s+\|\s+(.+?)(?:\s+\|\s+\+(\d+)(?:\s+~(\d+))?)?\s*$/;

export function parseSummaryLog(file: string): IngestEvent[] {
  let content: string;
  try {
    content = readFileSync(file, "utf-8");
  } catch {
    return [];
  }

  const lines = content.split("\n");
  const events: IngestEvent[] = [];
  let current: IngestEvent | null = null;
  let bodyBuf: string[] = [];

  const flush = () => {
    if (current) {
      current.body = bodyBuf.join("\n").trim();
      events.push(current);
    }
    current = null;
    bodyBuf = [];
  };

  for (const line of lines) {
    const m = ENTRY_RE.exec(line);
    if (m) {
      flush();
      const [, date, , title, addedStr, modifiedStr] = m;
      current = {
        date,
        title: title.trim(),
        added: addedStr ? parseInt(addedStr, 10) : 0,
        modified: modifiedStr ? parseInt(modifiedStr, 10) : 0,
        body: "",
      };
      continue;
    }
    if (current) bodyBuf.push(line);
  }
  flush();

  // Newest first.
  events.sort((a, b) => (a.date < b.date ? 1 : -1));
  return events;
}

export function recentEvents(events: IngestEvent[], days = 7): IngestEvent[] {
  if (events.length === 0) return [];
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  return events.filter((e) => e.date >= cutoffStr);
}

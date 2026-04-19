import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  parseJournal,
  parseInboxQueue,
  parseElfeed,
  parseOrgIds,
  type JournalEntry,
  type InboxQueueItem,
  type FeedItem,
} from "@shared/auxParsers.js";

function readIfExists(path: string): string | null {
  if (!existsSync(path)) return null;
  try {
    return readFileSync(path, "utf-8");
  } catch {
    return null;
  }
}

export function scanJournal(orgRoot: string): JournalEntry[] {
  const text = readIfExists(join(orgRoot, "journal.org"));
  return text ? parseJournal(text) : [];
}

export function scanInboxQueue(orgRoot: string): InboxQueueItem[] {
  const text = readIfExists(join(orgRoot, "inbox.org"));
  return text ? parseInboxQueue(text) : [];
}

export function scanFeeds(orgRoot: string): FeedItem[] {
  const text = readIfExists(join(orgRoot, "elfeed.org"));
  return text ? parseElfeed(text) : [];
}

export interface DocsPayload {
  claudeMd: string | null;
  readme: string | null;
}

export function loadDocs(orgRoot: string): DocsPayload {
  return {
    claudeMd: readIfExists(join(orgRoot, "CLAUDE.md")),
    readme: readIfExists(join(orgRoot, "README.md")),
  };
}

export function loadKnownIds(orgRoot: string): Set<string> {
  const text = readIfExists(join(orgRoot, ".orgids"));
  return text ? parseOrgIds(text) : new Set();
}

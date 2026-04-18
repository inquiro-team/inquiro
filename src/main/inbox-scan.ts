import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, relative, basename } from "node:path";
import type { InboxItem } from "@shared/types.js";

const SUPPORTED = new Set([".org", ".md", ".txt"]);

interface LockFile {
  version: number;
  files: Record<string, { contentHash: string; ingestedAt: string }>;
}

/**
 * Scan orgRoot/raw/ recursively for files not yet ingested (or updated).
 * We read the canonical lock file that the ingest CLI maintains so the
 * GUI + CLI share truth.
 */
export function scanInbox(orgRoot: string): InboxItem[] {
  const rawDir = join(orgRoot, "raw");
  const lockPath = join(orgRoot, ".ingest-lock.json");

  let lock: LockFile = { version: 1, files: {} };
  try {
    lock = JSON.parse(readFileSync(lockPath, "utf-8"));
  } catch {
    // No lock yet — everything is "new".
  }

  const items: InboxItem[] = [];
  walk(rawDir, (absPath) => {
    const ext = absPath.slice(absPath.lastIndexOf("."));
    if (!SUPPORTED.has(ext)) return;
    const rel = relative(orgRoot, absPath);
    const st = statSync(absPath);

    const lockEntry = lock.files[rel];
    let status: InboxItem["status"] | "done";
    if (!lockEntry) {
      status = "new";
    } else {
      // We do not hash here — ingest CLI is the hash authority. If mtime
      // is newer than lock's ingestedAt, flag as updated.
      const ingested = new Date(lockEntry.ingestedAt).getTime();
      status = st.mtimeMs > ingested ? "updated" : "done";
    }
    if (status === "done") return;
    const bucket = rel.split("/")[1] ?? "raw";
    items.push({
      relPath: rel,
      absPath,
      status,
      size: st.size,
      bucket,
    });
  });

  // Newest first (most interesting to ingest).
  items.sort((a, b) => {
    try {
      const aM = statSync(a.absPath).mtimeMs;
      const bM = statSync(b.absPath).mtimeMs;
      return bM - aM;
    } catch {
      return 0;
    }
  });
  return items;
}

function walk(dir: string, visit: (path: string) => void): void {
  let entries: { name: string; isDirectory: () => boolean; isFile: () => boolean }[] = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, visit);
    else if (e.isFile()) visit(full);
  }
}

/** Display title for a file — uses org #+TITLE or the filename's human part. */
export function displayTitle(relPath: string, orgRoot: string): string {
  try {
    const abs = join(orgRoot, relPath);
    const head = readFileSync(abs, "utf-8").slice(0, 500);
    const m = /^#\+title:\s*(.+)$/im.exec(head);
    if (m) return m[1].trim();
  } catch {
    // fall through
  }
  // Fallback: strip denote-style timestamp prefix.
  const name = basename(relPath).replace(/\.[^.]+$/, "");
  return name.replace(/^\d{8}T\d{6}--/, "").replace(/__[^-_]+$/, "").replace(/-/g, " ");
}

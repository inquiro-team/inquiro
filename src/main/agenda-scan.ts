import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AgendaItem } from "@shared/types.js";

const TODO_KEYWORDS = ["TODO", "NEXT", "WAITING", "HOLD", "DONE", "CANCELLED"];
const STATE_RE = new RegExp(`^(\\*+)\\s+(${TODO_KEYWORDS.join("|")})\\s+(.+)$`);
const SCHEDULED_RE = /SCHEDULED:\s*<([^>]+)>/;
const DEADLINE_RE = /DEADLINE:\s*<([^>]+)>/;

/** Scan all .org files at the top level of orgRoot and collect TODO items. */
export function scanAgenda(orgRoot: string): AgendaItem[] {
  const out: AgendaItem[] = [];
  let entries: string[] = [];
  try {
    entries = readdirSync(orgRoot).filter(
      (n) => n.endsWith(".org") && n !== "inbox.org",
    );
  } catch {
    return out;
  }
  for (const name of entries) {
    const abs = join(orgRoot, name);
    try {
      const st = statSync(abs);
      if (!st.isFile()) continue;
    } catch {
      continue;
    }
    let text = "";
    try {
      text = readFileSync(abs, "utf-8");
    } catch {
      continue;
    }
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = STATE_RE.exec(lines[i]);
      if (!m) continue;
      const state = m[2];
      const title = m[3].replace(/\s+:[a-zA-Z0-9_:@-]+:\s*$/, "").trim();
      const lookAhead = lines.slice(i + 1, i + 6).join("\n");
      const scheduled = SCHEDULED_RE.exec(lookAhead)?.[1];
      const deadline = DEADLINE_RE.exec(lookAhead)?.[1];
      out.push({
        file: name,
        line: i + 1,
        state,
        title,
        scheduled,
        deadline,
      });
    }
  }
  return out;
}

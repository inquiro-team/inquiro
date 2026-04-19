import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { parseOrgFile } from "./orgParser.js";
import type { OrgNode } from "./types.js";
import { blocksToOrg, orgToBlocks, type BNBlock, type BNInlineContent } from "./orgBlocks.js";

// Re-export the pure helpers so existing `import from "orgSerializer"` sites
// keep working. Node-only code (writeNodeBody) stays here.
export { blocksToOrg, orgToBlocks };
export type { BNBlock, BNInlineContent };

// -- Defensive file write ----------------------------------------------------

export interface WriteBackResult {
  ok: boolean;
  backup?: string;
  reason?: string;
}

export function writeNodeBody(
  file: string,
  nodeId: string,
  newBody: string,
): WriteBackResult {
  const content = readFileSync(file, "utf-8");
  const { nodes: before } = reparse(file);
  const target = before.find((n) => n.id === nodeId);
  if (!target) return { ok: false, reason: `node ${nodeId} not found in ${file}` };

  const lines = content.split("\n");
  const startIdx = findBodyStart(lines, target.line - 1);
  const endIdx = findNextHeading(lines, startIdx);

  const newLines = [
    ...lines.slice(0, startIdx),
    ...newBody.split("\n"),
    ...lines.slice(endIdx),
  ];
  const newContent = newLines.join("\n");

  const backup = `${file}.backup-${Date.now()}`;
  copyFileSync(file, backup);

  try {
    writeFileSync(file, newContent, "utf-8");
    const { nodes: after } = reparse(file);
    const survived = after.find((n) => n.id === nodeId);
    if (!survived) {
      copyFileSync(backup, file);
      return { ok: false, backup, reason: "node disappeared after write — reverted" };
    }
    if (after.length < before.length) {
      copyFileSync(backup, file);
      return { ok: false, backup, reason: "node count dropped after write — reverted" };
    }
    return { ok: true, backup };
  } catch (e) {
    copyFileSync(backup, file);
    return { ok: false, backup, reason: `write threw: ${(e as Error).message}` };
  }
}

function reparse(file: string): { nodes: OrgNode[] } {
  const r = parseOrgFile(file);
  return { nodes: r.nodes };
}

function findBodyStart(lines: string[], headingIdx: number): number {
  let i = headingIdx + 1;
  while (i < lines.length && lines[i].trim() === "") i++;
  if (lines[i]?.trim() === ":PROPERTIES:") {
    while (i < lines.length && lines[i].trim() !== ":END:") i++;
    i++;
  }
  return i;
}

function findNextHeading(lines: string[], from: number): number {
  for (let i = from; i < lines.length; i++) {
    if (/^\*{2,}\s+/.test(lines[i])) return i;
  }
  return lines.length;
}

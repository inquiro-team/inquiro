import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { parseOrgFile } from "./orgParser.js";
import type { OrgNode } from "./types.js";

// -- BlockNote JSON -> org syntax -------------------------------------------
// v0.1 supports the blocks Inquiro's own KnowledgeNode spec + BlockNote's
// starter kit produce. The write-back path is DEFENSIVE: we back up the
// file, write, re-parse, and revert on mismatch.

/** Minimal shape of BlockNote blocks we handle. */
export interface BNBlock {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: BNInlineContent[] | BNBlock[] | string;
  children?: BNBlock[];
}

export interface BNInlineContent {
  type: "text" | "link" | "knowledge-link";
  text?: string;
  href?: string;
  styles?: Record<string, boolean>;
  // knowledge-link attrs
  nodeId?: string;
  label?: string;
}

export function blocksToOrg(blocks: BNBlock[]): string {
  const lines: string[] = [];
  for (const b of blocks) walk(b, lines, 0);
  return lines.join("\n").trimEnd() + "\n";
}

function walk(block: BNBlock, out: string[], depth: number): void {
  switch (block.type) {
    case "heading": {
      const level = Math.min(6, Number(block.props?.level ?? 2));
      // Inside a node body, heading level 2 -> "** ", level 3 -> "*** ".
      const stars = "*".repeat(Math.max(2, level + 1));
      out.push(`${stars} ${inlineToOrg(block.content)}`);
      out.push("");
      break;
    }
    case "paragraph": {
      out.push(inlineToOrg(block.content));
      out.push("");
      break;
    }
    case "quote": {
      out.push("#+begin_quote");
      out.push(inlineToOrg(block.content));
      out.push("#+end_quote");
      out.push("");
      break;
    }
    case "codeBlock":
    case "code": {
      const lang = (block.props?.language as string) ?? "";
      out.push(`#+begin_src ${lang}`.trimEnd());
      out.push(rawText(block.content));
      out.push("#+end_src");
      out.push("");
      break;
    }
    case "bulletListItem":
    case "numberedListItem": {
      const bullet = block.type === "bulletListItem" ? "-" : "1.";
      out.push(`${"  ".repeat(depth)}${bullet} ${inlineToOrg(block.content)}`);
      if (block.children?.length) {
        for (const c of block.children) walk(c, out, depth + 1);
      }
      break;
    }
    case "knowledgeNode": {
      // Custom spec (KnowledgeNode) — rendered as bolded title line with
      // a [[id:...]] link so the semantics survive the roundtrip.
      const id = String(block.props?.nodeId ?? "");
      const title = String(block.props?.title ?? "");
      out.push(`- *[[id:${id}][${title}]]* `);
      break;
    }
    default:
      // Unknown block -> preserve raw text so nothing is silently dropped.
      out.push(inlineToOrg(block.content));
      out.push("");
  }
}

function inlineToOrg(content: BNBlock["content"]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c) => {
      if ((c as BNBlock).type && !(c as BNInlineContent).text) {
        // Nested block accidentally in inline position — best effort.
        return rawText(c as unknown as BNBlock["content"]);
      }
      const ic = c as BNInlineContent;
      if (ic.type === "link") return `[[${ic.href}][${ic.text ?? ic.href}]]`;
      if (ic.type === "knowledge-link") {
        return `[[id:${ic.nodeId}][${ic.label ?? ic.text ?? ic.nodeId}]]`;
      }
      let text = ic.text ?? "";
      if (ic.styles?.bold) text = `*${text}*`;
      if (ic.styles?.italic) text = `/${text}/`;
      if (ic.styles?.code) text = `=${text}=`;
      return text;
    })
    .join("");
}

function rawText(content: BNBlock["content"]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((c) => (c as BNInlineContent).text ?? "").join("");
}

// -- Defensive file write ----------------------------------------------------

export interface WriteBackResult {
  ok: boolean;
  backup?: string;
  reason?: string;
}

/**
 * Replace a single node's body inside an org file. The node is identified
 * by its :ID: — we re-parse after writing to verify the node is still there.
 * If anything looks wrong, we revert from backup.
 */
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
  // The target's body spans from the line after :END: of its PROPERTIES block
  // to the line before the next heading (or EOF).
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
  // Walk past a :PROPERTIES: ... :END: block if present.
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

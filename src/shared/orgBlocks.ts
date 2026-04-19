// Pure (browser-safe) org ↔ BlockNote JSON conversion.
// No Node APIs here so the renderer can import directly.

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
  nodeId?: string;
  label?: string;
}

// -- BlockNote JSON -> org ----------------------------------------------------

export function blocksToOrg(blocks: BNBlock[]): string {
  const lines: string[] = [];
  for (const b of blocks) walk(b, lines, 0);
  return lines.join("\n").trimEnd() + "\n";
}

function walk(block: BNBlock, out: string[], depth: number): void {
  switch (block.type) {
    case "heading": {
      const level = Math.min(6, Number(block.props?.level ?? 2));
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
      const id = String(block.props?.nodeId ?? "");
      const title = String(block.props?.title ?? "");
      out.push(`- *[[id:${id}][${title}]]* `);
      break;
    }
    default:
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

// -- org -> BlockNote JSON ---------------------------------------------------

export function orgToBlocks(body: string): BNBlock[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const out: BNBlock[] = [];
  let i = 0;

  const flushParagraph = (buf: string[]): void => {
    if (buf.length === 0) return;
    out.push({
      type: "paragraph",
      content: parseInline(buf.join(" ").replace(/\s+/g, " ").trim()),
    });
  };

  let paraBuf: string[] = [];

  while (i < lines.length) {
    const ln = lines[i];
    const trimmed = ln.trim();

    if (trimmed === "") {
      flushParagraph(paraBuf);
      paraBuf = [];
      i++;
      continue;
    }

    const h = /^(\*{2,6})\s+(.*)$/.exec(trimmed);
    if (h) {
      flushParagraph(paraBuf);
      paraBuf = [];
      const level = Math.max(2, Math.min(6, h[1].length)) - 1;
      out.push({
        type: "heading",
        props: { level },
        content: parseInline(h[2]),
      });
      i++;
      continue;
    }

    if (/^#\+begin_quote\s*$/i.test(trimmed)) {
      flushParagraph(paraBuf);
      paraBuf = [];
      const inner: string[] = [];
      i++;
      while (i < lines.length && !/^#\+end_quote\s*$/i.test(lines[i].trim())) {
        inner.push(lines[i]);
        i++;
      }
      i++;
      out.push({
        type: "quote",
        content: parseInline(inner.join(" ").trim()),
      });
      continue;
    }

    const src = /^#\+begin_src\s*(\S*)\s*$/i.exec(trimmed);
    if (src) {
      flushParagraph(paraBuf);
      paraBuf = [];
      const lang = src[1] ?? "";
      const inner: string[] = [];
      i++;
      while (i < lines.length && !/^#\+end_src\s*$/i.test(lines[i].trim())) {
        inner.push(lines[i]);
        i++;
      }
      i++;
      out.push({
        type: "codeBlock",
        props: { language: lang },
        content: [{ type: "text", text: inner.join("\n") }],
      });
      continue;
    }

    const bullet = /^(\s*)([-+*]|\d+\.)\s+(.*)$/.exec(ln);
    if (bullet) {
      flushParagraph(paraBuf);
      paraBuf = [];
      const isNumbered = /^\d+\./.test(bullet[2]);
      out.push({
        type: isNumbered ? "numberedListItem" : "bulletListItem",
        content: parseInline(bullet[3]),
      });
      i++;
      continue;
    }

    paraBuf.push(ln);
    i++;
  }
  flushParagraph(paraBuf);

  if (out.length === 0) {
    out.push({ type: "paragraph", content: [] });
  }
  return out;
}

function parseInline(text: string): BNInlineContent[] {
  const result: BNInlineContent[] = [];
  const re =
    /\[\[(?<href>[^\]]+)\](?:\[(?<label>[^\]]*)\])?\]|\*(?<bold>[^*\n]+)\*|\/(?<italic>[^/\n]+)\/|=(?<code>[^=\n]+)=/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIndex) {
      result.push({ type: "text", text: text.slice(lastIndex, m.index) });
    }
    const g = m.groups ?? {};
    if (g.href != null) {
      const href = g.href;
      const label = g.label ?? href;
      if (href.startsWith("id:")) {
        result.push({
          type: "knowledge-link",
          text: label,
          nodeId: href.slice(3),
          label,
        });
      } else {
        result.push({ type: "link", text: label, href });
      }
    } else if (g.bold != null) {
      result.push({ type: "text", text: g.bold, styles: { bold: true } });
    } else if (g.italic != null) {
      result.push({ type: "text", text: g.italic, styles: { italic: true } });
    } else if (g.code != null) {
      result.push({ type: "text", text: g.code, styles: { code: true } });
    }
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < text.length) {
    result.push({ type: "text", text: text.slice(lastIndex) });
  }
  return result;
}

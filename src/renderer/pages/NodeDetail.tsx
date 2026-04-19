import React, { useEffect, useMemo, useState } from "react";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import type { ExecResult, OrgNode } from "../../shared/types.js";
import { orgToBlocks, type BNBlock } from "../../shared/orgBlocks.js";
import "./NodeDetail.css";

type Mode = "rich" | "source";
const MODE_KEY = "inquiro:editor-mode";
const EXEC_OPT_IN_KEY = "inquiro:exec-opt-in";

interface SrcBlock {
  lang: string;
  code: string;
}

function extractSrcBlocks(body: string): SrcBlock[] {
  const lines = body.split("\n");
  const out: SrcBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const m = /^#\+begin_src\s*(\S*)\s*$/i.exec(lines[i].trim());
    if (!m) {
      i++;
      continue;
    }
    const lang = m[1] ?? "";
    const buf: string[] = [];
    i++;
    while (i < lines.length && !/^#\+end_src\s*$/i.test(lines[i].trim())) {
      buf.push(lines[i]);
      i++;
    }
    out.push({ lang, code: buf.join("\n") });
    i++;
  }
  return out;
}

export const NodeDetail: React.FC<{
  node: OrgNode;
  onBack: () => void;
}> = ({ node, onBack }) => {
  const [mode, setMode] = useState<Mode>(() => readMode());
  const [sourceDraft, setSourceDraft] = useState<string>(node.rawBody);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const initialBlocks = useMemo<BNBlock[]>(() => orgToBlocks(node.rawBody), [node.rawBody]);
  const editor = useCreateBlockNote({
    initialContent: initialBlocks as never,
  });

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode);
  }, [mode]);

  useEffect(() => {
    setSourceDraft(node.rawBody);
  }, [node.rawBody, node.id]);

  const onSaveRich = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const blocks = editor.document as unknown as BNBlock[];
      const res = await window.inquiro.org.write({
        file: node.file,
        nodeId: node.id,
        blocks,
      });
      if (res.ok) {
        setSavedAt(Date.now());
      } else {
        setSaveError(res.reason ?? "保存失败");
      }
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const onSaveSource = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      // Convert the source-mode draft through orgToBlocks → blocksToOrg roundtrip
      // so the write path is uniform (re-parses + backup + rollback).
      const blocks = orgToBlocks(sourceDraft);
      const res = await window.inquiro.org.write({
        file: node.file,
        nodeId: node.id,
        blocks,
      });
      if (res.ok) {
        setSavedAt(Date.now());
      } else {
        setSaveError(res.reason ?? "保存失败");
      }
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="node-detail">
      <div className="node-detail__top">
        <button className="node-detail__back" onClick={onBack}>
          ← 返回
        </button>
        <div className="node-detail__title-wrap">
          <div className="node-detail__eyebrow">
            <span>{node.kind}</span>
            {node.confidence && <span>· {node.confidence}</span>}
            {node.date && <span>· {node.date}</span>}
          </div>
          <h1 className="node-detail__title">{node.title}</h1>
          <div className="node-detail__meta">
            {node.file.split("/").pop()}:{node.line}
            {node.sources.length > 0 && <span> · {node.sources.length} 来源</span>}
            {node.xrefs.length > 0 && <span> · {node.xrefs.length} 交叉引用</span>}
          </div>
        </div>
        <div className="node-detail__controls">
          <div className="mode-toggle" role="tablist">
            <button
              className={"mode-toggle__btn" + (mode === "rich" ? " active" : "")}
              onClick={() => setMode("rich")}
              role="tab"
              aria-selected={mode === "rich"}
            >
              富文本
            </button>
            <button
              className={"mode-toggle__btn" + (mode === "source" ? " active" : "")}
              onClick={() => setMode("source")}
              role="tab"
              aria-selected={mode === "source"}
            >
              org 原文
            </button>
          </div>
          <button
            className="action-btn primary"
            onClick={mode === "rich" ? onSaveRich : onSaveSource}
            disabled={saving}
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>

      {saveError && <div className="node-detail__error">保存失败:{saveError}</div>}
      {savedAt && !saveError && (
        <div className="node-detail__saved">已保存 · {formatTime(savedAt)}</div>
      )}

      <div className="node-detail__body">
        {mode === "rich" ? (
          <BlockNoteView editor={editor} theme="light" />
        ) : (
          <textarea
            className="source-editor"
            value={sourceDraft}
            spellCheck={false}
            onChange={(e) => setSourceDraft(e.target.value)}
            aria-label="org 原文编辑"
          />
        )}
      </div>

      {node.sources.length > 0 && (
        <aside className="node-detail__sources">
          <h3>来源</h3>
          <ul>
            {node.sources.map((s, i) => (
              <li key={i}>
                <code>{s.path}</code>
                {s.section && <em> § {s.section}</em>}
                <span className="node-detail__conf">{s.confidence}</span>
              </li>
            ))}
          </ul>
        </aside>
      )}

      <CodeBlocksPanel body={node.rawBody} />
    </div>
  );
};

const CodeBlocksPanel: React.FC<{ body: string }> = ({ body }) => {
  const blocks = useMemo(() => extractSrcBlocks(body), [body]);
  const [optedIn, setOptedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(EXEC_OPT_IN_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (blocks.length === 0) return null;
  const enable = () => {
    try {
      localStorage.setItem(EXEC_OPT_IN_KEY, "1");
    } catch {
      // ignore
    }
    setOptedIn(true);
  };
  return (
    <aside className="code-panel">
      <div className="code-panel__head">
        <h3>代码块 · {blocks.length}</h3>
        {!optedIn && (
          <button className="code-panel__optin" onClick={enable}>
            启用本地执行
          </button>
        )}
      </div>
      {!optedIn && (
        <div className="code-panel__warn">
          代码块会在本机 shell / node / python 执行,无沙盒。仅在你信任这段代码时启用。
        </div>
      )}
      <div className="code-panel__list">
        {blocks.map((b, i) => (
          <CodeRun key={i} lang={b.lang} code={b.code} disabled={!optedIn} />
        ))}
      </div>
    </aside>
  );
};

const CodeRun: React.FC<{ lang: string; code: string; disabled: boolean }> = ({
  lang,
  code,
  disabled,
}) => {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ExecResult | null>(null);
  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      const r = await window.inquiro.exec.run({ lang: lang || "bash", code });
      setResult(r);
    } catch (e) {
      setResult({
        ok: false,
        stdout: "",
        stderr: (e as Error).message,
        exitCode: null,
        durationMs: 0,
      });
    } finally {
      setRunning(false);
    }
  };
  return (
    <div className="code-run">
      <div className="code-run__head">
        <span className="code-run__lang">{lang || "bash"}</span>
        <button
          className="code-run__btn"
          onClick={run}
          disabled={disabled || running}
          title={disabled ? "先启用本地执行" : "运行"}
        >
          ▶ {running ? "运行中…" : "运行"}
        </button>
      </div>
      <pre className="code-run__code">{code}</pre>
      {result && (
        <div
          className={
            "code-run__result" +
            (result.ok ? " code-run__result--ok" : " code-run__result--fail")
          }
        >
          <div className="code-run__result-head">
            exit {result.exitCode ?? "?"} · {result.durationMs}ms
          </div>
          {result.stdout && <pre className="code-run__stdout">{result.stdout}</pre>}
          {result.stderr && <pre className="code-run__stderr">{result.stderr}</pre>}
        </div>
      )}
    </div>
  );
};

function readMode(): Mode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    if (v === "source" || v === "rich") return v;
  } catch {
    // SSR or blocked storage
  }
  return "rich";
}

function formatTime(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

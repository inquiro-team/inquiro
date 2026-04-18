import React, { useEffect, useRef, useState } from "react";
import { useOrgStore } from "../store/useOrgStore.js";
import "./EchoTerminal.css";

/* Cherry 2 (from /plan-ceo-review SELECTIVE EXPANSION): visible Harness.
 *
 * This is a real terminal-style view of the agent's stdout. The point is
 * for the user (and demo audience) to SEE that the agent is constrained
 * to Read/Edit/Bash(date|grep|git) via --allowedTools. The harness is
 * the star.
 *
 * Implementation choice: we do NOT drive the scrollback through React
 * state. Doing that would trigger reconcile every 10ms during ingest and
 * cause visible jank. Instead we append text directly to a DOM ref via a
 * zustand subscription. React only owns the shell + expanded/collapsed
 * state; the text content is imperative.
 */

const ALLOWED_TOOLS_PREVIEW =
  "Read, Edit, Bash(date | grep | git status | git log)";

export const EchoTerminal: React.FC = () => {
  const [expanded, setExpanded] = useState(false);
  const scrollRef = useRef<HTMLPreElement | null>(null);
  const lastFinishedAt = useOrgStore((s) => s.ingest.lastFinishedAt);
  const active = useOrgStore((s) => s.ingest.activeRunId);
  const phase = useOrgStore((s) => s.ingest.progress?.phase);

  // Subscribe imperatively so state writes don't re-render.
  useEffect(() => {
    const unsubscribe = useOrgStore.subscribe((state, prev) => {
      if (state.ingest.stdoutBuffer === prev.ingest.stdoutBuffer) return;
      const delta = state.ingest.stdoutBuffer.slice(prev.ingest.stdoutBuffer.length);
      if (!delta) return;
      const el = scrollRef.current;
      if (!el) return;
      el.append(delta);
      el.scrollTop = el.scrollHeight;
    });
    return () => unsubscribe();
  }, []);

  // When an ingest finishes, flash the chime dot and briefly scroll up so
  // the last output is visible.
  useEffect(() => {
    if (!lastFinishedAt) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastFinishedAt]);

  const idle = !active && !phase;

  return (
    <div className={`echo${expanded ? " echo--expanded" : ""}`} aria-live="polite">
      <button
        className="echo__bar"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className={`echo__led echo__led--${active ? "active" : idle ? "idle" : phase}`} />
        <span className="echo__label">
          {active ? `claude · ${phase ?? "..."}` : idle ? "harness · idle" : `harness · ${phase}`}
        </span>
        <span className="echo__tools">
          --allowedTools <em>{ALLOWED_TOOLS_PREVIEW}</em>
        </span>
        <span className="echo__chevron">{expanded ? "⌄" : "⌃"}</span>
      </button>
      <pre ref={scrollRef} className="echo__scroll" aria-label="agent stdout">
        {idle
          ? "$ waiting for ingest.  Agent is caged until you invoke.\n"
          : ""}
      </pre>
      <span className="echo__cursor" aria-hidden="true" />
    </div>
  );
};

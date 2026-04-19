import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useOrgStore } from "../store/useOrgStore.js";
import "./Chat.css";

export const Chat: React.FC = () => {
  const chat = useOrgStore((s) => s.chat);
  const events = useOrgStore((s) => s.events);
  const chatAsk = useOrgStore((s) => s.chatAsk);
  const chatAbort = useOrgStore((s) => s.chatAbort);
  const chatReset = useOrgStore((s) => s.chatReset);

  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const empty = chat.messages.length === 0 && !chat.streaming;
  const busy = Boolean(chat.activeAskId);

  const predictive = useMemo<string>(() => {
    const e = events[0];
    if (!e) return "问库里任何东西…";
    const firstLine = e.body.split("\n").map((s) => s.trim()).find(Boolean);
    if (!firstLine) return `接着上次:${e.title}`;
    return `接着上次:${firstLine.replace(/^[-*+\s]+/, "").slice(0, 80)}`;
  }, [events]);

  // Auto-scroll on new tokens.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, chat.streaming]);

  const onSubmit = async () => {
    const q = draft.trim();
    if (!q || busy) return;
    setDraft("");
    await chatAsk(q);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void onSubmit();
    }
  };

  const suggestions = [
    "最近我关注什么最多?",
    "taste 和 practice 在我的笔记里如何关联?",
    "把 summary.org 最新一条总结成三句话",
    "我有哪些 TODO 是本周要处理的?",
  ];

  return (
    <div className={"chat" + (empty ? " chat--empty" : "")}>
      {!empty && (
        <div className="chat__header">
          <div className="chat__title">
            <span className="chat__brand">格物</span>
            <span className="chat__meta">{chat.messages.length / 2 | 0 + 1} 轮</span>
          </div>
          <button className="chat__newchat" onClick={chatReset}>
            + 新对话
          </button>
        </div>
      )}

      <div className="chat__scroll" ref={scrollRef}>
        {empty ? (
          <div className="chat__welcome">
            <div className="chat__mark" aria-hidden>※</div>
            <h1 className="chat__welcome-title">问库</h1>
            <p className="chat__welcome-sub">基于你的 org 知识库,用 claude 回答。对话会连续。</p>
          </div>
        ) : (
          <div className="chat__thread">
            {chat.messages.map((m, i) => (
              <MessageBlock key={i} role={m.role} content={m.content} />
            ))}
            {chat.streaming && (
              <MessageBlock role="assistant" content={chat.streaming} streaming />
            )}
            {busy && !chat.streaming && (
              <div className="chat__thinking">
                <span className="chat__dot" />
                <span className="chat__dot" />
                <span className="chat__dot" />
              </div>
            )}
            {chat.error && !busy && (
              <div className="chat__error">出错了 · {chat.error}</div>
            )}
          </div>
        )}
      </div>

      <div className="chat__composer-wrap">
        <div className="chat__composer">
          <textarea
            ref={inputRef}
            className="chat__input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={empty ? predictive : "问下一题…"}
            rows={empty ? 3 : 1}
            spellCheck={false}
            aria-label="问库对话输入"
          />
          <div className="chat__composer-row">
            <div className="chat__hint">
              <kbd>⏎</kbd> 发送 · <kbd>⇧⏎</kbd> 换行
            </div>
            {busy ? (
              <button className="chat__send chat__send--abort" onClick={chatAbort}>
                停止
              </button>
            ) : (
              <button
                className="chat__send"
                onClick={() => void onSubmit()}
                disabled={!draft.trim()}
              >
                发送 →
              </button>
            )}
          </div>
        </div>
        {empty && (
          <div className="chat__suggest">
            {suggestions.map((s) => (
              <button
                key={s}
                className="chat__suggest-chip"
                onClick={() => {
                  setDraft(s);
                  inputRef.current?.focus();
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const MessageBlock: React.FC<{
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}> = ({ role, content, streaming }) => {
  if (role === "user") {
    return (
      <div className="msg msg--user">
        <div className="msg__who">你</div>
        <div className="msg__body">{content}</div>
      </div>
    );
  }
  return (
    <div className={"msg msg--assistant" + (streaming ? " msg--streaming" : "")}>
      <div className="msg__who">格物</div>
      <div className="msg__body msg__body--prose">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          }}
        >
          {content}
        </ReactMarkdown>
        {streaming && <span className="msg__caret" aria-hidden />}
      </div>
    </div>
  );
};

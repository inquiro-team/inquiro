import { spawn, type ChildProcess } from "node:child_process";
import type { ChatStreamEvent, ChatTurn } from "@shared/types.js";

const SYSTEM_PROMPT = `你是格物 Inquiro 知识库的问答助手。

当前工作目录就是用户的 org-mode vault 根目录。文件结构:
- summary.org: 日志与 ingest 汇总(每次消化摘要)
- entities.org: 人物/组织/产品/地点
- concepts.org: 理念/理论/框架/方法
- sources.org: 单篇源材料摘要
- analyses.org: 综合分析
- journal.org: 个人随想/梦/即时感受(按 [YYYY-MM-DD HH:MM] 分段)
- inbox.org: ingest 待消化队列(TODO/DONE/CANCELLED 条目)
- elfeed.org: 订阅源列表
- CLAUDE.md / README.md: 本库的规则与说明
- .orgids: ID→file 索引
- raw/: 未消化的原始材料(drafts/clips/plaud/researches/repos/repowiki)

回答规则:
1. 优先用 grep/Read/Bash 在当前目录下查找相关节点再回答,不要凭空杜撰。个人问题先看 journal.org。
2. 遇到具体问题时引用节点 :ID: 或文件:行号,让用户可以追溯。
3. 语气简洁克制,中文回答,不使用夸张修饰词。
4. 如果本地找不到相关材料,坦诚说"库中未找到相关节点"并基于常识回答,明确标注。`;

const ALLOWED_TOOLS = [
  "Read",
  "Bash(grep *)",
  "Bash(rg *)",
  "Bash(cat *)",
  "Bash(ls *)",
  "Bash(find *)",
  "Bash(head *)",
  "Bash(tail *)",
  "Bash(wc *)",
].join(",");

const activeRuns = new Map<string, ChildProcess>();

function stitchPrompt(history: ChatTurn[], question: string): string {
  if (history.length === 0) return question;
  const rendered = history
    .map((t) => (t.role === "user" ? "用户:" + t.content : "助手:" + t.content))
    .join("\n\n");
  return `这是我们之前的对话:\n\n${rendered}\n\n---\n\n用户当前的问题:${question}`;
}

export interface ChatRunnerOptions {
  orgRoot: string;
  askId: string;
  history: ChatTurn[];
  question: string;
  onEvent: (e: ChatStreamEvent) => void;
}

export function runChat(opts: ChatRunnerOptions): void {
  const { orgRoot, askId, history, question, onEvent } = opts;
  const args = [
    "-p",
    "--model", "sonnet",
    "--effort", "medium",
    "--permission-mode", "dontAsk",
    "--system-prompt", SYSTEM_PROMPT,
    "--allowedTools", ALLOWED_TOOLS,
  ];

  const prompt = stitchPrompt(history, question);
  let child: ChildProcess;
  try {
    child = spawn("claude", args, {
      cwd: orgRoot,
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
    });
  } catch (e) {
    onEvent({ askId, phase: "error", error: (e as Error).message });
    return;
  }

  activeRuns.set(askId, child);
  onEvent({ askId, phase: "start" });

  try {
    child.stdin?.write(prompt);
    child.stdin?.end();
  } catch (e) {
    onEvent({ askId, phase: "error", error: (e as Error).message });
    try {
      child.kill("SIGKILL");
    } catch {
      // ignore
    }
    activeRuns.delete(askId);
    return;
  }

  child.stdout?.on("data", (buf: Buffer) => {
    onEvent({ askId, phase: "chunk", text: buf.toString("utf-8") });
  });
  child.stderr?.on("data", (buf: Buffer) => {
    // Prefix stderr as note-style; user still sees it inline with the answer.
    const text = buf.toString("utf-8");
    if (text.trim().length === 0) return;
    onEvent({ askId, phase: "chunk", text });
  });

  child.on("error", (err: Error) => {
    onEvent({
      askId,
      phase: "error",
      error:
        err.message.includes("ENOENT")
          ? "claude CLI 不在 PATH。安装:npm i -g @anthropic-ai/claude-code"
          : err.message,
    });
    activeRuns.delete(askId);
  });

  child.on("exit", (code: number | null) => {
    activeRuns.delete(askId);
    if (code === 0) {
      onEvent({ askId, phase: "done" });
    } else {
      onEvent({ askId, phase: "error", error: `claude 退出码 ${code ?? "?"}` });
    }
  });
}

export function abortChat(askId: string): void {
  const child = activeRuns.get(askId);
  if (!child) return;
  try {
    child.kill("SIGINT");
  } catch {
    // ignore
  }
  activeRuns.delete(askId);
}

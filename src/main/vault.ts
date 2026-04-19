import { mkdirSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { join, basename } from "node:path";

const SEED_FILES: Record<string, string> = {
  "summary.org": "#+TITLE: 格物 · summary\n\n* ingest log                                                         :log:\n\n",
  "entities.org": "#+TITLE: entities\n",
  "concepts.org": "#+TITLE: concepts\n",
  "sources.org": "#+TITLE: sources\n",
  "analyses.org": "#+TITLE: analyses\n",
  "CLAUDE.md":
    "# Inquiro 知识库\n\n本目录是个人终身学习者的 org-mode 知识库。使用 `ingest` CLI 消化 raw/ 目录下的原材料。\n",
};

const RAW_SUBDIRS = ["drafts", "clips", "plaud", "researches", "repos", "repowiki"];

export function createVault(path: string): { ok: boolean; reason?: string } {
  try {
    if (!existsSync(path)) {
      mkdirSync(path, { recursive: true });
    }
    for (const [name, seed] of Object.entries(SEED_FILES)) {
      const abs = join(path, name);
      if (!existsSync(abs)) writeFileSync(abs, seed, "utf-8");
    }
    for (const sub of RAW_SUBDIRS) {
      const dir = join(path, "raw", sub);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}

function timestamp(): string {
  const d = new Date();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    "T" +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

/**
 * Copy incoming files into raw/<bucket>/ using denote-style timestamp names.
 * We receive ArrayBuffer over IPC (DnD files from the renderer); this fn takes
 * the already-resolved target path + buffer and writes it.
 */
export function dropFiles(
  orgRoot: string,
  bucket: string,
  files: Array<{ name: string; data: ArrayBuffer }>,
): { copied: number; paths: string[] } {
  const safeBucket = RAW_SUBDIRS.includes(bucket) ? bucket : "drafts";
  const dir = join(orgRoot, "raw", safeBucket);
  mkdirSync(dir, { recursive: true });

  const paths: string[] = [];
  for (const f of files) {
    const ext = (f.name.match(/\.[^.]+$/) ?? [""])[0];
    const stem = basename(f.name, ext)
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    const fname = `${timestamp()}--${stem || "dropped"}${ext || ".txt"}`;
    const abs = join(dir, fname);
    writeFileSync(abs, new Uint8Array(f.data));
    paths.push(abs);
  }
  return { copied: paths.length, paths };
}

/** Seed minimal scaffolding when pointing at an existing dir that lacks core files. */
export function seedIfMissing(path: string): void {
  for (const [name, seed] of Object.entries(SEED_FILES)) {
    const abs = join(path, name);
    if (!existsSync(abs)) writeFileSync(abs, seed, "utf-8");
  }
  for (const sub of RAW_SUBDIRS) {
    const dir = join(path, "raw", sub);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
  void copyFileSync; // retain import for future use
}

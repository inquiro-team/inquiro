#!/usr/bin/env tsx
/*
 * Precompute a force-directed layout of the current org graph.
 * Output: public/graph-layout.json (positions keyed by node id).
 *
 * Reason: react-force-graph cold-starting a d3-force simulation on 280
 * nodes + 2000 edges takes 1-3 seconds on first render. For the Ship it
 * Sunday demo we want the graph to pop instantly. This script runs the
 * simulation offline and caches positions. Renderer loads JSON, skips
 * simulation.
 *
 * Re-run when the knowledge graph meaningfully grows (e.g. weekly).
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { buildSnapshot } from "../src/shared/orgParser.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const orgRoot = process.env.INQUIRO_ORG_ROOT ?? join(homedir(), "org");

if (!existsSync(orgRoot)) {
  console.error(`org root not found at ${orgRoot} (set INQUIRO_ORG_ROOT env)`);
  process.exit(1);
}

const targets = ["entities.org", "concepts.org", "sources.org", "analyses.org"]
  .map((n) => join(orgRoot, n))
  .filter((p) => existsSync(p));

console.log(`[precompute] reading ${targets.length} org files from ${orgRoot}`);
const snapshot = buildSnapshot(orgRoot, targets);
console.log(
  `[precompute] ${snapshot.nodes.length} nodes, ${snapshot.edges.length} edges`,
);

// Minimal deterministic layout: radial ring grouped by kind, slight jitter.
// Real d3-force can be plugged in for v0.2; this is good enough for v0.1 demo.
const kinds = ["concept", "entity", "source", "analysis"] as const;
const byKind: Record<string, typeof snapshot.nodes> = {};
for (const k of kinds) byKind[k] = [];
for (const n of snapshot.nodes) byKind[n.kind].push(n);

const positions: Record<string, { x: number; y: number }> = {};
const W = 1600;
const H = 1200;
const cx = W / 2;
const cy = H / 2;
const ringRadius = 420;

kinds.forEach((kind, ki) => {
  const nodes = byKind[kind];
  if (nodes.length === 0) return;
  const sectorStart = (ki / kinds.length) * Math.PI * 2;
  const sectorSize = (Math.PI * 2) / kinds.length;
  nodes.forEach((n, i) => {
    const t = (i + 0.5) / nodes.length;
    const angle = sectorStart + t * sectorSize;
    const jitter = seededRandom(n.id) * 60 - 30;
    const r = ringRadius + jitter + (i % 5) * 12;
    positions[n.id] = {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  });
});

const publicDir = join(__dirname, "..", "public");
if (!existsSync(publicDir)) mkdirSync(publicDir, { recursive: true });
const outPath = join(publicDir, "graph-layout.json");
writeFileSync(
  outPath,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      orgRoot,
      width: W,
      height: H,
      nodeCount: snapshot.nodes.length,
      edgeCount: snapshot.edges.length,
      positions,
    },
    null,
    2,
  ),
);
console.log(`[precompute] wrote ${outPath}`);

function seededRandom(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return ((h % 1000) + 1000) % 1000 / 1000;
}

#!/usr/bin/env node
// 代码布局校验：文件行数、垃圾场目录、package main 位置、退役结构。
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const errors = [];
const warnings = [];

const sourceExt = new Set([".go", ".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const skipDirs = new Set([
  ".git",
  "node_modules",
  "dist",
  "dist-electron",
  "out",
  "coverage",
  "playwright-report",
  "build",
  "vendor",
]);
const dumpDirs = new Set(["utils", "common", "helpers", "misc"]);
// shadcn/ui 的标准 cn() 工具固定放在 lib/utils.ts；这是框架约定，不是垃圾场。
const frameworkFiles = new Set(["apps/desktop/src/renderer/src/lib/utils.ts"]);
const softLimit = 300;
const hardLimit = 500;

// Generated protocol types are large by design and must not be hand-edited.
const generatedDirs = [
  "apps/core/internal/protocol",
  "apps/cli/internal/protocol",
  "apps/desktop/src/shared/protocol",
];

const generated = (rel) =>
  generatedDirs.some((dir) => rel === dir || rel.startsWith(`${dir}/`));

// shadcn/ui primitives are upstream-generated and intentionally larger than
// hand-written feature files; they are protected by check-components instead.
const protectedUI = (rel) =>
  rel.startsWith("apps/desktop/src/renderer/src/components/ui/");

async function* sourceFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) yield* sourceFiles(full);
    } else if (sourceExt.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

let scanned = 0;

for await (const full of sourceFiles(root)) {
  const rel = path.relative(root, full).split(path.sep).join("/");
  const parts = rel.split("/");
  const base = path.basename(rel, path.extname(rel));

  if (rel.startsWith("apps/desktop/") && rel.endsWith(".go")) {
    errors.push(`${rel}: desktop 已改为 Electron，不应再有 Go 源码`);
    continue;
  }
  if (generated(rel)) continue;

  if (frameworkFiles.has(rel)) continue;

  for (const part of parts.slice(0, -1)) {
    if (dumpDirs.has(part)) {
      errors.push(`${rel}: 目录 ${part}/ 是垃圾场，按职责重新归位`);
    }
  }
  if (dumpDirs.has(base)) {
    errors.push(`${rel}: 文件名 ${base} 太泛，按职责命名`);
  }

  const text = await readFile(full, "utf8");
  const head = text.split(/\r?\n/).slice(0, 5).join("\n");
  if (/Code generated|DO NOT EDIT|auto-generated|Do not make direct changes/i.test(head)) continue;

  scanned += 1;
  const lines = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").length;
  if (protectedUI(rel)) continue;
  if (lines > hardLimit) {
    errors.push(`${rel}: ${lines} 行，上限 ${hardLimit}，必须拆`);
  } else if (lines > softLimit) {
    warnings.push(`${rel}: ${lines} 行，超过 ${softLimit} 行建议拆`);
  }

  if (/^\s*package\s+main\b/m.test(text) && !/^(apps\/[^/]+\/cmd|cmd)\//.test(rel)) {
    errors.push(`${rel}: package main 只允许在 apps/<app>/cmd/ 或 cmd/`);
  }
}

if (errors.length) {
  console.error(`check-layout: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const warningText = warnings.length ? `，${warnings.length} 条拆分提醒` : "";
console.log(`check-layout: 通过（${scanned} 个源文件${warningText}）`);
for (const warning of warnings) console.log(`  - ${warning}`);

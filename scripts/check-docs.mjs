#!/usr/bin/env node
// 仓库级文档校验：必需文件、AGENTS.md 行数、相对链接、ADR 命名。
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const errors = [];
const AGENTS_MAX_LINES = 90;

const required = [
  "AGENTS.md",
  "LESSONS.md",
  "REVIEW.md",
  "README.md",
  "CONTRIBUTING.md",
  "DEVELOPMENT.md",
  "justfile",
  "LICENSE",
  "contracts/README.md",
  "apps/README.md",
  "apps/desktop/README.md",
  "apps/desktop/package.json",
  "apps/desktop/pnpm-lock.yaml",
  "apps/desktop/pnpm-workspace.yaml",
  "apps/desktop/electron-builder.yml",
  "apps/desktop/electron.vite.config.ts",
  "apps/desktop/resources/icon.png",
  "apps/desktop/src/main/index.ts",
  "apps/desktop/src/preload/index.ts",
  "apps/desktop/src/renderer/index.html",
  "apps/desktop/src/shared/protocol/index.ts",
  "apps/cli/go.mod",
  "apps/core/go.mod",
  "apps/mobile/README.md",
  "apps/relay/README.md",
  "apps/core/README.md",
  "docs/README.md",
  "docs/scope.md",
  "docs/tech-design.md",
  "docs/coding-standard.md",
  "docs/roadmap.md",
  "docs/release.md",
  "docs/status.md",
  "docs/decisions/README.md",
  "docs/decisions/0000-template.md",
  "docs/subsystems/README.md",
  "docs/subsystems/desktop.md",
  "docs/runbooks/README.md",
  "docs/spikes/README.md",
  "docs/milestones/README.md",
  "docs/milestones/m1.md",
  ".github/PULL_REQUEST_TEMPLATE.md",
  ".github/ISSUE_TEMPLATE/bug.yml",
  ".github/ISSUE_TEMPLATE/feature.yml",
  ".github/workflows/ci.yml",
];

for (const file of required) {
  if (!existsSync(path.join(root, file))) errors.push(`缺少 ${file}`);
}

// The retired desktop tree was a Go module. Its return means an incomplete
// cutover, not a documentation problem.
const forbidden = ["apps/desktop/go.mod", "apps/desktop/go.sum", "apps/desktop/cmd", "apps/desktop/internal"];
for (const entry of forbidden) {
  if (existsSync(path.join(root, entry))) errors.push(`旧 desktop 结构仍在：${entry}`);
}

const agents = await readFile(path.join(root, "AGENTS.md"), "utf8");
const agentLines = agents.replace(/\n$/, "").split("\n").length;
if (agentLines > AGENTS_MAX_LINES) {
  errors.push(`AGENTS.md 有 ${agentLines} 行，上限 ${AGENTS_MAX_LINES}`);
}

const skipDirs = new Set([".git", "node_modules", "dist", "build", "vendor"]);

async function* markdownFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      yield* markdownFiles(full);
    } else if (entry.name.endsWith(".md")) {
      yield full;
    }
  }
}

const linkPattern = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
let scanned = 0;

for await (const file of markdownFiles(root)) {
  scanned += 1;
  const text = await readFile(file, "utf8");
  for (const match of text.matchAll(linkPattern)) {
    let target = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) continue;
    target = target.split("#")[0].split("?")[0];
    if (!target) continue;
    const resolved = path.resolve(path.dirname(file), decodeURI(target));
    if (!existsSync(resolved)) {
      const rel = path.relative(root, file);
      errors.push(`${rel}: 链接指向不存在的 ${match[1]}`);
    }
  }
}

const decisionDir = path.join(root, "docs/decisions");
for (const name of await readdir(decisionDir)) {
  if (name === "README.md") continue;
  if (!/^\d{4}-[a-z0-9-]+\.md$/.test(name)) {
    errors.push(`docs/decisions/${name} 不符合 NNNN-title.md`);
  }
}

if (errors.length) {
  console.error(`check-docs: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`check-docs: 通过（${required.length} 个必需文件，${scanned} 个 Markdown 文件）`);

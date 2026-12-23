#!/usr/bin/env node
// 逐个 Go module 跑 vet/test。新结构 Go module 只有 apps/core 与 apps/cli；
// T0 阶段两者尚未初始化，此时跳过并报告，不阻塞空结构门禁。
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const skipDirs = new Set([".git", "node_modules", "dist", "build", "vendor", "prototype"]);
const expected = new Map([
  ["apps/core", "github.com/suj1e/odela/apps/core"],
  ["apps/cli", "github.com/suj1e/odela/apps/cli"],
]);
const modules = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) await walk(full);
    } else if (entry.name === "go.mod") {
      modules.push(path.relative(root, dir).split(path.sep).join("/") || ".");
    }
  }
}

await walk(root);

for (const dir of modules.sort()) {
  if (!expected.has(dir)) {
    console.error(`check-go: 意外的 Go module ${dir}；只允许 ${[...expected.keys()].join("、")}`);
    process.exit(1);
  }
}

const present = [];

for (const [dir, want] of expected) {
  const modPath = path.join(root, dir, "go.mod");
  if (!existsSync(modPath)) {
    console.log(`check-go: ${dir} 尚未初始化（T1 落地 go.mod）`);
    continue;
  }
  const mod = await readFile(modPath, "utf8");
  const found = mod.match(/^module\s+(\S+)/m)?.[1];
  if (found !== want) {
    console.error(`check-go: ${dir}/go.mod module 是 ${JSON.stringify(found)}，应为 ${JSON.stringify(want)}`);
    process.exit(1);
  }
  present.push(dir);
}

for (const dir of present) {
  console.log(`check-go: ${dir}`);
  for (const args of [["vet", "./..."], ["test", "./..."]]) {
    try {
      execFileSync("go", args, {
        cwd: path.join(root, dir),
        stdio: "inherit",
        env: { ...process.env, GOWORK: "off" },
      });
    } catch {
      process.exit(1);
    }
  }
}

console.log(`check-go: 通过（${present.length} 个 module 已初始化，${expected.size - present.length} 个待 T1 初始化）`);

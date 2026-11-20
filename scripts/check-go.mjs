#!/usr/bin/env node
// 逐个 Go module 跑 vet/test。
import { readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const skipDirs = new Set([".git", ".prototypes", "node_modules", "dist", "build", "vendor"]);
const modules = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) await walk(full);
    } else if (entry.name === "go.mod") {
      modules.push(dir);
    }
  }
}

await walk(root);

if (modules.length === 0) {
  console.log("check-go: 暂无 go.mod，跳过");
  process.exit(0);
}

for (const dir of modules) {
  const rel = path.relative(root, dir) || ".";
  console.log(`check-go: ${rel}`);
  for (const args of [["vet", "./..."], ["test", "./..."]]) {
    try {
      execFileSync("go", args, { cwd: dir, stdio: "inherit" });
    } catch {
      process.exit(1);
    }
  }
}

console.log(`check-go: 通过（${modules.length} 个 module）`);

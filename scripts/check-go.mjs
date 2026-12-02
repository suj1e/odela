#!/usr/bin/env node
// 逐个 Go module 跑 vet/test。当前树允许 apps/core、apps/cli、apps/relay；
// apps/desktop 是 Electron 工程，不应再出现 go.mod。
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const skipDirs = new Set([".git", "node_modules", "dist", "build", "vendor"]);
const expected = new Map([
  ["apps/core", "github.com/suj1e/odela/apps/core"],
  ["apps/cli", "github.com/suj1e/odela/apps/cli"],
  ["apps/relay", "github.com/suj1e/odela/apps/relay"],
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

for (const dir of expected.keys()) {
  if (!existsSync(path.join(root, dir, "go.mod"))) {
    console.error(`check-go: 缺少 Go module ${dir}/go.mod`);
    process.exit(1);
  }
}

for (const dir of modules.sort()) {
  if (!expected.has(dir)) {
    console.error(`check-go: 意外的 Go module ${dir}；只允许 ${[...expected.keys()].join("、")}`);
    process.exit(1);
  }
  const mod = await readFile(path.join(root, dir, "go.mod"), "utf8");
  const want = expected.get(dir);
  const found = mod.match(/^module\s+(\S+)/m)?.[1];
  if (found !== want) {
    console.error(`check-go: ${dir}/go.mod module 是 ${JSON.stringify(found)}，应为 ${JSON.stringify(want)}`);
    process.exit(1);
  }
}

for (const dir of [...expected.keys()]) {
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

console.log(`check-go: 通过（${expected.size} 个 module）`);

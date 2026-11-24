#!/usr/bin/env node
// Regenerate contracts into a temp directory and compare with committed
// generated types. Also validates every example against its schema.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const root = process.cwd();
const targets = [
  ["workspace", "apps/core/internal/protocol/workspace.types.gen.go"],
  ["workspace", "apps/desktop/internal/protocol/workspace.types.gen.go"],
  ["control", "apps/desktop/internal/protocol/control.types.gen.go"],
];

const temp = await mkdtemp(path.join(tmpdir(), "odela-contracts-"));

// 生成物按 LF 写入，Windows 检出时工作树是 CRLF；比较前统一换行符，
// 否则 Windows 上 drift 检查永远失败。
const normalize = (text) => text.replace(/\r\n/g, "\n");

try {
  execFileSync(
    process.execPath,
    ["scripts/contracts.mjs", "--out", temp, "--check-examples"],
    { cwd: root, stdio: "inherit" },
  );

  let failed = false;
  for (const [boundary, target] of targets) {
    const generated = path.join(temp, boundary, `${boundary}.types.gen.go`);
    const committed = path.join(root, target);
    if (!existsSync(committed)) {
      console.error(`check-contracts: 缺少 ${target}；先运行 just contracts`);
      failed = true;
      continue;
    }
    const want = normalize(await readFile(generated, "utf8"));
    const got = normalize(await readFile(committed, "utf8"));
    if (want !== got) {
      console.error(`check-contracts: ${target} 与生成结果不一致；运行 just contracts`);
      failed = true;
    }
  }
  if (failed) process.exit(1);
  console.log(`check-contracts: 通过（${targets.length} 个生成物）`);
} finally {
  await rm(temp, { recursive: true, force: true });
}

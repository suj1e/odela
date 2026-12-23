#!/usr/bin/env node
// 受保护 UI 组件校验：components/ui、官方组件依赖 hooks/lib 必须与
// apps/desktop/components.lock.json 的 sha256 一致；任何手改或未登记文件都失败。
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = path.join(root, "apps", "desktop", "components.lock.json");
const algorithm = "sha256";
const protectedDirs = ["apps/desktop/src/renderer/src/components/ui"];
const protectedFiles = [
  "apps/desktop/src/renderer/src/lib/utils.ts",
  "apps/desktop/src/renderer/src/hooks/use-mobile.ts",
];
const sources = {
  shadcn: "https://ui.shadcn.com",
  aiElements: "https://ui.shadcn.com/docs/ai-elements",
  preset: "radix-vega",
  iconLibrary: "lucide",
};

const relPath = (full) => path.relative(root, full).split(path.sep).join("/");
const sha256 = (buffer) => `sha256:${createHash(algorithm).update(buffer).digest("hex")}`;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === ".DS_Store") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

async function collectFiles(dirs, files) {
  const out = {};
  for (const dir of dirs) {
    if (!existsSync(path.join(root, dir))) continue;
    const found = [];
    for await (const full of walk(path.join(root, dir))) found.push(full);
    found.sort();
    for (const full of found) out[relPath(full)] = sha256(await readFile(full));
  }
  for (const file of files) {
    if (existsSync(path.join(root, file))) out[file] = sha256(await readFile(path.join(root, file)));
  }
  return out;
}

function fail(errors) {
  console.error(`check-components: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  console.error("受保护组件只能通过 shadcn/AI Elements registry 安装后重建 lock，不能手改。");
  process.exit(1);
}

if (process.argv.includes("--write")) {
  const present = protectedDirs.filter((dir) => existsSync(path.join(root, dir)));
  const files = await collectFiles(present, protectedFiles);
  const payload = {
    version: 1,
    algorithm,
    generatedBy: "node scripts/check-components.mjs --write",
    sources,
    protected: present,
    protectedFiles: protectedFiles.filter((file) => existsSync(path.join(root, file))),
    files,
  };
  await writeFile(lockPath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`check-components: 已写入 ${Object.keys(files).length} 个文件`);
  process.exit(0);
}

const errors = [];
if (!existsSync(lockPath)) fail(["缺少 apps/desktop/components.lock.json"]);
let lock;
try {
  lock = JSON.parse(await readFile(lockPath, "utf8"));
} catch (error) {
  fail([`apps/desktop/components.lock.json 无法解析：${error instanceof Error ? error.message : error}`]);
}

if (lock.version !== 1) errors.push("apps/desktop/components.lock.json: version 必须为 1");
if (lock.algorithm !== algorithm) errors.push(`apps/desktop/components.lock.json: algorithm 必须为 ${algorithm}`);
if (!lock.files || typeof lock.files !== "object") errors.push("apps/desktop/components.lock.json: 缺少 files");
if (!Array.isArray(lock.protected)) errors.push("apps/desktop/components.lock.json: 缺少 protected 目录列表");
if (!Array.isArray(lock.protectedFiles)) errors.push("apps/desktop/components.lock.json: 缺少 protectedFiles 文件列表");
if (lock.sources?.iconLibrary !== "lucide") errors.push("apps/desktop/components.lock.json: sources.iconLibrary 必须为 lucide");

const lockedDirs = new Set(lock.protected ?? []);
for (const dir of lockedDirs) {
  if (!protectedDirs.includes(dir)) errors.push(`apps/desktop/components.lock.json: ${dir} 不是受保护目录`);
}
for (const dir of protectedDirs) {
  if (existsSync(path.join(root, dir)) && !lockedDirs.has(dir)) {
    errors.push(`${dir}: 受保护目录存在但未登记到 apps/desktop/components.lock.json`);
  }
}

const lockedFiles = lock.files ?? {};
for (const [file, expected] of Object.entries(lockedFiles)) {
  const full = path.join(root, file);
  if (!existsSync(full)) {
    errors.push(`${file}: lock 中存在但文件已删除`);
    continue;
  }
  const actual = sha256(await readFile(full));
  if (actual !== expected) errors.push(`${file}: 受保护组件被修改`);
}

for (const file of protectedFiles) {
  if (!existsSync(path.join(root, file))) {
    errors.push(`${file}: 受保护的支撑文件不存在`);
  } else if (!(file in lockedFiles)) {
    errors.push(`${file}: 未登记到 apps/desktop/components.lock.json`);
  }
}

for (const dir of lockedDirs) {
  if (!existsSync(path.join(root, dir))) {
    errors.push(`${dir}: lock 登记的受保护目录不存在`);
    continue;
  }
  for await (const full of walk(path.join(root, dir))) {
    const rel = relPath(full);
    if (!(rel in lockedFiles)) errors.push(`${rel}: 未登记到 apps/desktop/components.lock.json`);
  }
}

if (errors.length) fail(errors);
console.log(
  `check-components: 通过（${Object.keys(lockedFiles).length} 个文件，${lockedDirs.size} 个受保护目录）`,
);

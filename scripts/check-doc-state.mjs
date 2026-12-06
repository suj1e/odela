#!/usr/bin/env node
// 文档状态校验：状态表与代码事实、justfile 与文档命令、已修复问题的残留说法。
// 只校验「可机检的事实」；验证缺口（未跑过的平台、未做的压测）不在这里断言。
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const errors = [];

const skipDirs = new Set([".git", "node_modules", "dist", "build", "vendor"]);

async function* walk(dir, accept) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) yield* walk(full, accept);
    } else if (accept(entry.name)) {
      yield full;
    }
  }
}

async function* markdownFiles() {
  yield* walk(root, (name) => name.endsWith(".md"));
}

async function* goFiles(dir) {
  if (!existsSync(dir)) return;
  yield* walk(dir, (name) => name.endsWith(".go") && !name.endsWith("_test.go"));
}

const rel = (full) => path.relative(root, full).split(path.sep).join("/");

// 表格行拆成单元格，去掉分隔行。
function tableRows(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim().startsWith("|"))
    .map((line) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()))
    .filter((cells) => cells.length > 1 && !cells.every((cell) => /^:?-+:?$/.test(cell)));
}

// 状态值去掉「（M2）」这类补充说明后比较。
const statusKey = (value) => value.replace(/[（(][^）)]*[）)]/g, "").trim();

// 1. 根 README 与 apps/README 的应用状态表必须一致。
async function appStatuses(file, namePattern) {
  const text = await readFile(path.join(root, file), "utf8");
  const statuses = new Map();
  for (const cells of tableRows(text)) {
    const match = cells[0].match(namePattern);
    if (!match) continue;
    statuses.set(match[1], statusKey(cells[cells.length - 1]));
  }
  return statuses;
}

const rootApps = await appStatuses("README.md", /^`apps\/([a-z]+)`$/);
const appsReadme = await appStatuses("apps/README.md", /^`([a-z]+)`$/);

// README.md is product-facing and need not carry an engineering status table.
// When it does, keep it in sync with apps/README.md; otherwise apps/README.md is
// the source of truth for application status.
if (appsReadme.size === 0) errors.push("apps/README.md: 找不到应用状态表");
if (rootApps.size > 0) {
  for (const [app, status] of rootApps) {
    const other = appsReadme.get(app);
    if (other === undefined) {
      errors.push(`apps/README.md: 缺少 ${app} 行（README.md 有）`);
    } else if (other !== status) {
      errors.push(`应用 ${app} 状态不一致：README.md「${status}」 vs apps/README.md「${other}」`);
    }
  }
  for (const app of appsReadme.keys()) {
    if (!rootApps.has(app)) errors.push(`README.md: 缺少 ${app} 行（apps/README.md 有）`);
  }
}

// 2. 状态说「未开始/初始化」时不能已有实现；说「已实现」时必须有。
// desktop 的实现事实是 Electron 入口与 package.json，其余应用看 Go 源码。
async function hasImplementation(app) {
  if (app === "desktop") {
    return (
      existsSync(path.join(root, "apps", "desktop", "package.json")) &&
      existsSync(path.join(root, "apps", "desktop", "src", "main", "index.ts")) &&
      existsSync(path.join(root, "apps", "desktop", "electron.vite.config.ts"))
    );
  }
  for await (const _ of goFiles(path.join(root, "apps", app))) return true;
  return false;
}

for (const [app, status] of appsReadme) {
  const hasCode = await hasImplementation(app);
  const notStarted = /未开始|初始化/.test(status);
  const done = /已实现/.test(status);
  if (notStarted && hasCode) {
    errors.push(`apps/README.md: ${app} 标为「${status}」，但 apps/${app}/ 已有实现`);
  }
  if (done && !hasCode) {
    errors.push(`apps/README.md: ${app} 标为「${status}」，但 apps/${app}/ 没有实现`);
  }
}

// 3. DEVELOPMENT.md 表格里引用的 just recipe 必须真实存在。
const justfile = await readFile(path.join(root, "justfile"), "utf8");
const recipes = new Set();
for (const line of justfile.split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_-]*)(?:\s+[^:=]*)?:(?!=)/);
  if (match) recipes.add(match[1]);
}
if (recipes.size === 0) errors.push("justfile: 没解析出任何 recipe");

const development = await readFile(path.join(root, "DEVELOPMENT.md"), "utf8");
for (const cells of tableRows(development)) {
  const match = cells[0].match(/^`just ([A-Za-z_][A-Za-z0-9_-]*)/);
  if (match && !recipes.has(match[1])) {
    errors.push(`DEVELOPMENT.md: 引用了不存在的 recipe \`just ${match[1]}\``);
  }
}

// 日期化的历史记录（spikes、事故账本）按设计保留当时结论，不参与「当前状态」断言。
const isHistorical = (file) => {
  const name = rel(file);
  return name.startsWith("docs/spikes/") || name === "LESSONS.md";
};

// 4. 文档说「just X 还没/未落地」时，X 必须真的不存在；存在就是文档过时。
for await (const file of markdownFiles()) {
  if (isHistorical(file)) continue;
  const text = await readFile(file, "utf8");
  for (const match of text.matchAll(/`just ([A-Za-z_][A-Za-z0-9_-]*)`[^\n]{0,40}?(?:还没|未)落地/g)) {
    if (recipes.has(match[1])) {
      errors.push(`${rel(file)}: 说 \`just ${match[1]}\` 还没落地，但 justfile 已有该 recipe`);
    }
  }
}

// 5. 已修复问题的残留说法：代码证据在，文档就不能再写「未实现/stub」。
// 新增一条时写清 evidence（当前代码事实）与 banned（过时说法）；证据路径必须
// 在当前树里，删除旧 desktop 实现后不再断言那些文件。
const settled = [
  {
    claim: "Windows 本地 IPC 已用 named pipe 实现",
    evidence: [["apps/core/internal/transport/listen_windows.go", /winio\.ListenPipe\(/]],
    banned: /named[- ]pipe\s+stub/i,
  },
];

for await (const file of markdownFiles()) {
  if (isHistorical(file)) continue;
  const text = await readFile(file, "utf8");
  for (const rule of settled) {
    if (!rule.banned.test(text)) continue;
    let confirmed = true;
    for (const [evidenceFile, pattern] of rule.evidence) {
      const source = await readFile(path.join(root, evidenceFile), "utf8").catch(() => "");
      if (!pattern.test(source)) confirmed = false;
    }
    if (confirmed) {
      errors.push(`${rel(file)}: 仍写着已过时的结论（${rule.claim}）`);
    }
  }
}

// 6. 文档里的 control 命令数必须等于契约枚举长度。
const commandEnum = JSON.parse(
  await readFile(path.join(root, "contracts/control/schemas/control-command-name.json"), "utf8"),
);
const commandCount = commandEnum.enum.length;
for await (const file of markdownFiles()) {
  if (isHistorical(file)) continue;
  const text = await readFile(file, "utf8");
  const patterns = [/control\s+(\d+)\s*个?命令/g, /`--skills`[^\n]*?返回\s*(\d+)\s*个命令/g];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (Number(match[1]) !== commandCount) {
        errors.push(
          `${rel(file)}: 写的 control 命令数 ${match[1]} 与契约枚举 ${commandCount} 不一致`,
        );
      }
    }
  }
}

// 7. 当前桌面版本必须在 CHANGELOG.md 有匹配的小节，发布说明据此生成。
const desktopPackage = JSON.parse(
  await readFile(path.join(root, "apps/desktop/package.json"), "utf8"),
);
const desktopVersion = desktopPackage.version;
const changelog = await readFile(path.join(root, "CHANGELOG.md"), "utf8");
const escapedVersion = desktopVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const versionSection = new RegExp(
  `^##\\s+\\[${escapedVersion}\\]\\s*[-–—]\\s*\\d{4}-\\d{2}-\\d{2}\\s*$`,
  "m",
);
if (!versionSection.test(changelog)) {
  errors.push(
    `CHANGELOG.md: 缺少当前桌面版本 ${desktopVersion} 的小节（## [${desktopVersion}] - YYYY-MM-DD）`,
  );
}

if (errors.length) {
  console.error(`check-doc-state: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  `check-doc-state: 通过（${rootApps.size} 个应用状态一致，${recipes.size} 个 recipe 存在，control ${commandCount} 个命令，CHANGELOG ${desktopVersion} 已记录）`,
);

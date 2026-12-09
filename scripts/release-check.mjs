#!/usr/bin/env node
// 发布前检查：Electron 版本、electron-builder 配置、安装包、SHA256SUMS、
// 打包进去的 core/CLI 可执行文件，以及可选的支持包内容。
//
// 只读检查，不构建、不签名、不上传。任何一项不满足都以非零退出并给出精确原因。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { checkBuilderConfig } from "./release-builder-config.mjs";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(root, "apps", "desktop");
// process.platform 用 win32，Go 的 GOOS 用 windows。
const HOST_GOOS = process.platform === "win32" ? "windows" : process.platform;
const HOST_PLATFORM = `${HOST_GOOS}/${process.arch === "x64" ? "amd64" : process.arch}`;

const SUPPORTED = {
  darwin: new Set(["amd64", "arm64"]),
  linux: new Set(["amd64", "arm64"]),
  windows: new Set(["amd64", "arm64"]),
};

function usage() {
  console.log(`usage: node scripts/release-check.mjs [--platform GOOS/GOARCH,...] [--out DIR] [--support FILE]

默认检查：${HOST_PLATFORM}
默认产物目录：build/package
--support 可选：校验 just support 生成的 tar.gz。`);
}

function parsePlatforms(value) {
  const list = value.split(",").map((item) => item.trim()).filter(Boolean);
  if (list.length === 0) throw new Error("--platform 为空");
  for (const platform of list) {
    const [goos, goarch, extra] = platform.split("/");
    if (!goos || !goarch || extra !== undefined) {
      throw new Error(`无法识别的平台 ${JSON.stringify(platform)}，应为 GOOS/GOARCH，例如 darwin/arm64`);
    }
    if (!SUPPORTED[goos]?.has(goarch)) {
      const supported = Object.entries(SUPPORTED)
        .flatMap(([os, archs]) => [...archs].map((arch) => `${os}/${arch}`))
        .join(", ");
      throw new Error(`不支持的平台 ${platform}；支持：${supported}`);
    }
  }
  return [...new Set(list)];
}

const argv = process.argv.slice(2);
let platforms = [HOST_PLATFORM];
let outDir = path.join(root, "build", "package");
let supportFile = null;

try {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    } else if (arg === "--platform") {
      if (i + 1 >= argv.length) throw new Error("--platform 需要参数");
      platforms = parsePlatforms(argv[(i += 1)]);
    } else if (arg.startsWith("--platform=")) {
      platforms = parsePlatforms(arg.slice("--platform=".length));
    } else if (arg === "--out") {
      if (i + 1 >= argv.length) throw new Error("--out 需要参数");
      outDir = path.resolve(root, argv[(i += 1)]);
    } else if (arg.startsWith("--out=")) {
      outDir = path.resolve(root, arg.slice("--out=".length));
    } else if (arg === "--support") {
      if (i + 1 >= argv.length) throw new Error("--support 需要参数");
      supportFile = path.resolve(root, argv[(i += 1)]);
    } else if (arg.startsWith("--support=")) {
      supportFile = path.resolve(root, arg.slice("--support=".length));
    } else {
      throw new Error(`未知参数 ${JSON.stringify(arg)}（见 --help）`);
    }
  }
} catch (error) {
  console.error(`release-check: ${error.message}`);
  process.exit(1);
}

const errors = [];
const warnings = [];

function error(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

const electronArch = (goarch) => (goarch === "amd64" ? "x64" : "arm64");

function artifactNames(version, platform) {
  const [goos, goarch] = platform.split("/");
  const arch = electronArch(goarch);
  if (goos === "darwin") {
    return ["dmg", "zip"].map((ext) => `odela-${version}-mac-${arch}.${ext}`);
  }
  if (goos === "windows") {
    return [`odela-${version}-win-${arch}.exe`];
  }
  return [`odela-${version}-linux-x86_64.AppImage`, `odela-${version}-linux-amd64.deb`];
}

function platformKey(platform) {
  return platform.split("/")[0].replace("darwin", "mac").replace("windows", "win");
}

const ARTIFACT_PATTERNS = [
  /\.dmg$/i,
  /\.zip$/i,
  /\.exe$/i,
  /\.msi$/i,
  /\.appimage$/i,
  /\.deb$/i,
  /\.rpm$/i,
];

function isArtifact(name) {
  return ARTIFACT_PATTERNS.some((pattern) => pattern.test(name));
}

async function walk(dir, relative = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  const dirs = [];
  for (const entry of entries) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      dirs.push({ full, rel });
      const nested = await walk(full, rel);
      files.push(...nested.files);
      dirs.push(...nested.dirs);
    } else if (entry.isFile()) {
      files.push({ full, rel });
    }
  }
  return { files, dirs };
}

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

async function checkPackageJson() {
  const file = path.join(desktopDir, "package.json");
  let config;
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    error(`${path.relative(root, file)} 无法读取或不是合法 JSON：${err.message}`);
    return null;
  }

  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(config.version ?? "")) {
    error(`${path.relative(root, file)} version 不是合法版本号：${JSON.stringify(config.version)}`);
  }
  if (config.name !== "odela-desktop") {
    error(`${path.relative(root, file)} name 应为 odela-desktop，实际 ${JSON.stringify(config.name)}`);
  }
  if (config.main !== "./out/main/index.js") {
    error(`${path.relative(root, file)} main 应为 ./out/main/index.js`);
  }
  if (config.license !== "Apache-2.0") {
    error(`${path.relative(root, file)} license 应为 Apache-2.0`);
  }
  if (!String(config.engines?.node ?? "").includes("22")) {
    error(`${path.relative(root, file)} engines.node 应要求 Node 22`);
  }
  if (!String(config.packageManager ?? "").startsWith("pnpm@11")) {
    error(`${path.relative(root, file)} packageManager 应为 pnpm 11，实际 ${JSON.stringify(config.packageManager)}`);
  }
  for (const dep of ["electron", "electron-builder", "electron-vite"]) {
    if (!config.devDependencies?.[dep] && !config.dependencies?.[dep]) {
      error(`${path.relative(root, file)} 缺少 ${dep} 依赖`);
    }
  }

  const tag = spawnSync("git", ["describe", "--tags", "--exact-match", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  });
  if (tag.status === 0) {
    const name = tag.stdout.trim();
    if (name !== config.version && name !== `v${config.version}`) {
      error(`HEAD tag ${name} 与 package.json version ${config.version} 不一致`);
    }
  } else {
    warn(`HEAD 没有发布 tag；发布时必须 tag = ${config.version}`);
  }

  return { version: config.version };
}

async function checkArtifacts(version) {
  let outInfo;
  try {
    outInfo = await stat(outDir);
  } catch {
    error(`产物目录不存在：${path.relative(root, outDir) || "."}；先运行 just package`);
    return;
  }
  if (!outInfo.isDirectory()) {
    error(`产物路径不是目录：${path.relative(root, outDir)}`);
    return;
  }

  const { files, dirs } = await walk(outDir);
  const onDisk = new Map();
  for (const entry of files) {
    if (isArtifact(entry.rel) && !entry.rel.endsWith(".blockmap")) onDisk.set(entry.rel, entry.full);
  }

  const required = [];
  for (const platform of platforms) {
    for (const name of artifactNames(version, platform)) {
      required.push({ platform, name });
      if (![...onDisk.keys()].some((rel) => path.posix.basename(rel) === name)) {
        error(`缺少 ${platform} 必需产物 ${name}`);
      }
    }
  }

  for (const platform of platforms) {
    const [goos] = platform.split("/");
    const updateName = goos === "windows" ? "latest.yml" : goos === "darwin" ? "latest-mac.yml" : "latest-linux.yml";
    const updateFile = files.find((entry) => path.posix.basename(entry.rel) === updateName);
    if (!updateFile) {
      error(`缺少 ${platform} 更新元数据 ${updateName}`);
    } else {
      try {
        const text = await readFile(updateFile.full, "utf8");
        if (!new RegExp(`^version:\\s*${version.replace(/\./g, "\\.")}$`, "m").test(text)) {
          error(`${updateFile.rel}: 更新元数据版本不是 ${version}`);
        }
      } catch (err) {
        error(`${updateFile.rel}: 无法读取更新元数据（${err.message}）`);
      }
    }
    const key = platformKey(platform);
    const suffix = goos === "windows" ? ".exe" : "";
    const roots = dirs.filter((entry) => {
      if (entry.rel.includes("/Contents/Frameworks/")) return false;
      if (!entry.rel.split("/").includes(key) && !entry.rel.startsWith(`${key}-`)) return false;
      return entry.rel.endsWith(".app") || entry.rel.endsWith("-unpacked");
    });
    if (roots.length === 0) {
      error(`${platform}: 找不到 .app / -unpacked 目录，无法确认 resources/bin`);
      continue;
    }
    for (const entry of roots) {
      const resources = entry.rel.endsWith(".app")
        ? path.join(entry.full, "Contents", "Resources")
        : path.join(entry.full, "resources");
      for (const name of [`odela-core${suffix}`, `odela${suffix}`]) {
        try {
          const info = await stat(path.join(resources, "bin", name));
          if (!info.isFile() || info.size === 0) error(`${entry.rel}: resources/bin/${name} 为空`);
        } catch {
          error(`${entry.rel}: 缺少 resources/bin/${name}`);
        }
      }
      try {
        const update = await readFile(path.join(resources, "app-update.yml"), "utf8");
        for (const expected of ["provider: github", "owner: suj1e", "repo: odela-releases"]) {
          if (!update.includes(expected)) error(`${entry.rel}: app-update.yml 缺少 ${expected}`);
        }
      } catch {
        error(`${entry.rel}: 缺少 resources/app-update.yml`);
      }
    }
  }

  const sumsPath = path.join(outDir, "SHA256SUMS");
  let sumsText;
  try {
    sumsText = await readFile(sumsPath, "utf8");
  } catch {
    error(`缺少校验和文件 ${path.relative(root, sumsPath)}；先运行 just package`);
    return;
  }

  const listed = new Map();
  const lines = sumsText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) {
      error(`SHA256SUMS 第 ${i + 1} 行格式错误：${line}`);
      continue;
    }
    const digest = match[1].toLowerCase();
    const rel = match[2].trim();
    if (path.isAbsolute(rel) || rel.split("/").includes("..")) {
      error(`SHA256SUMS 第 ${i + 1} 行路径不安全：${rel}`);
      continue;
    }
    if (listed.has(rel)) {
      error(`SHA256SUMS 重复列出 ${rel}`);
      continue;
    }
    listed.set(rel, digest);
  }

  for (const [rel, digest] of listed) {
    const full = path.join(outDir, rel);
    let info;
    try {
      info = await stat(full);
    } catch {
      error(`SHA256SUMS 列出的 ${rel} 不存在`);
      continue;
    }
    if (!info.isFile() || info.size === 0) {
      error(`SHA256SUMS 列出的 ${rel} 不是非空文件`);
      continue;
    }
    if ((await sha256(full)) !== digest) {
      error(`${rel} 校验值不匹配`);
    }
  }

  for (const [rel] of onDisk) {
    if (!listed.has(rel)) error(`产物 ${rel} 未写入 SHA256SUMS`);
  }

  if (onDisk.size === 0) error(`产物目录 ${path.relative(root, outDir)} 中没有安装包`);
  console.log(`release-check: 检查 ${onDisk.size} 个产物，${listed.size} 条校验和`);
  for (const { platform, name } of required) console.log(`  ${platform} → ${name}`);
}

// 支持包只做结构检查：必须有版本、manifest 与日志目录；令牌、transcript、
// native session 与原始 session 文件一律不允许出现。
async function checkSupportBundle() {
  if (!supportFile) return;
  if (!existsSync(supportFile)) {
    error(`支持包不存在：${path.relative(root, supportFile)}`);
    return;
  }

  const listing = spawnSync("tar", ["-tzf", supportFile], { encoding: "utf8" });
  if (listing.status !== 0) {
    error(`无法读取支持包 ${path.relative(root, supportFile)}：${listing.stderr.trim()}`);
    return;
  }
  const entries = listing.stdout
    .split(/\r?\n/)
    .map((line) => line.replace(/^\.\//, "").trim())
    .filter(Boolean);

  if (!entries.includes("version.txt")) error("支持包缺少 version.txt");
  if (!entries.includes("manifest.json")) error("支持包缺少 manifest.json");

  const forbidden = [
    [/(^|\/)\.?[^/]*token[^/]*$/i, "token 文件"],
    [/(^|\/)native\//i, "native session 文件"],
    [/transcript/i, "transcript"],
    [/\.jsonl$/i, "transcript/事件流"],
    [/(^|\/)sessions\//i, "原始 session 文件"],
  ];
  for (const entry of entries) {
    for (const [pattern, label] of forbidden) {
      if (pattern.test(entry)) error(`支持包包含 ${label}：${entry}`);
    }
  }

  const manifest = spawnSync("tar", ["-xOzf", supportFile, "manifest.json"], { encoding: "utf8" });
  if (manifest.status === 0 && manifest.stdout.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(manifest.stdout);
    } catch (err) {
      error(`支持包 manifest.json 不是合法 JSON：${err.message}`);
      return;
    }
    for (const key of ["userData", "logs", "coreState", "coreRun", "controlRun"]) {
      if (typeof parsed.paths?.[key] !== "string") error(`支持包 manifest.paths.${key} 缺失`);
    }
    const excluded = Array.isArray(parsed.excluded) ? parsed.excluded.join(" ") : "";
    for (const item of ["tokens", "transcripts", "native"]) {
      if (!excluded.toLowerCase().includes(item)) {
        error(`支持包 manifest.excluded 未声明排除 ${item}`);
      }
    }
  }
  console.log(`release-check: 支持包 ${path.basename(supportFile)} 结构通过（${entries.length} 项）`);
}

// 公开下载只能来自 suj1e/odela-releases；源码仓库的 Releases 不公开。
const SOURCE_REPO = ["github.com", "suj1e", "odela"].join("/");
const ESCAPED_SOURCE_REPO = SOURCE_REPO.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const FORBIDDEN_RELEASE_URLS = [
  new RegExp(`${ESCAPED_SOURCE_REPO}(?!-releases)/releases`, "i"),
  new RegExp(`api\\.github\\.com/repos/${ESCAPED_SOURCE_REPO.slice("github.com/".length)}(?!-releases)/releases`, "i"),
];
const TEXT_EXTENSIONS = new Set([
  ".md", ".json", ".jsonc", ".yaml", ".yml", ".mjs", ".cjs", ".js", ".ts",
  ".go", ".html", ".astro", ".toml", ".txt", ".sh", ".ps1", ".xml",
]);
const SKIP_DIRS = new Set([
  ".git", "build", "dist", "dist-electron", "out", "node_modules", ".dev",
  "vendor", "coverage", "playwright-report",
]);

async function scanForbiddenReleaseURLs() {
  const stack = [root];
  let scanned = 0;
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (ext && !TEXT_EXTENSIONS.has(ext)) continue;
      let content;
      try {
        const info = await stat(full);
        if (info.size > 2 * 1024 * 1024) continue;
        content = await readFile(full, "utf8");
      } catch {
        continue;
      }
      if (content.includes("\u0000")) continue;
      scanned += 1;
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        if (FORBIDDEN_RELEASE_URLS.some((pattern) => pattern.test(lines[i]))) {
          error(`${path.relative(root, full)}:${i + 1} 使用源码仓库 Releases 作为下载地址：${lines[i].trim()}（应使用 suj1e/odela-releases）`);
        }
      }
    }
  }
  return scanned;
}

async function main() {
  let config = null;
  try {
    config = await checkPackageJson();
    await checkBuilderConfig(root, error);
    const scanned = await scanForbiddenReleaseURLs();
    if (config) await checkArtifacts(config.version);
    await checkSupportBundle();
    console.log(`release-check: 扫描 ${scanned} 个文本文件，检查公开下载地址`);
  } catch (err) {
    error(`检查中断：${err.message}`);
  }

  for (const message of warnings) console.warn(`release-check: WARN ${message}`);
  if (errors.length > 0) {
    for (const message of errors) console.error(`release-check: ERROR ${message}`);
    console.error(`release-check: 未通过（${errors.length} 个错误）`);
    process.exit(1);
  }
  console.log(`release-check: 通过（版本 ${config?.version ?? "未知"}，平台 ${platforms.join(",")}）`);
}

await main();

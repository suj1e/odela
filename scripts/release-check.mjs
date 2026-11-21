#!/usr/bin/env node
// 发布前检查：版本、必需产物、SHA256SUMS、公开下载地址假设。
//
// 只读检查，不构建、不签名、不上传。任何一项不满足都以非零退出并给出精确原因。
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(root, "apps", "desktop");

const RELEASE_VERSION = "0.1.0";
const DEFAULT_PLATFORMS = ["darwin/universal", "windows/amd64", "linux/amd64"];
const SUPPORTED = {
  darwin: new Set(["universal", "amd64", "arm64"]),
  linux: new Set(["amd64", "arm64"]),
  windows: new Set(["amd64", "arm64"]),
};

function usage() {
  console.log(`usage: node scripts/release-check.mjs [--platform GOOS/GOARCH,...] [--out DIR]

默认检查：${DEFAULT_PLATFORMS.join(",")}
默认产物目录：build/package`);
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
    if (goos !== "darwin" && goarch === "universal") {
      throw new Error(`只有 darwin 支持 universal：${platform}`);
    }
  }
  return [...new Set(list)];
}

const argv = process.argv.slice(2);
let platforms = DEFAULT_PLATFORMS;
let outDir = path.join(root, "build", "package");

try {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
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

function expectedArtifactName(slug, version, platform) {
  const [goos, goarch] = platform.split("/");
  if (goos === "darwin") {
    return goarch === "universal"
      ? `${slug}-${version}.dmg`
      : `${slug}-${version}-${goarch}.dmg`;
  }
  if (goos === "windows") {
    return `${slug}-setup-${version}-${goarch}.exe`;
  }
  return `${slug}-${version}-linux-${goarch}.tar.gz`;
}

// 与 package.mjs 保持一致：只认安装包与压缩包，裸可执行文件（含 bin/cored）不算。
const ARTIFACT_PATTERNS = [
  /\.dmg$/i,
  /setup[^/]*\.exe$/i,
  /\.msi$/i,
  /\.tar\.gz$/i,
  /\.tgz$/i,
  /\.zip$/i,
  /\.deb$/i,
  /\.rpm$/i,
  /\.pkg\.tar\.(zst|xz)$/i,
  /\.appimage$/i,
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

async function checkConfig() {
  const file = path.join(desktopDir, "mygo.json");
  let config;
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    error(`${path.relative(root, file)} 无法读取或不是合法 JSON：${err.message}`);
    return null;
  }
  if (config.version !== RELEASE_VERSION) {
    error(`${path.relative(root, file)} version 是 ${JSON.stringify(config.version)}，M1 发布要求 ${RELEASE_VERSION}`);
  }
  if (!config.slug && !config.name) {
    error(`${path.relative(root, file)} 缺少 slug/name，无法推导产物名`);
  }
  const updates = config.updates;
  if (updates && typeof updates === "object" && updates.github) {
    const repo = typeof updates.github === "string"
      ? updates.github
      : updates.github.repo ?? updates.github.owner;
    if (repo && repo !== "suj1e/odela-releases") {
      error(`mygo.json updates.github 指向 ${JSON.stringify(repo)}；公开更新/下载只能指向 suj1e/odela-releases`);
    }
  }
  return { slug: config.slug ?? config.name ?? "odela", version: config.version };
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
const SKIP_DIRS = new Set([".git", "build", "dist", "node_modules", ".dev", ".mygo", ".prototypes", "vendor"]);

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
      // 有未知扩展名的不扫；无扩展名的（justfile、LICENSE 等）按文本处理。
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

async function checkArtifacts(config) {
  let outInfo;
  try {
    outInfo = await stat(outDir);
  } catch {
    error(`产物目录不存在：${path.relative(root, outDir) || "."}；先运行 node scripts/package.mjs`);
    return;
  }
  if (!outInfo.isDirectory()) {
    error(`产物路径不是目录：${path.relative(root, outDir)}`);
    return;
  }

  const { files, dirs } = await walk(outDir);
  const onDisk = new Map();
  for (const entry of files) {
    if (isArtifact(entry.rel)) onDisk.set(entry.rel, entry.full);
  }

  const required = [];
  for (const platform of platforms) {
    const name = expectedArtifactName(config.slug, config.version, platform);
    required.push({ platform, name });
    const found = [...onDisk.keys()].some((rel) => path.posix.basename(rel) === name);
    if (!found) {
      error(`缺少 ${platform} 必需产物 ${name}`);
    }
  }

  for (const { full, rel } of dirs.filter((entry) => entry.rel.endsWith(".app"))) {
    const cored = path.join(full, "Contents", "Resources", "bin", "cored");
    try {
      const info = await stat(cored);
      if (!info.isFile() || info.size === 0) {
        error(`${rel} 内的 Contents/Resources/bin/cored 为空`);
      }
    } catch {
      error(`${rel} 缺少 Contents/Resources/bin/cored（core 未随包）`);
    }
  }

  const sumsPath = path.join(outDir, "SHA256SUMS");
  let sumsText;
  try {
    sumsText = await readFile(sumsPath, "utf8");
  } catch {
    error(`缺少校验和文件 ${path.relative(root, sumsPath)}；先运行 node scripts/package.mjs`);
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
    const actual = await sha256(full);
    if (actual !== digest) {
      error(`${rel} 校验值不匹配：SHA256SUMS=${digest}，实际=${actual}`);
    }
  }

  for (const [rel] of onDisk) {
    if (!listed.has(rel)) error(`产物 ${rel} 未写入 SHA256SUMS`);
  }

  if (onDisk.size === 0 && errors.length === 0) {
    error(`产物目录 ${path.relative(root, outDir)} 中没有安装包或压缩包`);
  }
  console.log(`release-check: 检查 ${onDisk.size} 个产物，${listed.size} 条校验和`);
  for (const { platform, name } of required) {
    console.log(`  ${platform} → ${name}`);
  }
}

async function main() {
  try {
    const config = await checkConfig();
    const scanned = await scanForbiddenReleaseURLs();
    if (config) await checkArtifacts(config);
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
  console.log(`release-check: 通过（版本 ${RELEASE_VERSION}，平台 ${platforms.join(",")}）`);
}

await main();

#!/usr/bin/env node
// 发布前检查：版本/tag 一致性、electron-builder updater/publish 配置、安装包与
// latest*.yml/blockmap/SHA256SUMS 一致性、随包 odelad/odela（含 --version）、
// app-update.yml、app.asar 关键文件与禁入内容。
// 只读检查，不构建、不上传；任何一项不满足非零退出并给出精确原因。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, createReadStream, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expectedReleaseAssets, feedNameFor, isReleaseAssetName, verifyUpdaterFeed } from "./updater-feed.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(root, "apps", "desktop");
const HOST_GOOS = process.platform === "win32" ? "windows" : process.platform;
const HOST_GOARCH = process.arch === "x64" ? "amd64" : process.arch;
const HOST_PLATFORM = `${HOST_GOOS}/${HOST_GOARCH}`;

const SUPPORTED = {
  windows: new Set(["amd64"]),
  darwin: new Set(["arm64"]),
  linux: new Set(["amd64"]),
};

function defaultPlatform() {
  if (SUPPORTED[HOST_GOOS]?.has(HOST_GOARCH)) return HOST_PLATFORM;
  if (HOST_GOOS === "darwin" && HOST_GOARCH === "amd64") return "darwin/arm64";
  return HOST_PLATFORM;
}

function usage() {
  console.log(`usage: node scripts/release-check.mjs [--platform GOOS/GOARCH] [--out DIR]

默认平台：${defaultPlatform()}；默认产物目录：build/desktop
支持：windows/amd64、darwin/arm64、linux/amd64`);
}

function parsePlatform(value) {
  const platform = value.trim();
  const [goos, goarch, extra] = platform.split("/");
  if (!goos || !goarch || extra !== undefined) {
    throw new Error(`无法识别的平台 ${JSON.stringify(platform)}，应为 GOOS/GOARCH`);
  }
  if (!SUPPORTED[goos]?.has(goarch)) {
    throw new Error(`不支持的平台 ${platform}`);
  }
  return platform;
}

const argv = process.argv.slice(2);
let platform = defaultPlatform();
let outDir = path.join(root, "build", "desktop");
try {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    } else if (arg === "--platform") {
      if (i + 1 >= argv.length) throw new Error("--platform 需要参数");
      platform = parsePlatform(argv[(i += 1)]);
    } else if (arg.startsWith("--platform=")) {
      platform = parsePlatform(arg.slice("--platform=".length));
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
const error = (message) => errors.push(message);
const warn = (message) => warnings.push(message);
const [goos, goarch] = platform.split("/");
const exeSuffix = goos === "windows" ? ".exe" : "";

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

function stripYamlComments(text) {
  return text
    .split(/\r?\n/)
    .map((line) => (line.trimStart().startsWith("#") ? "" : line))
    .join("\n");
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
  if (!/^0\.1\.\d+$/.test(config.version ?? "")) {
    error(`${path.relative(root, file)} version 应为 0.1.N，实际 ${JSON.stringify(config.version)}`);
  }
  if (config.name !== "odela-desktop") {
    error(`${path.relative(root, file)} name 应为 odela-desktop`);
  }
  if (config.main !== "./out/main/index.js") {
    error(`${path.relative(root, file)} main 应为 ./out/main/index.js`);
  }
  if (!String(config.packageManager ?? "").startsWith("pnpm@11.")) {
    error(`${path.relative(root, file)} packageManager 应为 pnpm@11`);
  }
  for (const dep of ["electron", "electron-builder", "electron-vite"]) {
    if (!config.devDependencies?.[dep] && !config.dependencies?.[dep]) {
      error(`${path.relative(root, file)} 缺少 ${dep} 依赖`);
    }
  }
  if (!config.dependencies?.["electron-updater"]) {
    error(`${path.relative(root, file)} dependencies 必须包含 electron-updater（应用内自动更新 runtime 依赖）`);
  }

  const ref = process.env.GITHUB_REF ?? "";
  const refName = process.env.GITHUB_REF_NAME ?? "";
  if (ref.startsWith("refs/tags/")) {
    const tag = ref.slice("refs/tags/".length);
    if (tag !== `v${config.version}`) {
      error(`GITHUB_REF tag ${tag} 与 package.json version ${config.version} 不一致（应为 v${config.version}）`);
    }
  } else if (!ref && refName.startsWith("v")) {
    if (refName !== `v${config.version}`) {
      error(`GITHUB_REF_NAME ${refName} 与 package.json version ${config.version} 不一致`);
    }
  }
  return config;
}

async function checkBuilderConfig() {
  const file = path.join(desktopDir, "electron-builder.yml");
  let raw;
  try {
    raw = await readFile(file, "utf8");
  } catch (err) {
    error(`${path.relative(root, file)} 无法读取：${err.message}`);
    return;
  }
  const text = stripYamlComments(raw);
  const require = (pattern, label) => {
    if (!pattern.test(text)) error(`${path.relative(root, file)} 缺少 ${label}`);
  };
  require(/^appId:\s*com\.odela\.desktop\s*$/m, "appId com.odela.desktop");
  require(/^productName:\s*odela\s*$/m, "productName odela");
  require(/^npmRebuild:\s*false\s*$/m, "npmRebuild: false");
  require(/^asar:\s*true\s*$/m, "asar: true");
  require(/output:\s*\.\.\/\.\.\/build\/desktop/, "directories.output ../../build/desktop");
  require(/buildResources:\s*resources\s*$/m, "directories.buildResources resources");
  require(/^\s*icon:\s*icon\.icon\s*$/m, "macOS icon.icon");
  if (!existsSync(path.join(desktopDir, "resources", "icon.icon"))) {
    error("缺少 apps/desktop/resources/icon.icon");
  }
  require(/^\s*icon:\s*icon\.ico\s*$/m, "Windows icon.ico");
  require(/^\s*icon:\s*icon-linux\.png\s*$/m, "Linux icon-linux.png");
  require(/^\s*-\s*out\/\*\*\/\*\s*$/m, "files 包含 out/**/*");
  require(/^\s*-\s*package\.json\s*$/m, "files 包含 package.json");
  require(/from:\s*build\/bin/, "extraResources from build/bin");
  require(/to:\s*bin\s*$/m, "extraResources to bin");
  require(/from:\s*build\/skill/, "extraResources from build/skill");
  require(/to:\s*skill\s*$/m, "extraResources to skill");
  require(/from:\s*resources\/icon\.ico/, "extraResources icon.ico");
  require(/to:\s*icon\.ico\s*$/m, "extraResources to icon.ico");
  require(/from:\s*resources\/icon-linux\.png/, "extraResources icon-linux.png");
  require(/to:\s*icon-linux\.png\s*$/m, "extraResources to icon-linux.png");
  require(/from:\s*\.\.\/\.\.\/CHANGELOG\.md/, "extraResources CHANGELOG.md");
  require(/^\s*-\s*dmg\s*$/m, "macOS dmg target");
  require(/^\s*-\s*zip\s*$/m, "macOS zip target（自动更新）");
  require(/^\s*-\s*nsis\s*$/m, "Windows nsis target");
  require(/^\s*-\s*AppImage\s*$/m, "Linux AppImage target");
  require(/include:\s*\S*installer\.nsh\s*$/m, "nsis.include installer.nsh");
  require(/^publish:\s*$/m, "publish 配置");
  require(/provider:\s*github\s*$/m, "publish provider github");
  require(/owner:\s*suj1e\s*$/m, "publish owner suj1e");
  require(/repo:\s*odela-releases\s*$/m, "publish repo odela-releases");
  require(/releaseType:\s*release\s*$/m, "publish releaseType release");
  if (/^\s*differentialPackage:\s*false\s*$/m.test(text)) {
    error(`${path.relative(root, file)} nsis.differentialPackage 不能为 false（自动更新需要 blockmap）`);
  }
  if (/^\s*-\s*["']?!\*\*\/\*["']?\s*$/m.test(text)) {
    error(`${path.relative(root, file)} files 不应排除全部 node_modules（electron-updater 需要随包）`);
  }
  const nsh = path.join(root, "scripts", "nsis", "installer.nsh");
  if (!existsSync(nsh)) {
    error("缺少 scripts/nsis/installer.nsh");
  } else {
    const script = await readFile(nsh, "utf8");
    for (const name of ["odela.exe", "odela-core.exe", "relay.exe", "odelad.exe"]) {
      if (!script.includes(name)) error(`scripts/nsis/installer.nsh 未包含进程名 ${name}`);
    }
    if (!/ExecutablePath/.test(script) || !/StartsWith/.test(script)) {
      error("scripts/nsis/installer.nsh 必须按可执行文件路径过滤进程（避免误杀无关进程）");
    }
  }
}

async function checkArtifacts(version) {
  if (!existsSync(outDir)) {
    error(`产物目录不存在：${path.relative(root, outDir) || "."}；先运行 scripts/package.mjs`);
    return;
  }
  const { files } = await walk(outDir);
  const expected = expectedReleaseAssets(goos, goarch, version);
  const topLevel = new Map(files.filter((entry) => !entry.rel.includes("/")).map((entry) => [entry.rel, entry.full]));
  for (const name of expected) {
    const full = topLevel.get(name);
    if (!full) {
      error(`缺少 ${platform} 必需资产 ${name}`);
      continue;
    }
    const info = await stat(full);
    if (!info.isFile() || info.size === 0) error(`资产 ${name} 为空`);
    else console.log(`release-check: 资产 ${name} (${info.size} bytes)`);
  }
  for (const name of topLevel.keys()) {
    if (isReleaseAssetName(name) && !expected.includes(name)) error(`产物目录包含未预期资产 ${name}`);
  }

  const feedErrors = [];
  const feed = await verifyUpdaterFeed({
    goos,
    goarch,
    version,
    outDir,
    report: (message) => feedErrors.push(message),
  });
  for (const message of feedErrors) error(message);
  if (feed) console.log(`release-check: updater feed ${feedNameFor(goos)} → ${feed.path}`);

  const sumsPath = path.join(outDir, "SHA256SUMS");
  let sumsText;
  try {
    sumsText = await readFile(sumsPath, "utf8");
  } catch {
    error(`缺少校验和文件 ${path.relative(root, sumsPath)}`);
    return;
  }
  const listed = new Map();
  for (const [i, line] of sumsText.split(/\r?\n/).entries()) {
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
    if (listed.has(rel)) error(`SHA256SUMS 重复列出 ${rel}`);
    listed.set(rel, digest);
  }
  for (const [rel, digest] of listed) {
    const full = path.join(outDir, rel);
    try {
      const info = await stat(full);
      if (!info.isFile() || info.size === 0) error(`SHA256SUMS 列出的 ${rel} 不是非空文件`);
      else if ((await sha256(full)) !== digest) error(`${rel} 校验值不匹配`);
    } catch {
      error(`SHA256SUMS 列出的 ${rel} 不存在`);
    }
  }
  for (const name of expected) {
    if (!listed.has(name)) error(`必需资产 ${name} 未写入 SHA256SUMS`);
  }
  for (const [name] of topLevel) {
    if (isReleaseAssetName(name) && !listed.has(name)) error(`资产 ${name} 未写入 SHA256SUMS`);
  }
}
// 递归收集 apps/desktop 生产依赖闭合（dependencies + 传递依赖），用于校验 asar node_modules 完整。
function productionDependencyNames(desktopDirPath, desktopPackage) {
  const names = new Set();
  const visit = (fromFile, deps) => {
    for (const dep of Object.keys(deps ?? {})) {
      if (names.has(dep)) continue;
      names.add(dep);
      try {
        const pkgFile = createRequire(fromFile).resolve(`${dep}/package.json`);
        const pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
        visit(pkgFile, pkg.dependencies);
      } catch (err) {
        warn(`无法解析生产依赖 ${dep} 的 package.json：${err.message}`);
      }
    }
  };
  const rootPkg = path.join(desktopDirPath, "package.json");
  visit(rootPkg, desktopPackage?.dependencies);
  return [...names].sort();
}

function readAsarEntries(archive) {
  const fd = openSync(archive, "r");
  try {
    const sizeBuf = Buffer.alloc(8);
    if (readSync(fd, sizeBuf, 0, 8, 0) !== 8) throw new Error("无法读取 asar header size");
    const headerSize = sizeBuf.readUInt32LE(4);
    const headerBuf = Buffer.alloc(headerSize);
    if (readSync(fd, headerBuf, 0, headerSize, 8) !== headerSize) {
      throw new Error("无法读取 asar header");
    }
    const payloadSize = headerBuf.readUInt32LE(0);
    const pickleHeaderSize = headerBuf.length - payloadSize;
    const stringLength = headerBuf.readUInt32LE(pickleHeaderSize);
    const start = pickleHeaderSize + 4;
    const json = headerBuf.subarray(start, start + stringLength).toString("utf8");
    const paths = [];
    const visit = (node, prefix) => {
      for (const [name, child] of Object.entries(node.files ?? {})) {
        const entry = prefix ? `${prefix}/${name}` : name;
        if (child.files) visit(child, entry);
        else paths.push(entry);
      }
    };
    visit(JSON.parse(json), "");
    return paths;
  } finally {
    closeSync(fd);
  }
}

function checkPackagedBinary(binary, name, version, execute) {
  let info;
  try {
    info = statSync(binary);
  } catch {
    error(`缺少随包二进制 ${path.relative(root, binary)}`);
    return;
  }
  if (!info.isFile() || info.size === 0) {
    error(`随包二进制为空 ${path.relative(root, binary)}`);
    return;
  }
  if (!execute) {
    warn(`跳过执行 ${path.basename(binary)} --version（主机 ${HOST_PLATFORM} ≠ 目标 ${platform}）`);
    return;
  }
  const result = spawnSync(binary, ["--version"], { encoding: "utf8", windowsHide: true });
  if (result.error || result.status !== 0) {
    error(`${path.relative(root, binary)} --version 失败：${(result.stderr ?? "").trim() || result.error?.message}`);
    return;
  }
  const line = result.stdout.trim().split(/\r?\n/).pop().trim();
  if (line !== `${name} ${version}`) {
    error(`${path.relative(root, binary)} --version 输出 ${JSON.stringify(line)}，期望 "${name} ${version}"`);
  }
}

async function checkPackagedLayout(version, desktopPackage) {
  const skillSource = path.join(root, "apps", "cli", "skill", "odela", "SKILL.md");
  let expectedSkill = null;
  try {
    expectedSkill = await readFile(skillSource);
  } catch (err) {
    error(`无法读取 skill 源 ${path.relative(root, skillSource)}：${err.message}`);
  }
  const { dirs } = await walk(outDir);
  const roots = dirs.filter((entry) => {
    if (entry.rel.includes("/Contents/Frameworks/")) return false;
    return entry.rel.endsWith(".app") || entry.rel.endsWith("-unpacked");
  });
  if (roots.length === 0) {
    error("找不到 .app / -unpacked 目录，无法校验 resources/bin 与 app.asar");
    return;
  }
  const execute = platform === HOST_PLATFORM;
  for (const entry of roots) {
    const resources = entry.rel.endsWith(".app")
      ? path.join(entry.full, "Contents", "Resources")
      : path.join(entry.full, "resources");
    for (const name of ["odelad", "odela"]) {
      checkPackagedBinary(path.join(resources, "bin", `${name}${exeSuffix}`), name, version, execute);
    }
    const skillFile = path.join(resources, "skill", "odela", "SKILL.md");
    try {
      const installed = await readFile(skillFile);
      if (installed.length === 0) error(`${entry.rel}: resources/skill/odela/SKILL.md 为空`);
      else if (expectedSkill && !installed.equals(expectedSkill)) {
        error(`${entry.rel}: resources/skill/odela/SKILL.md 与仓库源内容不一致`);
      } else {
        console.log(`release-check: ${entry.rel} → resources/skill/odela/SKILL.md (${installed.length} bytes)`);
      }
    } catch {
      error(`${entry.rel}: 缺少 resources/skill/odela/SKILL.md`);
    }
    for (const file of ["icon.ico", "icon-linux.png", "CHANGELOG.md"]) {
      const full = path.join(resources, file);
      let info;
      try {
        info = await stat(full);
      } catch {
        error(`${entry.rel}: 缺少 resources/${file}`);
        continue;
      }
      if (!info.isFile() || info.size === 0) error(`${entry.rel}: resources/${file} 为空`);
    }
    try {
      const update = await readFile(path.join(resources, "app-update.yml"), "utf8");
      for (const expected of ["provider: github", "owner: suj1e", "repo: odela-releases"]) {
        if (!update.includes(expected)) error(`${entry.rel}: app-update.yml 缺少 ${expected}`);
      }
    } catch {
      error(`${entry.rel}: 缺少 resources/app-update.yml（检查 publish 配置）`);
    }
    const asarPath = path.join(resources, "app.asar");
    let entries;
    try {
      entries = readAsarEntries(asarPath);
    } catch (err) {
      error(`${entry.rel}: 无法读取 app.asar：${err.message}`);
      continue;
    }
    for (const required of ["out/main/index.js", "out/preload/index.js", "package.json"]) {
      if (!entries.includes(required)) error(`${entry.rel}: app.asar 缺少 ${required}`);
    }
    if (!entries.includes("node_modules/electron-updater/package.json")) {
      error(`${entry.rel}: app.asar 缺少 node_modules/electron-updater（electron-updater 需在 dependencies 并随包）`);
    }
    for (const dep of productionDependencyNames(desktopDir, desktopPackage)) {
      if (!entries.some((item) => item.endsWith(`node_modules/${dep}/package.json`))) {
        error(`${entry.rel}: 生产依赖 ${dep} 未打进 app.asar/node_modules`);
      }
    }
    for (const item of entries) {
      // 生产依赖（如 electron-updater 及其传递依赖）随 asar/node_modules 打包；跳过上游包内部文件。
      if (item.startsWith("node_modules/")) continue;
      if (item.startsWith("out/smoke/")) error(`${entry.rel}: app.asar 不应包含 smoke 残留 ${item}`);
      else if (/(^|\/)src\//.test(item)) error(`${entry.rel}: app.asar 不应包含源码 ${item}`);
      else if (/prototype/i.test(item)) error(`${entry.rel}: app.asar 不应包含原型文件 ${item}`);
      else if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(item) || /vitest\.config/.test(item)) {
        error(`${entry.rel}: app.asar 不应包含测试文件 ${item}`);
      }
    }
    console.log(`release-check: ${entry.rel} → resources/bin + app.asar (${entries.length} 项)`);
  }
}

async function main() {
  const desktopPackage = await checkPackageJson();
  await checkBuilderConfig();
  if (desktopPackage) {
    const version = desktopPackage.version;
    await checkArtifacts(version);
    await checkPackagedLayout(version, desktopPackage);
  }
  for (const message of warnings) console.warn(`release-check: WARN ${message}`);
  if (errors.length > 0) {
    for (const message of errors) console.error(`release-check: ERROR ${message}`);
    console.error(`release-check: 未通过（${errors.length} 个错误）`);
    process.exit(1);
  }
  console.log(`release-check: 通过（版本 ${desktopPackage?.version ?? "未知"}，平台 ${platform}）`);
}

await main();

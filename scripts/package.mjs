#!/usr/bin/env node
// 生成 odela 桌面安装包：先带版本构建 odelad/odela，再 electron-vite build +
// electron-builder 打包，最后校验随包二进制与产物并写 SHA256SUMS。
//
// 一次只打一个平台，且必须与当前主机的 OS 一致（electron-builder 不做跨 OS 打包）；
// 同 OS 下可交叉架构（例如 macOS x64 runner 打 darwin/arm64）。
// 启用 electron-updater 自动更新：产物包含 latest*.yml 与 blockmap，随包生成 app-update.yml。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { chmod, cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expectedReleaseAssets, verifyUpdaterFeed } from "./updater-feed.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(root, "apps", "desktop");
const coreDir = path.join(root, "apps", "core");
const cliDir = path.join(root, "apps", "cli");
const buildDir = path.join(root, "build");
const stageDir = path.join(desktopDir, "build", "bin");
const skillSource = path.join(cliDir, "skill", "odela", "SKILL.md");
const skillStageDir = path.join(desktopDir, "build", "skill");

const SUPPORTED = {
  windows: new Set(["amd64"]),
  darwin: new Set(["arm64"]),
  linux: new Set(["amd64"]),
};

// process.platform 用 win32，Go 的 GOOS 用 windows；arch 用 x64 -> amd64。
const HOST_GOOS = process.platform === "win32" ? "windows" : process.platform;
const HOST_GOARCH = process.arch === "x64" ? "amd64" : process.arch;
const HOST_PLATFORM = `${HOST_GOOS}/${HOST_GOARCH}`;

function defaultPlatform() {
  if (SUPPORTED[HOST_GOOS]?.has(HOST_GOARCH)) return HOST_PLATFORM;
  if (HOST_GOOS === "darwin" && HOST_GOARCH === "amd64") return "darwin/arm64";
  return HOST_PLATFORM;
}

function usage() {
  console.log(`usage: node scripts/package.mjs [--platform GOOS/GOARCH] [--out DIR] [--install]

默认平台：${defaultPlatform()}（当前主机 ${HOST_PLATFORM}）
支持：windows/amd64、darwin/arm64、linux/amd64
产物目录：build/desktop（可用 --out 覆盖）
--install：打包前执行 pnpm --dir apps/desktop install --frozen-lockfile`);
}

function fail(message) {
  console.error(`package: ${message}`);
  process.exit(1);
}

function parsePlatform(value) {
  const platform = value.trim();
  const [goos, goarch, extra] = platform.split("/");
  if (!goos || !goarch || extra !== undefined) {
    fail(`无法识别的平台 ${JSON.stringify(platform)}，应为 GOOS/GOARCH，例如 windows/amd64`);
  }
  if (!SUPPORTED[goos]?.has(goarch)) {
    const supported = Object.entries(SUPPORTED)
      .flatMap(([os, archs]) => [...archs].map((arch) => `${os}/${arch}`))
      .join("、");
    fail(`不支持的平台 ${platform}；支持 ${supported}`);
  }
  if (goos !== HOST_GOOS) {
    fail(`electron-builder 只能在当前主机 OS 打包；本机是 ${HOST_GOOS}，请求 ${platform}`);
  }
  return platform;
}

function electronArch(goarch) {
  return goarch === "amd64" ? "x64" : "arm64";
}

const argv = process.argv.slice(2);
let platform = defaultPlatform();
let outDir = path.join(buildDir, "desktop");
let install = false;

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--") continue;
  if (arg === "--help" || arg === "-h") {
    usage();
    process.exit(0);
  } else if (arg === "--platform") {
    if (i + 1 >= argv.length) fail("--platform 需要参数");
    platform = parsePlatform(argv[(i += 1)]);
  } else if (arg.startsWith("--platform=")) {
    platform = parsePlatform(arg.slice("--platform=".length));
  } else if (arg === "--out") {
    if (i + 1 >= argv.length) fail("--out 需要参数");
    outDir = path.resolve(root, argv[(i += 1)]);
  } else if (arg.startsWith("--out=")) {
    outDir = path.resolve(root, arg.slice("--out=".length));
  } else if (arg === "--install") {
    install = true;
  } else {
    fail(`未知参数 ${JSON.stringify(arg)}（见 --help）`);
  }
}

function run(command, args, options = {}) {
  console.log(`package: ${[command, ...args].join(" ")}`);
  const result = spawnSync(command, args, {
    stdio: "inherit",
    cwd: root,
    windowsHide: true,
    ...options,
  });
  if (result.error) throw new Error(`${command} 无法启动：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${[command, ...args].join(" ")} 退出码 ${result.status}（cwd ${options.cwd ?? root}）`);
  }
}

// pnpm 在 Windows 上通常是 .cmd shim，需要 cmd.exe；含空格的路径参数要显式加引号。
function quoteWindowsArg(arg) {
  if (!/[\s"&|<>^()]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

function runPnpm(args, options = {}) {
  if (process.platform !== "win32") return run("pnpm", args, options);
  return run("pnpm", args.map(quoteWindowsArg), { shell: true, ...options });
}

async function readVersion() {
  const file = path.join(desktopDir, "package.json");
  let config;
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    throw new Error(`无法读取 ${path.relative(root, file)}：${error.message}`);
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(config.version ?? "")) {
    throw new Error(`${path.relative(root, file)} version 不是合法版本号：${JSON.stringify(config.version)}`);
  }
  if (config.name !== "odela-desktop") {
    throw new Error(`${path.relative(root, file)} name 应为 odela-desktop，实际 ${JSON.stringify(config.name)}`);
  }
  return config.version;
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

function expectedVersionLine(name, version) {
  return `${name} ${version}`;
}

function checkBinary(binary, name, version, { execute }) {
  let info;
  try {
    info = statSync(binary);
  } catch {
    throw new Error(`缺少二进制 ${path.relative(root, binary)}`);
  }
  if (!info.isFile() || info.size === 0) {
    throw new Error(`二进制为空 ${path.relative(root, binary)}`);
  }
  if (!execute) {
    console.log(`package: 跳过执行校验 ${path.relative(root, binary)}（目标架构与主机不同）`);
    return;
  }
  const result = spawnSync(binary, ["--version"], { encoding: "utf8", windowsHide: true });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${path.relative(root, binary)} --version 失败（exit ${result.status}）：${(result.stderr ?? "").trim() || result.error?.message}`,
    );
  }
  const output = result.stdout.trim().split(/\r?\n/).pop().trim();
  const want = expectedVersionLine(name, version);
  if (output !== want) {
    throw new Error(`${path.relative(root, binary)} --version 输出 ${JSON.stringify(output)}，期望 ${JSON.stringify(want)}`);
  }
}

async function buildGo(moduleDir, pkg, target, ldflags, goos, goarch) {
  await rm(target, { force: true });
  await mkdir(path.dirname(target), { recursive: true });
  run("go", ["build", "-trimpath", "-ldflags", ldflags, "-o", target, pkg], {
    cwd: moduleDir,
    env: { ...process.env, GOOS: goos, GOARCH: goarch, CGO_ENABLED: "0", GOWORK: "off" },
  });
  await chmod(target, 0o755);
  await stat(target);
}

async function checkPackagedLayout(goos, version, sameHost) {
  const { dirs } = await walk(outDir);
  const roots = dirs.filter((entry) => {
    if (entry.rel.includes("/Contents/Frameworks/")) return false;
    return entry.rel.endsWith(".app") || entry.rel.endsWith("-unpacked");
  });
  if (roots.length === 0) throw new Error("产物中没有 .app 或 -unpacked 目录，无法校验随包二进制与 app.asar");
  const suffix = goos === "windows" ? ".exe" : "";
  for (const entry of roots) {
    const resources = entry.rel.endsWith(".app")
      ? path.join(entry.full, "Contents", "Resources")
      : path.join(entry.full, "resources");
    for (const name of ["odelad", "odela"]) {
      const binary = path.join(resources, "bin", `${name}${suffix}`);
      checkBinary(binary, name, version, { execute: sameHost });
    }
    const asar = path.join(resources, "app.asar");
    try {
      const info = await stat(asar);
      if (!info.isFile() || info.size === 0) throw new Error("empty");
      console.log(`package: 校验 ${path.relative(outDir, asar)} (${info.size} bytes)`);
    } catch {
      throw new Error(`${entry.rel}: 缺少非空 resources/app.asar`);
    }
    try {
      const update = await readFile(path.join(resources, "app-update.yml"), "utf8");
      for (const expected of ["provider: github", "owner: suj1e", "repo: odela-releases"]) {
        if (!update.includes(expected)) throw new Error(`app-update.yml 缺少 ${expected}`);
      }
    } catch (err) {
      throw new Error(`${entry.rel}: resources/app-update.yml 无效：${err.message}`);
    }
  }
}

const [goos, goarch] = platform.split("/");
const exeSuffix = goos === "windows" ? ".exe" : "";
const sameHost = platform === HOST_PLATFORM;

let exitCode = 0;

try {
  const version = await readVersion();
  console.log(`package: odela ${version} → ${platform}`);
  console.log(`package: 输出目录 ${path.relative(root, outDir) || "."}`);

  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });
  await rm(skillStageDir, { recursive: true, force: true });
  await mkdir(path.join(skillStageDir, "odela"), { recursive: true });
  try {
    await stat(skillSource);
  } catch {
    throw new Error(`缺少 ${path.relative(root, skillSource)}`);
  }
  await cp(skillSource, path.join(skillStageDir, "odela", "SKILL.md"));
  console.log(`package: skill → ${path.relative(root, path.join(skillStageDir, "odela", "SKILL.md"))}`);

  const binDir = path.join(buildDir, "bin", `${goos}-${goarch}`);
  await rm(binDir, { recursive: true, force: true });
  await mkdir(binDir, { recursive: true });

  const coreLdflags = `-s -w -X main.version=${version}`;
  const cliLdflags = `-s -w -X github.com/suj1e/odela/apps/cli/internal/version.Version=${version}`;
  const coreBin = path.join(binDir, `odelad${exeSuffix}`);
  const cliBin = path.join(binDir, `odela${exeSuffix}`);
  await buildGo(coreDir, "./cmd/odelad", coreBin, coreLdflags, goos, goarch);
  await buildGo(cliDir, "./cmd/odela", cliBin, cliLdflags, goos, goarch);
  checkBinary(coreBin, "odelad", version, { execute: sameHost });
  checkBinary(cliBin, "odela", version, { execute: sameHost });
  console.log(`package: bin → ${path.relative(root, coreBin)}、${path.relative(root, cliBin)}`);

  await cp(coreBin, path.join(stageDir, `odelad${exeSuffix}`));
  await cp(cliBin, path.join(stageDir, `odela${exeSuffix}`));
  await chmod(path.join(stageDir, `odelad${exeSuffix}`), 0o755);
  await chmod(path.join(stageDir, `odela${exeSuffix}`), 0o755);

  if (install) runPnpm(["--dir", desktopDir, "install", "--frozen-lockfile"], { cwd: root });
  // 清理上次构建产物（例如 smoke 截图），避免 out/smoke 之类残留被打进 asar。
  await rm(path.join(desktopDir, "out"), { recursive: true, force: true });
  runPnpm(["--dir", desktopDir, "run", "build"], { cwd: root });

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const platformFlag = { darwin: "--mac", windows: "--win", linux: "--linux" }[goos];
  const archFlag = electronArch(goarch) === "x64" ? "--x64" : "--arm64";
  // 直接通过 Node 调 electron-builder CLI：不经 shell，路径含空格也安全。
  const builderCli = path.join(desktopDir, "node_modules", "electron-builder", "cli.js");
  run(
    process.execPath,
    [
      builderCli,
      platformFlag,
      archFlag,
      "--publish",
      "never",
      `--config.directories.output=${outDir}`,
    ],
    {
      cwd: desktopDir,
      env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: process.env.CSC_IDENTITY_AUTO_DISCOVERY ?? "false" },
    },
  );

  if (goos === "darwin") {
    const { dirs } = await walk(outDir);
    const apps = dirs.filter((entry) => entry.rel.endsWith(".app") && !entry.rel.includes("/Contents/Frameworks/"));
    if (apps.length === 0) throw new Error("没有 .app 目录，无法校验 macOS 签名");
    for (const app of apps) {
      run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", app.full], { cwd: root });
    }
  }

  await checkPackagedLayout(goos, version, sameHost);

  const feedErrors = [];
  await verifyUpdaterFeed({
    goos,
    goarch,
    version,
    outDir,
    report: (message) => feedErrors.push(message),
  });
  if (feedErrors.length > 0) throw new Error(feedErrors.join("；"));

  const assets = expectedReleaseAssets(goos, goarch, version);
  const entries = [];
  for (const name of assets) {
    const full = path.join(outDir, name);
    let info;
    try {
      info = await stat(full);
    } catch {
      throw new Error(`缺少预期产物 ${name}`);
    }
    if (!info.isFile() || info.size === 0) throw new Error(`产物为空 ${name}`);
    const digest = await sha256(full);
    entries.push({ name, size: info.size, digest });
    console.log(`package: 产物 ${name} (${info.size} bytes)`);
    console.log(`package: sha256 ${digest}`);
  }
  const sumsPath = path.join(outDir, "SHA256SUMS");
  await writeFile(
    sumsPath,
    entries.map((entry) => `${entry.digest}  ${entry.name}`).join("\n") + "\n",
    "utf8",
  );
  console.log(`package: 校验和 ${path.relative(root, sumsPath)}（${entries.length} 个资产）`);
  console.log(
    goos === "darwin"
      ? "package: 完成（macOS ad-hoc 签名，未公证；含 updater feed）"
      : "package: 完成（未签名；含 updater feed）",
  );
} catch (error) {
  console.error(`package: 失败：${error.message}`);
  exitCode = 1;
} finally {
  await rm(stageDir, { recursive: true, force: true });
  await rm(skillStageDir, { recursive: true, force: true });
}

process.exit(exitCode);

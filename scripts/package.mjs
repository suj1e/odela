#!/usr/bin/env node
// 生成 Electron 安装包：macOS 做 ad-hoc 签名，Windows/Linux 未签名。
//
// 1. 为本机目标平台交叉/本机编译 core 与 CLI：
//      build/core/<goos>-<goarch>/cored
//      build/cli/<goos>-<goarch>/odela[.exe]
// 2. 把两个可执行文件暂存到 apps/desktop/build/bin，electron-builder 通过
//    extraResources 放进安装包的 resources/bin。
// 3. 用 electron-vite 构建 apps/desktop/out，再调用 electron-builder。
// 4. 对安装包写 SHA256SUMS，打印路径、大小与校验值。
//
// 一次只打一个平台：electron-builder 不做真正的跨平台打包。macOS 只做
// ad-hoc 签名，不公证；不上传、不写发布仓库。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(root, "apps", "desktop");
const coreDir = path.join(root, "apps", "core");
const cliDir = path.join(root, "apps", "cli");
const relayDir = path.join(root, "apps", "relay");
const buildDir = path.join(root, "build");
const stageDir = path.join(desktopDir, "build", "bin");
const mobileApk = path.join(root, "apps", "mobile", "dist", "odela-mobile.apk");
const stagedApk = path.join(desktopDir, "build", "mobile", "mobile.apk");
const pnpm = "pnpm";

const SUPPORTED = {
  darwin: new Set(["amd64", "arm64"]),
  linux: new Set(["amd64", "arm64"]),
  windows: new Set(["amd64", "arm64"]),
};
// process.platform 用 win32，Go 的 GOOS 用 windows。
const HOST_GOOS = process.platform === "win32" ? "windows" : process.platform;
const HOST_PLATFORM = `${HOST_GOOS}/${process.arch === "x64" ? "amd64" : process.arch}`;

function usage() {
  console.log(`usage: node scripts/package.mjs [--platform GOOS/GOARCH] [--out DIR]

默认平台：${HOST_PLATFORM}（当前主机）
支持：${Object.entries(SUPPORTED)
    .flatMap(([os, archs]) => [...archs].map((arch) => `${os}/${arch}`))
    .join(", ")}
产物默认写到 build/package/，并生成其中的 SHA256SUMS。
一次只支持一个平台；electron-builder 不会跨平台打包。`);
}

function fail(message) {
  console.error(`package: ${message}`);
  process.exit(1);
}

function parsePlatform(value) {
  const platform = value.trim();
  const [goos, goarch, extra] = platform.split("/");
  if (!goos || !goarch || extra !== undefined) {
    fail(`无法识别的平台 ${JSON.stringify(platform)}，应为 GOOS/GOARCH，例如 darwin/arm64`);
  }
  if (!SUPPORTED[goos]?.has(goarch)) {
    fail(`不支持的平台 ${platform}；支持 ${HOST_PLATFORM}（x64/arm64，无 32 位）`);
  }
  if (platform !== HOST_PLATFORM) {
    fail(
      `electron-builder 只能在当前主机打包；本机是 ${HOST_PLATFORM}，请求 ${platform}。` +
        ` 在对应平台或用对应 CI runner 打包。`,
    );
  }
  return platform;
}

const argv = process.argv.slice(2);
let platform = HOST_PLATFORM;
let outDir = path.join(buildDir, "package");

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--") {
    continue;
  }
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
  } else {
    fail(`未知参数 ${JSON.stringify(arg)}（见 --help）`);
  }
}

function run(command, args, options = {}) {
  console.log(`package: ${[command, ...args].join(" ")}`);
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: process.platform === "win32" && command === "pnpm",
    ...options,
  });
  if (result.error) throw new Error(`${command} 无法启动：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${[command, ...args].join(" ")} 退出码 ${result.status}（cwd ${options.cwd ?? root}）`);
  }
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
  return { version: config.version };
}

const [goos, goarch] = platform.split("/");
const archName = goarch === "amd64" ? "x64" : "arm64";
const exeSuffix = goos === "windows" ? ".exe" : "";

function expectedArtifacts(version, slug) {
  if (goos === "darwin") {
    return ["dmg", "zip"].map((ext) => `${slug}-${version}-mac-${archName}.${ext}`);
  }
  if (goos === "windows") {
    return [`${slug}-${version}-win-${archName}.exe`];
  }
  return [`${slug}-${version}-linux-x86_64.AppImage`, `${slug}-${version}-linux-amd64.deb`];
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

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB"];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  return `${value.toFixed(1)} ${units[unit]}`;
}

async function buildGo(dir, target, ldflags) {
  await mkdir(path.dirname(target), { recursive: true });
  const args = ["build", "-trimpath", "-o", target];
  if (ldflags) args.push("-ldflags", ldflags);
  args.push(dir === coreDir ? "./cmd/cored" : dir === relayDir ? "./cmd/relay" : "./cmd/odela");
  run("go", args, {
    cwd: dir,
    env: { ...process.env, GOOS: goos, GOARCH: goarch, CGO_ENABLED: "0" },
  });
  await chmod(target, 0o755);
}

// Browser downloads carry the quarantine attribute; Gatekeeper then evaluates
// the bundle signature. An unsigned .app is reported as "damaged" and cannot be
// opened, so fail packaging if electron-builder did not produce a valid seal.
async function verifyMacSignatures() {
  if (goos !== "darwin") return;
  const { dirs } = await walk(outDir);
  const apps = dirs.filter(
    (entry) => entry.rel.endsWith(".app") && !entry.rel.includes("/Contents/Frameworks/"),
  );
  if (apps.length === 0) {
    throw new Error("没有 .app 目录，无法校验 macOS 签名");
  }
  for (const app of apps) {
    run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", app.full], { cwd: root });
    console.log(`package: 签名校验通过 ${path.relative(outDir, app.full)}`);
  }
}

// electron-builder 的镜像目录会保留 .app / -unpacked，用来确认两个可执行文件
// 真的进了 resources/bin。
async function checkPackagedBinaries() {
  const binaries = [`cored${exeSuffix}`, `odela${exeSuffix}`, `relay${exeSuffix}`];
  const { dirs } = await walk(outDir);
  const roots = dirs.filter((entry) => {
    if (entry.rel.includes("/Contents/Frameworks/")) return false;
    if (entry.rel.endsWith(".app")) return true;
    return entry.rel.endsWith("-unpacked");
  });
  if (roots.length === 0) return [`没有 .app / -unpacked 目录，无法确认 resources/bin`];

  const problems = [];
  for (const entry of roots) {
    const resources = entry.rel.endsWith(".app")
      ? path.join(entry.full, "Contents", "Resources")
      : path.join(entry.full, "resources");
    for (const name of binaries) {
      const file = path.join(resources, "bin", name);
      try {
        const info = await stat(file);
        if (!info.isFile() || info.size === 0) {
          problems.push(`${entry.rel}: resources/bin/${name} 为空`);
        } else {
          console.log(
            `package: 校验 ${path.relative(outDir, path.join(resources, "bin", name))} (${humanSize(info.size)})`,
          );
        }
      } catch {
        problems.push(`${entry.rel}: 缺少 resources/bin/${name}（未随包）`);
      }
    }
  }
  return problems;
}

let exitCode = 0;

try {
  const { version } = await readVersion();
  const slug = "odela";
  console.log(`package: ${slug} ${version} → ${platform}`);
  console.log(`package: 输出目录 ${path.relative(root, outDir) || "."}`);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await rm(stageDir, { recursive: true, force: true });
  await mkdir(stageDir, { recursive: true });

  const coreTarget = path.join(buildDir, "core", `cored${exeSuffix}`);
  const cliTarget = path.join(buildDir, "cli", `odela${exeSuffix}`);
  const relayTarget = path.join(buildDir, "relay", `relay${exeSuffix}`);
  await buildGo(coreDir, coreTarget, "-s -w");
  await buildGo(cliDir, cliTarget, `-s -w -X main.version=${version}`);
  await buildGo(relayDir, relayTarget, "-s -w");

  const stagedCore = path.join(stageDir, `cored${exeSuffix}`);
  const stagedCli = path.join(stageDir, `odela${exeSuffix}`);
  const stagedRelay = path.join(stageDir, `relay${exeSuffix}`);
  await cp(coreTarget, stagedCore);
  await cp(cliTarget, stagedCli);
  await cp(relayTarget, stagedRelay);
  await chmod(stagedCore, 0o755);
  await chmod(stagedCli, 0o755);
  await chmod(stagedRelay, 0o755);
  console.log(`package: core  → ${path.relative(root, coreTarget)}`);
  console.log(`package: cli   → ${path.relative(root, cliTarget)}`);
  console.log(`package: relay → ${path.relative(root, relayTarget)}`);

  // The mobile APK is optional for desktop-only builds, but when present it is
  // staged for the in-app install QR. CI that builds mobile should pass it in.
  // The directory always exists so extraResources never points at a missing path.
  await mkdir(path.dirname(stagedApk), { recursive: true });
  try {
    await cp(mobileApk, stagedApk);
    console.log(`package: mobile → ${path.relative(root, mobileApk)}`);
  } catch {
    await rm(stagedApk, { force: true });
    console.log("package: mobile APK 不存在，跳过安装二维码");
  }

  // node-pty 1.1 用 N-API，prebuilds/ 下的二进制跨 Electron ABI 可用，所以不跑
  // electron-builder install-app-deps：它会强制 node-gyp 从源码编译，Windows 上还要求
  // 本机装了 Spectre 缓解库（MSB8040）。Linux 没有 prebuilds，由 node-pty 自己的
  // install 脚本在 pnpm install 时编译。
  run(pnpm, ["--dir", desktopDir, "build"], { cwd: root });

  const platformFlag = { darwin: "--mac", windows: "--win", linux: "--linux" }[goos];
  const archFlag = archName === "x64" ? "--x64" : "--arm64";
  run(
    pnpm,
    [
      "--dir",
      desktopDir,
      "exec",
      "electron-builder",
      platformFlag,
      archFlag,
      "--publish",
      "never",
      `--config.directories.output=${outDir}`,
    ],
    { cwd: root },
  );

  await verifyMacSignatures();

  const { files } = await walk(outDir);
  const artifacts = files
    .filter((entry) => isArtifact(entry.rel) && !entry.rel.endsWith(".blockmap"))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const blockers = [];
  const expected = expectedArtifacts(version, slug);
  for (const name of expected) {
    if (!artifacts.some((entry) => path.posix.basename(entry.rel) === name)) {
      blockers.push(`缺少 ${platform} 必需产物 ${name}`);
    }
  }

  blockers.push(...(await checkPackagedBinaries()));

  if (artifacts.length === 0) {
    blockers.push("没有生成任何安装包");
  } else {
    const entries = [];
    for (const artifact of artifacts) {
      const info = await stat(artifact.full);
      if (!info.isFile() || info.size === 0) {
        blockers.push(`产物 ${artifact.rel} 为空`);
        continue;
      }
      entries.push({ rel: artifact.rel, size: info.size, digest: await sha256(artifact.full) });
    }
    entries.sort((a, b) => a.rel.localeCompare(b.rel));

    const sumsPath = path.join(outDir, "SHA256SUMS");
    await writeFile(
      sumsPath,
      entries.map((entry) => `${entry.digest}  ${entry.rel}`).join("\n") + "\n",
      "utf8",
    );

    console.log("package: 产物");
    for (const entry of entries) {
      console.log(`  ${entry.rel}  ${entry.size} bytes (${humanSize(entry.size)})`);
      console.log(`    sha256 ${entry.digest}`);
    }
    console.log(`package: 校验和 ${path.relative(root, sumsPath)}`);
  }

  if (blockers.length > 0) {
    for (const blocker of blockers) console.error(`package: BLOCKER ${blocker}`);
    exitCode = 1;
  } else {
    console.log(
      goos === "darwin"
        ? "package: 完成（macOS ad-hoc 签名；未公证、未发布）"
        : "package: 完成（未签名、未发布）",
    );
  }
} catch (error) {
  console.error(`package: 失败：${error.message}`);
  exitCode = 1;
} finally {
  await rm(stageDir, { recursive: true, force: true });
}

process.exit(exitCode);

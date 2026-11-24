#!/usr/bin/env node
// 生成未签名桌面安装包。
//
// 1. 按目标平台交叉编译 core，放进 apps/desktop/resources/<goos>-<goarch>/bin/
//    （MyGo 只在对应平台打包该目录，并会签名其中的可执行文件）。
// 2. 调用 `go tool mygo build -platform ...` 生成 dmg / setup.exe / tar.gz 等。
// 3. 对产物写 SHA256SUMS，打印路径与大小。
//
// 不签名（除 MyGo 的临时签名）、不公证、不上传、不写发布仓库。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, mkdir, readdir, readFile, rm, rmdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktopDir = path.join(root, "apps", "desktop");
const coreDir = path.join(root, "apps", "core");

const DEFAULT_PLATFORMS = ["darwin/universal", "windows/amd64", "linux/amd64"];
const SUPPORTED = {
  darwin: new Set(["universal", "amd64", "arm64"]),
  linux: new Set(["amd64", "arm64"]),
  windows: new Set(["amd64", "arm64"]),
};

function usage() {
  console.log(`usage: node scripts/package.mjs [--platform GOOS/GOARCH,...] [--out DIR]

默认平台：${DEFAULT_PLATFORMS.join(",")}
例：node scripts/package.mjs --platform darwin/arm64
产物默认写到 build/package/，并生成其中的 SHA256SUMS。`);
}

function fail(message) {
  console.error(`package: ${message}`);
  process.exit(1);
}

function parsePlatforms(value) {
  const list = value.split(",").map((item) => item.trim()).filter(Boolean);
  if (list.length === 0) fail("--platform 为空");
  for (const platform of list) {
    const [goos, goarch, extra] = platform.split("/");
    if (!goos || !goarch || extra !== undefined) {
      fail(`无法识别的平台 ${JSON.stringify(platform)}，应为 GOOS/GOARCH，例如 darwin/arm64`);
    }
    if (!SUPPORTED[goos]?.has(goarch)) {
      const supported = Object.entries(SUPPORTED)
        .flatMap(([os, archs]) => [...archs].map((arch) => `${os}/${arch}`))
        .join(", ");
      fail(`不支持的平台 ${platform}；支持：${supported}`);
    }
    if (goos !== "darwin" && goarch === "universal") {
      fail(`只有 darwin 支持 universal：${platform}`);
    }
  }
  return [...new Set(list)];
}

const argv = process.argv.slice(2);
let platforms = DEFAULT_PLATFORMS;
let outDir = path.join(root, "build", "package");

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
    platforms = parsePlatforms(argv[(i += 1)]);
  } else if (arg.startsWith("--platform=")) {
    platforms = parsePlatforms(arg.slice("--platform=".length));
  } else if (arg === "--out") {
    if (i + 1 >= argv.length) fail("--out 需要参数");
    outDir = path.resolve(root, argv[(i += 1)]);
  } else if (arg.startsWith("--out=")) {
    outDir = path.resolve(root, arg.slice("--out=".length));
  } else {
    fail(`未知参数 ${JSON.stringify(arg)}（见 --help）`);
  }
}

const useMise = spawnSync("mise", ["--version"], { stdio: "ignore" }).status === 0;
const goRunner = useMise ? "mise" : "go";
const goPrefix = useMise ? ["exec", "--", "go"] : [];

function run(args, options) {
  console.log(`package: ${[goRunner, ...args].join(" ")}`);
  const result = spawnSync(goRunner, args, { stdio: "inherit", ...options });
  if (result.error) throw new Error(`${goRunner} 无法启动：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${[goRunner, ...args].join(" ")} 退出码 ${result.status}（cwd ${options?.cwd ?? root}）`);
  }
}

async function readVersion() {
  const file = path.join(desktopDir, "mygo.json");
  let config;
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    throw new Error(`无法读取 ${path.relative(root, file)}：${error.message}`);
  }
  if (!config.version) throw new Error(`${path.relative(root, file)} 缺少 version`);
  return { slug: config.slug ?? config.name ?? "odela", version: config.version };
}

// MyGo 按资源目录名合并平台资源：darwin/universal 合并 darwin-arm64 与 darwin-amd64。
function resourceTargets(platform) {
  const [goos, goarch] = platform.split("/");
  if (goos === "darwin" && goarch === "universal") {
    return ["darwin-arm64", "darwin-amd64"];
  }
  return [`${goos}-${goarch}`];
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

// 参与校验和发布的文件：安装包与压缩包，不含 .app 目录、裸可执行文件（含 bin/ 下的
// cored）、PKGBUILD。Windows 只把 setup 安装器算作发布产物。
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

function hasMakensis() {
  return spawnSync("makensis", ["-VERSION"], { stdio: "ignore" }).status === 0;
}

// 只清理本次写进 resources 的 core 二进制；平台目录里原有的资源保持不动。
const preparedResources = [];
let exitCode = 0;

try {
  const { slug, version } = await readVersion();
  console.log(`package: ${slug} ${version} → ${platforms.join(",")}`);
  console.log(`package: 输出目录 ${path.relative(root, outDir) || "."}`);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const targets = [...new Set(platforms.flatMap(resourceTargets))];
  for (const target of targets) {
    const [goos, goarch] = target.split("-");
    const resourcesDir = path.join(desktopDir, "resources", target);
    const binDir = path.join(resourcesDir, "bin");
    const binName = goos === "windows" ? "cored.exe" : "cored";
    const binPath = path.join(binDir, binName);
    await mkdir(binDir, { recursive: true });
    if (!preparedResources.some((item) => item.binPath === binPath)) {
      preparedResources.push({ binPath, binDir, resourcesDir });
    }
    run([...goPrefix, "build", "-trimpath", "-o", binPath, "./cmd/cored"], {
      cwd: coreDir,
      env: { ...process.env, GOOS: goos, GOARCH: goarch, CGO_ENABLED: "0" },
    });
    await chmod(binPath, 0o755);
    console.log(`package: core ${target} → resources/${target}/bin/${binName}`);
  }

  const outArg = path.relative(desktopDir, outDir);
  run([...goPrefix, "tool", "mygo", "build", "-platform", platforms.join(","), "-o", outArg], {
    cwd: desktopDir,
  });

  const { files, dirs } = await walk(outDir);
  const artifacts = files
    .filter((entry) => isArtifact(entry.rel))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const blockers = [];
  for (const platform of platforms) {
    const expected = expectedArtifactName(slug, version, platform);
    const found = artifacts.some((entry) => path.posix.basename(entry.rel) === expected);
    if (!found) {
      if (platform.startsWith("windows/") && !hasMakensis()) {
        blockers.push(
          `缺少 ${platform} 安装包 ${expected}：本机没有 NSIS（makensis），mygo 跳过了 Windows installer；安装 NSIS 或在 Windows 上打包，且不要加 -skip-installer`,
        );
      } else {
        blockers.push(`缺少 ${platform} 必需产物 ${expected}`);
      }
    }
  }

  for (const { full, rel } of dirs.filter((entry) => entry.rel.endsWith(".app"))) {
    const cored = path.join(full, "Contents", "Resources", "bin", "cored");
    try {
      const info = await stat(cored);
      if (!info.isFile() || info.size === 0) {
        blockers.push(`${rel} 内的 Contents/Resources/bin/cored 为空`);
      } else {
        console.log(`package: 校验 ${rel}/Contents/Resources/bin/cored (${humanSize(info.size)})`);
      }
    } catch {
      blockers.push(`${rel} 缺少 Contents/Resources/bin/cored（core 未随包）`);
    }
  }

  if (artifacts.length === 0) {
    blockers.push("没有生成任何安装包或压缩包");
  } else {
    const entries = [];
    for (const artifact of artifacts) {
      const info = await stat(artifact.full);
      if (!info.isFile() || info.size === 0) {
        blockers.push(`产物 ${artifact.rel} 为空`);
        continue;
      }
      const digest = await sha256(artifact.full);
      entries.push({ rel: artifact.rel, size: info.size, digest });
    }
    entries.sort((a, b) => a.rel.localeCompare(b.rel));

    const sumsPath = path.join(outDir, "SHA256SUMS");
    const sums = entries.map((entry) => `${entry.digest}  ${entry.rel}`).join("\n") + "\n";
    await writeFile(sumsPath, sums, "utf8");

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
    console.log(`package: 完成（未签名、未发布）`);
  }
} catch (error) {
  console.error(`package: 失败：${error.message}`);
  exitCode = 1;
} finally {
  for (const { binPath, binDir, resourcesDir } of preparedResources) {
    await rm(binPath, { force: true });
    // 目录非空时 rmdir 会失败，正好保留原有资源。
    await rmdir(binDir).catch(() => {});
    await rmdir(resourcesDir).catch(() => {});
  }
  if (preparedResources.length > 0) {
    console.log("package: 已清理临时 resources 中的 core 二进制");
  }
}

process.exit(exitCode);

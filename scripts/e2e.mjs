#!/usr/bin/env node
// 快速冒烟：本机编译 odela-core + odela CLI，检查 CLI 的 --skills / status，并启动
// 一次临时 odela-core 确认 IPC 端点落地。E2E_DESKTOP=1 时额外用 Playwright 启动
// 已构建的 Electron 窗口（需要图形环境，默认关闭以免 CI 抖动）。
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = process.cwd();
const desktopDir = path.join(root, "apps", "desktop");
const coreDir = path.join(root, "apps", "core");
const cliDir = path.join(root, "apps", "cli");
const exe = process.platform === "win32" ? ".exe" : "";
const coreBin = path.join(root, "build", "core", `odela-core${exe}`);
const cliBin = path.join(root, "build", "cli", `odela${exe}`);
const temp = await mkdtemp(path.join(tmpdir(), "odela-e2e-"));

const desktopPackage = JSON.parse(await readFile(path.join(desktopDir, "package.json"), "utf8"));
const version = desktopPackage.version;

function fail(message) {
  console.error(`e2e: ${message}`);
  process.exit(1);
}

function buildGo(dir, out, pkg, ldflags) {
  const args = ["build", "-trimpath", "-o", out];
  if (ldflags) args.push("-ldflags", ldflags);
  args.push(pkg);
  const result = spawnSync("go", args, {
    cwd: dir,
    stdio: "inherit",
    env: { ...process.env, CGO_ENABLED: "0" },
  });
  if (result.error) fail(`go 无法启动：${result.error.message}`);
  if (result.status !== 0) fail(`go build 失败：${path.relative(root, dir)} ${pkg}`);
}

function cli(args, options = {}) {
  const result = spawnSync(cliBin, [...args, "--json"], {
    encoding: "utf8",
    timeout: 10_000,
    ...options,
  });
  if (result.error) fail(`odela 无法启动：${result.error.message}`);
  if (result.status !== 0) fail(`odela ${args.join(" ")} 退出码 ${result.status}\n${result.stderr}`);
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    fail(`odela ${args.join(" ")} 输出不是 JSON：${error.message}\n${result.stdout}`);
  }
}

async function waitForFile(file, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${file} 未出现`);
}

async function checkCore() {
  const dir = path.join(temp, "core");
  const socketPath = path.join(temp, process.platform === "win32" ? "core.pipe" : "core.sock");
  const tokenPath = path.join(temp, "core.token");
  const stateDir = path.join(dir, "state");

  const child = spawn(coreBin, ["--socket", socketPath, "--token", tokenPath, "--state", stateDir], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });

  try {
    await waitForFile(tokenPath);
    if (process.platform !== "win32") await waitForFile(socketPath);
    const info = await stat(tokenPath);
    if (process.platform !== "win32" && (info.mode & 0o077) !== 0) {
      throw new Error(`core token 权限过宽：${(info.mode & 0o777).toString(8)}`);
    }
    const token = (await readFile(tokenPath, "utf8")).trim();
    if (token.length < 32) throw new Error("core token 太短");
  } finally {
    child.kill(process.platform === "win32" ? undefined : "SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 3_000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  console.log("e2e: odela-core 启动、写 token 与干净退出通过");
  if (output.trim()) console.log(output.trim());
}

async function checkDesktop() {
  if (!existsSync(path.join(desktopDir, "out", "main", "index.js"))) {
    fail("apps/desktop/out 缺失；先运行 pnpm --dir apps/desktop build");
  }
  const require = createRequire(path.join(desktopDir, "package.json"));
  const electronPath = require("electron");
  const { _electron: electron } = require("playwright");

  const app = await electron.launch({
    executablePath: electronPath,
    args: [desktopDir],
    env: { ...process.env, ODELA_CORED: coreBin },
  });
  try {
    const window = await app.firstWindow({ timeout: 20_000 });
    const title = await window.title();
    if (title !== "odela") throw new Error(`窗口标题是 ${JSON.stringify(title)}`);
    console.log("e2e: Electron 窗口启动通过");
  } finally {
    await app.close().catch(() => {});
  }
}

let exitCode = 0;

try {
  buildGo(coreDir, coreBin, "./cmd/cored");
  buildGo(cliDir, cliBin, "./cmd/odela", `-X main.version=${version}`);

  const skills = cli(["--skills"]);
  if (skills.schemaVersion !== "1") fail(`skills.schemaVersion = ${skills.schemaVersion}`);
  if (skills.appVersion !== version) fail(`skills.appVersion = ${skills.appVersion}，期望 ${version}`);
  if (typeof skills.running !== "boolean") fail("skills.running 不是布尔值");
  if (!Array.isArray(skills.commands) || skills.commands.length === 0) fail("skills.commands 为空");

  const contract = JSON.parse(
    await readFile(path.join(root, "contracts/control/schemas/control-command-name.json"), "utf8"),
  );
  const manifestNames = skills.commands.map((command) => command.name).sort();
  const contractNames = [...contract.enum].sort();
  if (JSON.stringify(manifestNames) !== JSON.stringify(contractNames)) {
    fail(`--skills 返回 ${manifestNames.length} 个命令，与契约 ${contractNames.length} 个不一致`);
  }

  const status = cli(["status"]);
  if (typeof status.app?.running !== "boolean") fail("status.app.running 不是布尔值");
  if (!Array.isArray(status.panes)) fail("status.panes 不是数组");
  if (!Array.isArray(status.sessions)) fail("status.sessions 不是数组");

  await checkCore();

  if (process.env.E2E_DESKTOP === "1") {
    await checkDesktop();
  } else {
    console.log("e2e: 跳过 Electron 窗口冒烟（E2E_DESKTOP=1 开启）");
  }

  console.log(`e2e: 通过（odela ${version}，${manifestNames.length} 个命令）`);
} catch (error) {
  exitCode = 1;
  console.error(`e2e: ${error.message}`);
} finally {
  await rm(temp, { recursive: true, force: true });
  process.exit(exitCode);
}

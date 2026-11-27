#!/usr/bin/env node
// 生成本地支持包：版本、平台、Electron/Go 工具链、Electron 日志、core 日志、
// 设置与 session 摘要。绝不包含令牌、密钥、transcript 或 native session 文件。
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir, release, tmpdir } from "node:os";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "build");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const temp = await mkdtemp(path.join(tmpdir(), "odela-support-"));

const platform = process.platform;

function userDataDir() {
  if (platform === "darwin") return path.join(homedir(), "Library", "Application Support", "odela");
  if (platform === "win32") return path.join(process.env.APPDATA || path.join(homedir(), "AppData", "Roaming"), "odela");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "odela");
}

// Electron app.getPath('logs')。
function electronLogsDir() {
  if (platform === "darwin") return path.join(homedir(), "Library", "Logs", "odela");
  if (platform === "win32") return path.join(process.env.APPDATA || path.join(homedir(), "AppData", "Roaming"), "odela", "logs");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "odela", "logs");
}

// core 的 --state：os.UserConfigDir()/odela/core。
function coreStateDir() {
  return path.join(userDataDir(), "core");
}

// core IPC socket/token 目录。
function coreRunDir() {
  if (platform === "darwin") return path.join(userDataDir(), "run");
  if (platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(homedir(), "AppData", "Local"), "odela", "run");
  if (process.env.XDG_RUNTIME_DIR) return path.join(process.env.XDG_RUNTIME_DIR, "odela");
  return path.join(homedir(), ".local", "state", "odela", "run");
}

// 控制 socket 目录（ADR-0006 与 core IPC 分开）。
function controlRunDir() {
  if (platform === "darwin") return path.join(userDataDir(), "run");
  if (platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(homedir(), "AppData", "Local"), "odela", "run");
  if (process.env.XDG_RUNTIME_DIR) return path.join(process.env.XDG_RUNTIME_DIR, "odela", "run");
  return path.join(homedir(), ".local", "state", "odela", "run");
}

const paths = {
  userData: userDataDir(),
  logs: electronLogsDir(),
  coreState: coreStateDir(),
  coreRun: coreRunDir(),
  controlRun: controlRunDir(),
};

function commandVersion(command, args) {
  try {
    return execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return `${command}: not available`;
  }
}

async function summary() {
  const desktop = JSON.parse(await readFile(path.join(root, "apps", "desktop", "package.json"), "utf8"));
  const electronRange = desktop.devDependencies?.electron ?? "unknown";
  const lines = [
    `odela ${desktop.version}`,
    `platform ${platform}/${process.arch} (${release()})`,
    `node ${process.version}`,
    `electron ${electronRange}`,
    commandVersion("go", ["version"]),
    commandVersion("pnpm", ["--version"]),
  ];
  return lines.join("\n") + "\n";
}

async function copyIfExists(from, to, options = {}) {
  if (!existsSync(from)) return false;
  await mkdir(path.dirname(to), { recursive: true });
  await cp(from, to, { recursive: true, ...options });
  return true;
}

// 只取记录里的标量摘要；消息、transcript、native session 路径一律不写。
const SESSION_FIELDS = ["id", "harnessId", "status", "title", "createdAt", "updatedAt", "lastSeq", "model"];

async function sessionSummaries() {
  const dir = path.join(paths.coreState, "sessions");
  if (!existsSync(dir)) return [];
  const summaries = [];
  for (const name of await readdir(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const value = JSON.parse(await readFile(path.join(dir, name), "utf8"));
      const summary = { file: name };
      for (const field of SESSION_FIELDS) {
        if (value[field] !== undefined) summary[field] = value[field];
      }
      summaries.push(summary);
    } catch {
      summaries.push({ file: name, error: "unreadable" });
    }
  }
  return summaries;
}

async function runFileNames() {
  const rows = [];
  for (const [label, dir] of [
    ["core", paths.coreRun],
    ["control", paths.controlRun],
  ]) {
    if (!existsSync(dir)) continue;
    for (const name of await readdir(dir)) {
      const secret = /token/i.test(name) ? "contents omitted" : "present";
      rows.push(`${label}/${name}\t${secret}`);
    }
  }
  return rows;
}

try {
  await mkdir(temp, { recursive: true });
  await writeFile(path.join(temp, "version.txt"), await summary());

  const included = [];

  if (await copyIfExists(path.join(paths.userData, "logs"), path.join(temp, "logs"))) {
    included.push("logs");
  }
  if (paths.logs !== path.join(paths.userData, "logs")) {
    if (await copyIfExists(paths.logs, path.join(temp, "electron-logs"))) included.push("electron-logs");
  }
  if (await copyIfExists(path.join(paths.userData, "settings.json"), path.join(temp, "settings.json"))) {
    included.push("settings.json");
  }

  const sessions = await sessionSummaries();
  await writeFile(path.join(temp, "sessions.json"), JSON.stringify(sessions, null, 2) + "\n");
  included.push("sessions.json");

  const runFiles = await runFileNames();
  await writeFile(
    path.join(temp, "run-files.txt"),
    (runFiles.length ? runFiles.join("\n") : "no run directories found") + "\n",
  );
  included.push("run-files.txt");

  const manifest = {
    createdAt: new Date().toISOString(),
    platform: `${platform}/${process.arch}`,
    paths,
    included,
    excluded: ["tokens", "transcripts", "native sessions", "raw session files"],
  };
  await writeFile(path.join(temp, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  await mkdir(outDir, { recursive: true });
  const archive = path.join(outDir, `odela-support-${stamp}.tar.gz`);
  execFileSync("tar", ["-czf", archive, "-C", temp, "."], {
    stdio: "inherit",
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
  console.log(`support: ${archive}`);
  console.log(`support: 包含 ${included.join(", ")}`);
  console.log("support: 已排除令牌、transcript、native session 与原始 session 文件");
} finally {
  await rm(temp, { recursive: true, force: true });
}

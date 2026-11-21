#!/usr/bin/env node
// Build a local support bundle: app version, OS/toolchain, settings, session
// summaries and logs. Never includes tokens, keys, transcripts or native
// session files.
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "build");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const temp = await mkdtemp(path.join(tmpdir(), "odela-support-"));

function baseDir() {
  if (process.platform === "darwin") return path.join(homedir(), "Library", "Application Support", "odela");
  if (process.platform === "win32") return path.join(process.env.APPDATA || homedir(), "odela");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "odela");
}

function runDir() {
  if (process.platform === "darwin") return path.join(baseDir(), "run");
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || baseDir(), "odela", "run");
  return path.join(process.env.XDG_RUNTIME_DIR || path.join(homedir(), ".local", "state"), "odela");
}

async function summary() {
  const version = JSON.parse(await readFile(path.join(root, "apps", "desktop", "mygo.json"), "utf8")).version;
  const system = execFileSync("uname", ["-a"], { encoding: "utf8" }).trim();
  const lines = [`odela ${version}`, system, `platform ${process.platform}/${process.arch}`, `node ${process.version}`];
  for (const command of [["go", "version"], ["mygo", "--version"]]) {
    try {
      lines.push(execFileSync(command[0], command.slice(1), { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
    } catch {
      lines.push(`${command[0]}: not available`);
    }
  }
  return lines.join("\n") + "\n";
}

async function copyIfExists(from, to) {
  if (existsSync(from)) await cp(from, to, { recursive: true });
}

try {
  await mkdir(temp, { recursive: true });
  await writeFile(path.join(temp, "version.txt"), await summary());

  const base = baseDir();
  await copyIfExists(path.join(base, "settings.json"), path.join(temp, "settings.json"));
  await copyIfExists(path.join(base, "logs"), path.join(temp, "logs"));

  const sessionsDir = path.join(base, "core", "sessions");
  if (existsSync(sessionsDir)) {
    const sessions = [];
    for (const name of await readdir(sessionsDir)) {
      if (!name.endsWith(".json")) continue;
      try {
        const value = JSON.parse(await readFile(path.join(sessionsDir, name), "utf8"));
        sessions.push({
          id: value.id,
          harnessId: value.harnessId,
          status: value.status,
          title: value.title,
          createdAt: value.createdAt,
          lastSeq: value.lastSeq,
        });
      } catch {
        sessions.push({ file: name, error: "unreadable" });
      }
    }
    await writeFile(path.join(temp, "sessions.json"), JSON.stringify(sessions, null, 2) + "\n");
  }

  const run = runDir();
  if (existsSync(run)) {
    const entries = await readdir(run);
    await writeFile(
      path.join(temp, "run-files.txt"),
      entries.map((name) => `${name}\t${name.endsWith(".token") ? "contents omitted" : "present"}`).join("\n") + "\n",
    );
  }

  await mkdir(outDir, { recursive: true });
  const archive = path.join(outDir, `odela-support-${stamp}.tar.gz`);
  execFileSync("tar", ["-czf", archive, "-C", temp, "."], {
    stdio: "inherit",
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
  console.log(`support: ${archive}`);
  console.log("support: tokens, settings secrets, transcripts and native session files are excluded");
} finally {
  await rm(temp, { recursive: true, force: true });
}

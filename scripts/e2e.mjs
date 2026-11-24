#!/usr/bin/env node
// Core + fake harness end-to-end smoke over the real local socket, including a
// core restart/resume. Starts a built cored, authenticates, opens a fake
// session, prompts, answers the fake UI request, restarts core with the same
// state, reattaches and prompts again.
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";

const root = process.cwd();
const dir = await mkdtemp(path.join(tmpdir(), "odela-e2e-"));
const socketPath = path.join(dir, "core.sock");
const tokenPath = path.join(dir, "core.token");
const stateDir = path.join(dir, "state");
const coreBin = path.join(root, "build", "core", process.platform === "win32" ? "cored.exe" : "cored");

if (!existsSync(coreBin)) {
  console.error(`e2e: ${coreBin} missing; run just build`);
  process.exit(1);
}

let core = null;
let coreLog = "";

async function startCore() {
  coreLog = "";
  core = spawn(coreBin, ["--socket", socketPath, "--token", tokenPath, "--state", stateDir], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  core.stdout.on("data", (chunk) => { coreLog += chunk; });
  core.stderr.on("data", (chunk) => { coreLog += chunk; });
  for (let i = 0; i < 100; i += 1) {
    if (existsSync(socketPath)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`socket ${socketPath} did not appear\n${coreLog}`);
}

async function stopCore() {
  if (!core) return;
  core.kill(process.platform === "win32" ? undefined : "SIGTERM");
  await new Promise((resolve) => core.once("exit", resolve));
  core = null;
}

function connect() {
  const socket = createConnection({ path: socketPath });
  const lines = [];
  const waiters = [];
  const rl = readline.createInterface({ input: socket });
  rl.on("line", (line) => {
    const value = JSON.parse(line);
    const waiter = waiters.shift();
    if (waiter) waiter(value);
    else lines.push(value);
  });
  const next = () =>
    lines.length ? Promise.resolve(lines.shift()) : new Promise((resolve) => waiters.push(resolve));
  const send = (value) => socket.write(JSON.stringify(value) + "\n");
  return { socket, next, send };
}

async function authenticate(socket, send, next) {
  const token = (await readFile(tokenPath, "utf8")).trim();
  send({ token, protocolVersion: "1" });
  const ack = await next();
  if (!ack.ok) throw new Error(`auth failed: ${JSON.stringify(ack)}`);
}

async function openSession(send, next, sessionFile) {
  const command = {
    id: `e2e-open-${Date.now()}`,
    type: "session.open",
    protocolVersion: "1",
    harnessId: "fake",
    cwd: dir,
  };
  if (sessionFile) command.sessionFile = sessionFile;
  send(command);
  const opened = await next();
  if (!opened.ok) throw new Error(`session.open failed: ${JSON.stringify(opened.error)}`);
  return opened.result.snapshot;
}

async function runTurn(send, next, sessionId) {
  send({
    id: `e2e-prompt-${Date.now()}`,
    type: "prompt",
    protocolVersion: "1",
    sessionId,
    text: "hello",
  });
  const events = [];
  for (let i = 0; i < 200; i += 1) {
    const frame = await next();
    if (!frame.type) continue;
    events.push(frame.type);
    if (frame.type === "ui.requested") {
      send({
        id: `e2e-ui-${Date.now()}`,
        type: "ui.response",
        protocolVersion: "1",
        sessionId,
        requestId: frame.request.id,
        action: "submit",
        value: { choice: "readme" },
      });
    }
    if (frame.type === "session.settled") break;
  }
  for (const required of ["turn.started", "message.completed", "tool.completed", "ui.requested", "ui.resolved", "session.settled"]) {
    if (!events.includes(required)) throw new Error(`missing ${required}; got ${events.join(",")}`);
  }
  if (events.at(-1) !== "session.settled") throw new Error(`last event ${events.at(-1)}`);
  return events;
}

let exitCode = 0;
try {
  await startCore();
  let connection = connect();
  await authenticate(connection.socket, connection.send, connection.next);
  const first = await openSession(connection.send, connection.next);
  const sessionId = first.session.id;
  const sessionFile = first.session.nativeSessionFile;
  const firstEvents = await runTurn(connection.send, connection.next, sessionId);
  connection.socket.end();

  if (!sessionFile) throw new Error("fake session did not report nativeSessionFile");

  await stopCore();
  await startCore();
  connection = connect();
  await authenticate(connection.socket, connection.send, connection.next);
  const resumed = await openSession(connection.send, connection.next, sessionFile);
  if (resumed.session.id !== sessionId) throw new Error(`resume id ${resumed.session.id} != ${sessionId}`);
  if (!resumed.messages || resumed.messages.length === 0) {
    throw new Error("resumed snapshot has no messages");
  }
  const secondEvents = await runTurn(connection.send, connection.next, resumed.session.id);
  connection.socket.end();

  console.log(`e2e: 通过（首轮 ${firstEvents.length} 事件；重启后 resume ${resumed.messages.length} 条消息、${secondEvents.length} 事件）`);
} catch (error) {
  exitCode = 1;
  console.error(`e2e: ${error.message}`);
  if (coreLog) console.error(coreLog.trim());
} finally {
  await stopCore();
  await rm(dir, { recursive: true, force: true });
  process.exit(exitCode);
}

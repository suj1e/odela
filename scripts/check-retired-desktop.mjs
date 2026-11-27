#!/usr/bin/env node
// Fail if the retired desktop framework's name survives anywhere in the tree.
// Git history is intentionally out of scope; this checks the working tree.
import { spawnSync } from "node:child_process";

const retired = ["my", "go"].join("");
const result = spawnSync("git", ["grep", "-i", "-n", retired, "--", "."], {
  encoding: "utf8",
});

if (result.status === 1) {
  process.stdout.write("no retired desktop framework references\n");
  process.exit(0);
}

if (result.status === 0) {
  process.stderr.write(result.stdout);
  process.stderr.write("retired desktop framework references found\n");
  process.exit(1);
}

process.stderr.write(result.stderr || "git grep failed\n");
process.exit(2);

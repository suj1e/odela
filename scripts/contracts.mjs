#!/usr/bin/env node
// Bundle each contract boundary with Redocly, then generate Go types with
// oapi-codegen and TypeScript types with openapi-typescript. No go.work and no
// shared Go module: each app keeps its own.
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const buildDir = path.join(root, "build", "contracts");
const codegenVersion = "v2.8.2";
const tsCodegenVersion = "7.13.0";
const boundaries = [
  {
    name: "workspace",
    spec: "contracts/workspace/v1.openapi.yaml",
    goTarget: "apps/core/internal/protocol",
    tsTarget: "apps/desktop/src/shared/protocol",
  },
  {
    name: "control",
    spec: "contracts/control/v1.openapi.yaml",
    goTarget: "apps/cli/internal/protocol",
    tsTarget: "apps/desktop/src/shared/protocol",
  },
];

const usage = `usage: node scripts/contracts.mjs [options]

  --out <dir>        write Go and TS types to <dir>/<boundary>/ (verification run)
  --boundary <name>  only workspace or control (repeatable)
  --check-examples   validate examples/*.json against schemas/*.json
  --help             show this help

Without --out, Go types go to the owning app's internal/protocol package and
TypeScript types go to apps/desktop/src/shared/protocol.
`;

function parseArgs(argv) {
  const options = { out: null, boundaries: [], checkExamples: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--out") {
      options.out = argv[(i += 1)];
      if (!options.out) throw new Error("--out needs a directory");
    } else if (arg === "--boundary") {
      const name = argv[(i += 1)];
      if (!boundaries.some((b) => b.name === name)) {
        throw new Error(`unknown boundary: ${name}`);
      }
      options.boundaries.push(name);
    } else if (arg === "--check-examples") {
      options.checkExamples = true;
    } else {
      throw new Error(`unknown option: ${arg}`);
    }
  }
  return options;
}

function run(command, args) {
  const display = [command, ...args].join(" ");
  console.log(`\n$ ${display}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`command failed (${result.status}): ${display}`);
  }
}

function npx(args) {
  run(process.platform === "win32" ? "npx.cmd" : "npx", ["--yes", ...args]);
}

async function oapiConfig() {
  const file = path.join(buildDir, "oapi-codegen.yaml");
  await mkdir(buildDir, { recursive: true });
  const config = [
    "package: protocol",
    "generate:",
    "  models: true",
    "output-options:",
    "  # Event/Command unions are documented components, not path payloads.",
    "  skip-prune: true",
    "",
  ].join("\n");
  await writeFile(file, config, "utf8");
  return file;
}

async function bundle(boundary) {
  const output = path.join(buildDir, `${boundary.name}.bundle.yaml`);
  npx(["@redocly/cli", "bundle", boundary.spec, "--output", output]);
  return output;
}

function generate(boundary, bundlePath, configPath, outDir) {
  const packageDir = path.resolve(root, outDir);
  return mkdir(packageDir, { recursive: true }).then(() => {
    const output = path.join(packageDir, `${boundary.name}.types.gen.go`);
    run("go", [
      "run",
      `github.com/oapi-codegen/oapi-codegen/v2/cmd/oapi-codegen@${codegenVersion}`,
      "-config",
      configPath,
      "-generate",
      "types",
      "-package",
      "protocol",
      "-o",
      output,
      bundlePath,
    ]);
    return output;
  });
}

async function generateTS(boundary, bundlePath, outDir) {
  const packageDir = path.resolve(root, outDir);
  await mkdir(packageDir, { recursive: true });
  const output = path.join(packageDir, `${boundary.name}.ts`);
  npx([
    `openapi-typescript@${tsCodegenVersion}`,
    bundlePath,
    "--output",
    output,
  ]);
  return output;
}

function schemaName(schemaNames, exampleBase) {
  let name = exampleBase;
  while (name) {
    if (schemaNames.has(name)) return name;
    const cut = name.lastIndexOf("-");
    if (cut === -1) break;
    name = name.slice(0, cut);
  }
  return null;
}

async function checkExamples(boundary) {
  const schemaDir = path.join(root, path.dirname(boundary.spec), "schemas");
  const exampleDir = path.join(root, path.dirname(boundary.spec), "examples");
  const schemaFiles = (await readdir(schemaDir))
    .filter((name) => name.endsWith(".json"))
    .sort();
  const schemaNames = new Set(schemaFiles.map((name) => name.slice(0, -5)));
  const examples = (await readdir(exampleDir))
    .filter((name) => name.endsWith(".json"))
    .sort();
  for (const example of examples) {
    const target = schemaName(schemaNames, example.slice(0, -5));
    if (!target) {
      throw new Error(`${boundary.name}/${example}: no matching schema`);
    }
    const schema = path.join(path.dirname(boundary.spec), "schemas", `${target}.json`);
    const refs = schemaFiles
      .filter((name) => name !== `${target}.json`)
      .flatMap((name) => ["-r", path.join(path.dirname(boundary.spec), "schemas", name)]);
    npx([
      "-p",
      "ajv-cli",
      "-p",
      "ajv-formats",
      "ajv",
      "validate",
      "--spec=draft2020",
      "--strict=false",
      "-c",
      "ajv-formats",
      "-s",
      schema,
      ...refs,
      "-d",
      path.join(path.dirname(boundary.spec), "examples", example),
    ]);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage);
    return;
  }
  const selected = boundaries.filter(
    (b) => options.boundaries.length === 0 || options.boundaries.includes(b.name),
  );
  const configPath = await oapiConfig();
  const results = [];
  for (const boundary of selected) {
    const bundlePath = await bundle(boundary);
    const goTargets = options.out
      ? [path.join(options.out, boundary.name)]
      : [boundary.goTarget];
    for (const target of goTargets) {
      const file = await generate(boundary, bundlePath, configPath, target);
      results.push(`${boundary.name} -> ${path.relative(root, file)}`);
    }
    const tsTargets = options.out
      ? [path.join(options.out, boundary.name)]
      : [boundary.tsTarget];
    for (const target of tsTargets) {
      const file = await generateTS(boundary, bundlePath, target);
      results.push(`${boundary.name} -> ${path.relative(root, file)}`);
    }
    if (options.checkExamples) {
      await checkExamples(boundary);
    }
  }
  console.log("\ncontracts: generated");
  for (const line of results) console.log(`  ${line}`);
}

main().catch((error) => {
  console.error(`contracts: ${error.message}`);
  process.exit(1);
});

#!/usr/bin/env node
// Guard the capabilities that have a clear official/mature implementation.
// Keep this list high-signal; everything else belongs in review.
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const errors = [];

async function text(rel) {
  return readFile(path.join(root, rel), "utf8");
}

function fail(message) {
  errors.push(message);
}

const renderer = "apps/desktop/src/renderer/src";

// File tree must use the approved file-type icon stack, not a local map.
const fileIcon = await text(`${renderer}/features/files/FileIcon.tsx`);
if (!fileIcon.includes(`from '@iconify/react'`) && !fileIcon.includes(`from "@iconify/react"`)) {
  fail("features/files/FileIcon.tsx must import @iconify/react");
}
if (/\b(FILE_ICONS|EXTENSION_ICONS|LANGUAGE_ICONS)\b/.test(fileIcon)) {
  fail("features/files/FileIcon.tsx must not define a local file-type icon map");
}
const fileIcons = await text(`${renderer}/features/files/file-icons.ts`);
for (const required of ["vscode-icons-js", "@iconify-json/vscode-icons/icons.json"]) {
  if (!fileIcons.includes(`import('${required}')`) && !fileIcons.includes(`import("${required}")`)) {
    fail(`features/files/file-icons.ts must lazy-load ${required}`);
  }
}

// File language resolution must use CodeMirror's official language data.
const fileLanguage = await text(`${renderer}/features/files/file-language.ts`);
for (const required of ["@codemirror/language-data", "@codemirror/language"]) {
  if (!fileLanguage.includes(`from '${required}'`) && !fileLanguage.includes(`from "${required}"`)) {
    fail(`features/files/file-language.ts must import ${required}`);
  }
}

// Formatting and relative time have one canonical module each.
for (const rel of [
  "features/files/file-language.ts",
  "features/browser/BrowserOverlays.tsx",
  "features/chat/ContextMeter.tsx",
  "features/sidebar/Sidebar.tsx"
]) {
  const source = await text(`${renderer}/${rel}`);
  if (/\b(function|const|let)\s+format(Size|Bytes|Tokens)\b/.test(source)) {
    fail(`${rel} defines a local byte/token formatter; use @/lib/format`);
  }
  if (/\b(function|const|let)\s+timeAgo\b/.test(source)) {
    fail(`${rel} defines a local relative-time formatter; use @/lib/time`);
  }
}

// No direct renderer dependency on the retired custom highlighter stack.
const directFiles = [
  `${renderer}/lib/highlighter.tsx`,
  `${renderer}/hooks/use-highlighted-code.ts`
];
for (const rel of directFiles) {
  try {
    await text(rel);
    fail(`${rel} is retired; remove the custom highlighter`);
  } catch {
    // Expected: the files no longer exist.
  }
}

const packagePath = "apps/desktop/package.json";
const pkg = JSON.parse(await text(packagePath));
const dependencies = pkg.dependencies ?? {};
// Renderer libraries are bundled by Vite, so they live in devDependencies and
// stay out of the Electron package. Main-process modules still need to be
// production dependencies because electron-builder ships them.
const declared = { ...dependencies, ...(pkg.devDependencies ?? {}) };
for (const required of ["@codemirror/language-data", "@codemirror/language", "pretty-bytes"]) {
  if (!declared[required]) fail(`${packagePath} must depend on ${required}`);
}
for (const required of ["filenamify"]) {
  if (!dependencies[required]) fail(`${packagePath} must depend on ${required} at runtime`);
}
if (declared.shiki) {
  fail(`${packagePath} must not directly depend on shiki; use @streamdown/code`);
}
for (const retired of ["@react-symbols/icons"]) {
  if (declared[retired]) fail(`${packagePath} still depends on ${retired}`);
}
for (const direct of [
  "@codemirror/lang-javascript",
  "@codemirror/lang-json",
  "@codemirror/lang-markdown",
  "@codemirror/lang-python"
]) {
  if (declared[direct]) {
    fail(`${packagePath} must not directly depend on ${direct}; use @codemirror/language-data`);
  }
}

if (errors.length > 0) {
  for (const error of errors) process.stderr.write(`check-capabilities: ${error}\n`);
  process.exit(1);
}
process.stdout.write("check-capabilities: 通过\n");

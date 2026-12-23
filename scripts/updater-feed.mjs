// electron-builder/electron-updater 更新元数据（latest*.yml）与 blockmap 校验。
// 供 scripts/package.mjs 与 scripts/release-check.mjs 共用，保证两处对产物命名和
// feed 一致性的判断相同。
import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

export function electronArch(goarch) {
  return goarch === "amd64" ? "x64" : "arm64";
}

export function feedNameFor(goos) {
  if (goos === "windows") return "latest.yml";
  if (goos === "darwin") return "latest-mac.yml";
  return "latest-linux.yml";
}

export function installerNames(goos, goarch, version) {
  const arch = electronArch(goarch);
  if (goos === "windows") return [`odela-${version}-win-${arch}.exe`];
  if (goos === "darwin") return [`odela-${version}-mac-${arch}.dmg`, `odela-${version}-mac-${arch}.zip`];
  return [`odela-${version}-linux-${arch}.AppImage`];
}

export function primaryFeedPath(goos, goarch, version) {
  const arch = electronArch(goarch);
  if (goos === "windows") return `odela-${version}-win-${arch}.exe`;
  if (goos === "darwin") return `odela-${version}-mac-${arch}.zip`;
  return `odela-${version}-linux-${arch}.AppImage`;
}

export function blockmapNames(goos, goarch, version) {
  const arch = electronArch(goarch);
  if (goos === "windows") return [`odela-${version}-win-${arch}.exe.blockmap`];
  if (goos === "darwin") {
    return [
      `odela-${version}-mac-${arch}.dmg.blockmap`,
      `odela-${version}-mac-${arch}.zip.blockmap`,
    ];
  }
  // Linux AppImage 的 blockmap 内嵌在 AppImage 中，latest-linux.yml 以 blockMapSize 描述。
  return [];
}

export function expectedReleaseAssets(goos, goarch, version) {
  return [
    ...installerNames(goos, goarch, version),
    ...blockmapNames(goos, goarch, version),
    feedNameFor(goos),
  ].sort();
}

export function isReleaseAssetName(name) {
  return (
    /^odela-.*\.(exe|dmg|zip|AppImage)$/i.test(name) ||
    /^latest(?:-mac|-linux)?\.ya?ml$/i.test(name) ||
    /\.blockmap$/i.test(name)
  );
}

export function parseLatestYml(text) {
  const parsed = { version: null, path: null, sha512: null, files: [] };
  let current = null;
  let inFiles = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    if (/^version:\s*/.test(line)) {
      parsed.version = line.replace(/^version:\s*/, "").trim().replace(/^['"]|['"]$/g, "");
      continue;
    }
    if (/^files:\s*$/.test(line)) {
      inFiles = true;
      continue;
    }
    if (/^path:\s*/.test(line)) {
      parsed.path = line.replace(/^path:\s*/, "").trim();
      inFiles = false;
      continue;
    }
    if (/^sha512:\s*/.test(line)) {
      parsed.sha512 = line.replace(/^sha512:\s*/, "").trim();
      inFiles = false;
      continue;
    }
    if (/^releaseDate:\s*/.test(line)) {
      inFiles = false;
      continue;
    }
    if (!inFiles) continue;
    const urlMatch = /^\s*-\s*url:\s*(.+?)\s*$/.exec(line);
    if (urlMatch) {
      current = { url: urlMatch[1].replace(/^['"]|['"]$/g, ""), sha512: null, size: null, blockMapSize: null };
      parsed.files.push(current);
      continue;
    }
    if (!current) continue;
    if (/^\s+sha512:\s*/.test(line)) {
      current.sha512 = line.replace(/^\s+sha512:\s*/, "").trim();
      continue;
    }
    if (/^\s+size:\s*/.test(line)) {
      current.size = Number.parseInt(line.replace(/^\s+size:\s*/, "").trim(), 10);
      continue;
    }
    if (/^\s+blockMapSize:\s*/.test(line)) {
      current.blockMapSize = Number.parseInt(line.replace(/^\s+blockMapSize:\s*/, "").trim(), 10);
    }
  }
  return parsed;
}

export async function fileSha512Base64(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha512");
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("base64")))
      .on("error", reject);
  });
}

function fileInfo(file) {
  try {
    return statSync(file);
  } catch {
    return null;
  }
}

/**
 * 校验某平台的 latest*.yml 与安装包/blockmap 一致性；错误通过 report 回调上报。
 * 返回解析后的 feed（供调用方打印）。
 */
export async function verifyUpdaterFeed({ goos, goarch, version, outDir, report }) {
  const feedName = feedNameFor(goos);
  const feedPath = path.join(outDir, feedName);
  if (!existsSync(feedPath)) {
    report(`缺少更新元数据 ${feedName}`);
    return null;
  }
  let text;
  try {
    text = await readFile(feedPath, "utf8");
  } catch (err) {
    report(`${feedName} 无法读取：${err.message}`);
    return null;
  }
  const feed = parseLatestYml(text);
  if (feed.version !== version) {
    report(`${feedName}: version 是 ${JSON.stringify(feed.version)}，应为 ${JSON.stringify(version)}`);
  }
  const primary = primaryFeedPath(goos, goarch, version);
  if (feed.path !== primary) {
    report(`${feedName}: path 是 ${JSON.stringify(feed.path)}，应为 ${JSON.stringify(primary)}`);
  }
  const expectedInstallers = installerNames(goos, goarch, version);
  const urls = new Set(feed.files.map((entry) => entry.url));
  for (const name of expectedInstallers) {
    if (!urls.has(name)) report(`${feedName}: files 缺少 ${name}`);
  }
  for (const entry of feed.files) {
    if (!expectedInstallers.includes(entry.url)) {
      report(`${feedName}: files 含未知产物 ${entry.url}`);
      continue;
    }
    const full = path.join(outDir, entry.url);
    const info = fileInfo(full);
    if (!info?.isFile() || info.size === 0) {
      report(`${feedName}: 引用的 ${entry.url} 不存在或为空`);
      continue;
    }
    if (Number.isFinite(entry.size) && entry.size !== info.size) {
      report(`${feedName}: ${entry.url} size ${entry.size} 与实际 ${info.size} 不一致`);
    }
    if (entry.sha512) {
      const actual = await fileSha512Base64(full);
      if (actual !== entry.sha512) report(`${feedName}: ${entry.url} sha512 与文件不一致`);
    } else {
      report(`${feedName}: ${entry.url} 缺少 sha512`);
    }
    if (goos === "linux") {
      if (!Number.isFinite(entry.blockMapSize) || entry.blockMapSize <= 0) {
        report(`${feedName}: ${entry.url} 缺少有效的 blockMapSize（AppImage 内嵌 blockmap）`);
      }
    } else {
      const blockmap = `${entry.url}.blockmap`;
      const blockInfo = fileInfo(path.join(outDir, blockmap));
      if (!blockInfo?.isFile() || blockInfo.size === 0) report(`${feedName}: 缺少 ${blockmap}`);
    }
  }
  if (feed.sha512 && feed.path) {
    const info = fileInfo(path.join(outDir, feed.path));
    if (info?.isFile() && (await fileSha512Base64(path.join(outDir, feed.path))) !== feed.sha512) {
      report(`${feedName}: 顶层 sha512 与 ${feed.path} 不一致`);
    }
  }
  for (const extra of blockmapNames(goos, goarch, version)) {
    const info = fileInfo(path.join(outDir, extra));
    if (!info?.isFile() || info.size === 0) report(`缺少 blockmap ${extra}`);
  }
  return feed;
}

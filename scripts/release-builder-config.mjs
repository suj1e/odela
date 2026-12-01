import { readFile } from "node:fs/promises";
import path from "node:path";

export async function checkBuilderConfig(root, reportError) {
  const file = path.join(root, "apps", "desktop", "electron-builder.yml");
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    reportError(`${path.relative(root, file)} 无法读取：${err.message}`);
    return;
  }
  const required = [
    [/^appId:\s*org\.flooc\.odela\s*$/m, "appId org.flooc.odela"],
    [/^productName:\s*odela\s*$/m, "productName odela"],
    [/artifactName:\s*\$\{productName\}-\$\{version\}-\$\{os\}-\$\{arch\}\.\$\{ext\}/, "artifactName 带 os/arch/version"],
    [/from:\s*build\/bin/, "extraResources from build/bin"],
    [/to:\s*bin/, "extraResources to bin"],
    [/\bdmg\b/, "macOS dmg"],
    [/\bzip\b/, "macOS zip"],
    [/\bnsis\b/, "Windows nsis"],
    [/\bAppImage\b/, "Linux AppImage"],
    [/\bdeb\b/, "Linux deb"],
    [/^publish:\s*$/m, "publish feed"],
    [/provider:\s*github/, "GitHub update provider"],
    [/owner:\s*suj1e/, "release repo owner"],
    [/repo:\s*odela-releases/, "release repo"],
  ];
  for (const [pattern, label] of required) {
    if (!pattern.test(text)) reportError(`${path.relative(root, file)} 缺少 ${label}`);
  }
}

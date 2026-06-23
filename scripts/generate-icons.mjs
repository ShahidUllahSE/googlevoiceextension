import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.join(__dirname, "../apps/extension/public/icons");

// Minimal valid 16x16 blue PNG (generated once for manifest icons)
const PNG_16_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAKklEQVQ4T2NkYGD4z0ABYBzVMKoBBgZGBkYGBgZGBgZGBgZGBgYGBgYGBgYAAGQBAQf0k8QAAAAASUVORK5CYII=";

const PNG_48_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAKklEQVRoge3OMQEAAAjDMMC/52ECvhBI0xMAAAAAAAAAAAAAAAAAAAAAAADgVw0AAQABz0sQ6QAAAABJRU5ErkJggg==";

const PNG_128_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAAKklEQVR4Ae3BAQ0AAADCIPunfg43YAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4F8NAAEAAc9LEOkAAAAASUVORK5CYII=";

function writeIcon(filename, base64) {
  fs.mkdirSync(iconsDir, { recursive: true });
  fs.writeFileSync(path.join(iconsDir, filename), Buffer.from(base64, "base64"));
}

writeIcon("icon16.png", PNG_16_BASE64);
writeIcon("icon48.png", PNG_48_BASE64);
writeIcon("icon128.png", PNG_128_BASE64);

console.log("Icons generated in apps/extension/public/icons");

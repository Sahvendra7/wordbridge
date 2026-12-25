// Runs after `next build`: tells the offline worker which files this build made, so the whole app opens offline after one visit.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const out = new URL("../out/", import.meta.url);
const files = readdirSync(new URL("_next/static/", out), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.(js|css|woff2)$/.test(f.name))
  .map((f) => `${f.parentPath}/${f.name}`.replaceAll("\\", "/").replace(/^.*\/_next\/static\//, "/_next/static/")).sort();
if (!files.length) throw new Error("No built files found in out/_next/static");
const version = createHash("sha256").update(files.join() + readFileSync(new URL("index.html", out))).digest("hex").slice(0, 10);
const sw = readFileSync(new URL("sw.js", out), "utf8");
const filled = sw.replace("const ASSETS = [];", `const ASSETS = ${JSON.stringify(files)};`).replace("wordbridge-shell-dev", `wordbridge-shell-${version}`);
if (filled === sw) throw new Error("sw.js has no list to fill in");
writeFileSync(new URL("sw.js", out), filled);
console.log(`Offline list: ${files.length} files, version ${version}`);

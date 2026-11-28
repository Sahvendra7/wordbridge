// Production-build secret check: the App Check debug token must never reach the shipped bundle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const TOKEN = "00000000-leak-check-0000-000000000000";
const SITE = "site-key-flows-through";

test("production build contains the site key but never the debug token", () => {
  const out = mkdtempSync(join(tmpdir(), "wb-build-"));
  execFileSync("npx", ["vite", "build", "--outDir", out, "--emptyOutDir"], {
    cwd: web, stdio: "pipe",
    env: { ...process.env, VITE_APPCHECK_DEBUG_TOKEN: TOKEN, VITE_RECAPTCHA_SITE_KEY: SITE },
  });
  const js = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(out, "assets", f), "utf8")).join("\n");
  assert.ok(js.includes(SITE), "site key should be in the bundle (it is public by design)");
  assert.ok(!js.includes(TOKEN), "debug token leaked into the production bundle");
});

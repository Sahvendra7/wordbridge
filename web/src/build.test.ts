// Production-build secret check: the App Check debug token must never reach the shipped bundle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const TOKEN = "00000000-leak-check-0000-000000000000";
const SITE = "site-key-flows-through";

test("production build contains the site key but never the debug token", () => {
  const out = join(web, "out-leak-check"); // its own folder, so the real build in out/ is never the one with the fake key
  execFileSync("npx", ["next", "build"], {
    cwd: web, stdio: "pipe",
    env: { ...process.env, WB_OUT: "out-leak-check", NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN: TOKEN, NEXT_PUBLIC_RECAPTCHA_SITE_KEY: SITE },
  });
  const js = readdirSync(out, { recursive: true, encoding: "utf8" }).filter((f) => /\.(js|html|txt|css)$/.test(f)).map((f) => readFileSync(join(out, f), "utf8")).join("\n");
  rmSync(out, { recursive: true });
  assert.ok(js.includes(SITE), "site key should be in the bundle (it is public by design)");
  assert.ok(!js.includes(TOKEN), "debug token leaked into the production bundle");
});

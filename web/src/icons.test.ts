import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARD_PACKS } from "./board.ts";
import { isIcon } from "./icons.ts";
import drawings from "../../shared/icons.json" with { type: "json" };

test("every icon has a line and a solid drawing, in the commands the iPhone app can read", () => {
  for (const [name, [soft, line, solid]] of Object.entries(drawings)) {
    assert.ok(line && solid, name);
    assert.match(soft + line + solid, /^[MmLlHhVvCcQqZz0-9 .-]+$/, name);
  }
});

test("every picture on the board has an icon", () => {
  for (const pack of BOARD_PACKS) for (const { id, icon } of [pack, ...pack.tiles]) assert.ok(isIcon(icon), `${id}: ${icon}`);
});

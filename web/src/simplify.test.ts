import test from "node:test";
import assert from "node:assert/strict";
import { simplifyForPartner, highlightSimplifyText } from "./simplify.ts";

test("simplifyForPartner breaks dense medical instructions into short icon-tagged bullets", () => {
  const res = simplifyForPartner(
    "Take 2 tablets of metformin 500 mg after breakfast and dinner, and come back to the clinic next Tuesday if you feel dizzy."
  );
  assert.ok(res.bullets.length >= 2);
  assert.equal(res.truncated, false);
  assert.ok(res.bullets.some((b) => /^Come back .* if you feel dizzy\.$/.test(b.text)), "a condition stays with its instruction");
  assert.ok(res.keyFacts.some((f) => f.icon === "pill" && /500 mg|2 tablets/i.test(f.label)));
  assert.ok(res.keyFacts.some((f) => f.icon === "clock" && /breakfast|dinner/i.test(f.label)));
  assert.ok(res.keyFacts.some((f) => f.icon === "calendar" && /tuesday/i.test(f.label)));
  assert.ok(res.keyFacts.some((f) => f.icon === "alert" && /dizzy/i.test(f.label)));
});

test("simplifyForPartner handles empty input, run-on text, and deduplicates repeated lines", () => {
  const empty = simplifyForPartner("   ");
  assert.deepEqual(empty.bullets, []);
  assert.deepEqual(empty.keyFacts, []);
  assert.equal(empty.truncated, false);

  const runOn = simplifyForPartner("Take 1 pill in the morning with food then come back to the clinic on Friday at 10 am");
  assert.ok(runOn.bullets.length >= 2);

  const dup = simplifyForPartner("Drink water.\nDrink water.");
  assert.equal(dup.bullets.length, 1);
});

test("highlightSimplifyText escapes HTML safely and wraps matched terms in <mark>", () => {
  const html = highlightSimplifyText("Take <script> 500 mg on Tuesday", ["500 mg", "Tuesday"]);
  assert.ok(html.includes("&#60;script&#62;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes('<mark class="simplify-hl">500 mg</mark>'));
  assert.ok(html.includes('<mark class="simplify-hl">Tuesday</mark>'));

  assert.equal(highlightSimplifyText("Plain & safe", []), "Plain &#38; safe");
});

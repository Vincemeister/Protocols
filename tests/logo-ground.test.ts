import assert from "node:assert/strict";
import { test } from "node:test";
import { groundFor } from "../src/lib/logo-ground.ts";

type Px = [number, number, number, number];
const CLEAR: Px = [0, 0, 0, 0], BLACK: Px = [10, 10, 10, 255], WHITE: Px = [255, 255, 255, 255], RED: Px = [220, 40, 40, 255];
const logo = (...parts: [Px, number][]) => new Uint8ClampedArray(parts.flatMap(([px, n]) => Array.from({ length: n }, () => px).flat()));

test("a black logo on nothing needs a light badge, a white one a dark badge", () => {
  assert.equal(groundFor(logo([CLEAR, 70], [BLACK, 30])), "light");
  assert.equal(groundFor(logo([CLEAR, 70], [WHITE, 30])), "dark");
  assert.equal(groundFor(logo([CLEAR, 70], [BLACK, 28], [RED, 2])), "light"); // a coloured dot does not save the word
});

test("a logo that shows on both, or brings its own background, is left as it is", () => {
  assert.equal(groundFor(logo([CLEAR, 60], [RED, 40])), undefined);
  assert.equal(groundFor(logo([WHITE, 80], [BLACK, 20])), undefined);
  assert.equal(groundFor(logo([CLEAR, 20], [BLACK, 50], [WHITE, 30])), undefined);
  assert.equal(groundFor(logo([CLEAR, 100])), undefined);
});

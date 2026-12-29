import assert from "node:assert/strict";
import { test } from "node:test";
import { gallery } from "../src/lib/creator/images.ts";

/** The first bytes of a PNG of this size; `mark` makes it another picture. */
function png(width: number, height: number, mark = 0) {
  const bytes = Buffer.alloc(64);
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  bytes[60] = mark;
  return new Uint8Array(bytes);
}

test("the same picture filed under two addresses is kept once, where it came first", () => {
  const front = png(800, 800, 1), side = png(800, 800, 2);
  assert.deepEqual(gallery([front, side, null, png(800, 800, 1), png(800, 800, 2)], false), [front, side]);
});

test("a book's gallery leaves out the 16:9 quote cards, never its first picture; other products keep theirs", () => {
  const cover = png(1067, 1600), spread = png(1600, 1067), card = png(1600, 900);
  assert.deepEqual(gallery([cover, spread, card], true), [cover, spread]);
  assert.deepEqual(gallery([card], true), [card]);
  assert.deepEqual(gallery([cover, card], false), [cover, card]);
});

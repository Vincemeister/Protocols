import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { imageSize } from "@/lib/creator/image-size";
import { scaledDown, sniffImage } from "@/lib/creator/images";
import { entriesOf, linksOf, publicLists, type CatalogueRow } from "@/lib/data/catalogue";
import type { ListRow, ProfileRow } from "@/lib/data/dataset";
import { FILE, sized, sizes } from "@/lib/picture";
import { cardText } from "@/lib/review-text";

const OWN = "https://x.supabase.co/storage/v1/object/public/images/";
const FILE_A = "d0f984f5-c56e-4843-b591-37944e124c52/2fbe2f6c-bbc2-400e-99b9-d6c3c696d3db.jpg";

test("pictures: ours are asked for at a size, any other is left as it is", () => {
  assert.equal(sized(OWN + FILE_A, 480, OWN), `/api/picture/480/${FILE_A}`);
  assert.equal(sizes(OWN + FILE_A, [800, 1200], OWN), `/api/picture/800/${FILE_A} 800w, /api/picture/1200/${FILE_A} 1200w`);
  for (const other of ["/demo/covers/a.png", "https://shop.example/a.jpg", `${OWN}brands/a.gif`, `${OWN}../audio/a.jpg`]) {
    assert.equal(sized(other, 480, OWN), other);
    assert.equal(sizes(other, [800, 1200], OWN), undefined);
  }
});

test("pictures: the address of the resizer cannot lead anywhere but to a stored picture", () => {
  assert.ok(FILE.test(FILE_A));
  for (const bad of ["../audio/x.jpg", "a/../b.jpg", "a/b/c.jpg", "a/b.svg", "a/b.jpg?x=1", "a/b.jpg\n", "b.jpg", "a/%2e%2e.jpg"]) assert.ok(!FILE.test(bad), bad);
});

test("a found picture larger than it is ever shown is scaled down; a small one keeps its bytes", async () => {
  const make = (side: number) => sharp({ create: { width: side, height: side / 2, channels: 3, background: "#cc8866" } }).jpeg({ quality: 100 }).toBuffer().then((b) => new Uint8Array(b));
  const big = await scaledDown(await make(3000));
  assert.equal(sniffImage(big)?.ext, "webp");
  assert.deepEqual(imageSize(big), { width: 1600, height: 800 });
  const small = await make(600);
  assert.equal(await scaledDown(small), small);
  const junk = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
  assert.equal(await scaledDown(junk), junk);
});

test("card text: a long review is cut at a word, a short one is whole", () => {
  assert.equal(cardText("Short and sweet.", "Pod"), "Short and sweet.");
  const cut = cardText("I use this every day. ".repeat(60), "Pod");
  assert.ok(cut.length <= 421 && /\w[.]?…$/.test(cut));
});

test("catalogue: only reviewed products in public lists of public profiles, newest first, numbered as in their list", () => {
  const profile = (id: string, is_public = true) => ({ id, username: id, display_name: id.toUpperCase(), avatar_url: null, is_public }) as ProfileRow;
  const list = (id: string, owner_id: string, is_public = true) => ({ id, owner_id, slug: id, name: id, is_public, position: 0 }) as ListRow;
  const row = (id: string, list_id: string, owner_id: string, position: number, at: string | null, more: Partial<CatalogueRow> = {}): CatalogueRow =>
    ({ id, list_id, owner_id, slug: id, name: id, brand: null, image_url: null, position, item_id: null, is_book: false, review: { published_at: at, updated_at: at ?? "" }, ...more });
  const entries = entriesOf({
    profiles: [profile("ann"), profile("hid", false)],
    lists: [list("books", "ann"), list("draft", "ann", false), list("hidden", "hid")],
    products: [
      row("b", "books", "ann", 5, "2026-01-02"), row("unreviewed", "books", "ann", 1, null),
      row("a", "books", "ann", 2, "2026-01-05", { item_id: "i1", review: { published_at: "2026-01-05", updated_at: "2026-01-05", is_verbatim: true, source_published_at: "2020-01-01", sponsored: true } }),
      row("c", "draft", "ann", 1, "2026-01-03"), row("d", "hidden", "hid", 1, "2026-01-04"),
    ],
  });
  assert.deepEqual(entries.map((e) => [e.id, e.position, e.href, e.datedAt]), [["b", 2, "/ann/books/b", "2026-01-02"], ["a", 1, "/ann/books/a", "2020-01-01"]]);
  assert.deepEqual(linksOf(entries), { products: [{ id: "a", item: "i1", book: false }], sponsored: ["a"] });
});

test("a creator's lists stand in alphabetical order, whatever order they were made in", () => {
  const list = (name: string, position: number, owner_id = "ann", is_public = true) => ({ name, position, owner_id, is_public });
  const lists = [list("Tech & audio", 0), list("books", 3), list("Apps & software", 2), list("Draft", 1, "ann", false), list("Another's", 0, "bob")];
  assert.deepEqual(publicLists(lists, "ann").map((l) => l.name), ["Apps & software", "books", "Tech & audio"]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { extractProduct } from "../src/lib/scrape/extract.ts";
import { pageGallery } from "../src/lib/scrape/gallery.ts";
import { sayMissing } from "../src/lib/seed/picture-answer.ts";

// Each page below is made up, in the shape a real shop's page had on 26 Dec 2026.
const PAGE = "https://shop.example.com/p/thing";
const cdn = (file: string) => `https://cdn.example.com/files/${file}`;
const last = (urls: string[]) => urls.map((u) => new URL(u).pathname.split("/").pop());

test("the list the main picture stands in is the gallery, whatever its files are called", () => {
  const data = JSON.stringify({ variants: [{ images: [cdn("2006-zr-bo-rd.png"), cdn("front-OMhI8Mws.png"), cdn("back-Ehx7i.png")] }], related: [{ name: "Other", price: 5, image: cdn("other-camera-1.png") }] });
  const html = `<meta property="og:image" content="${cdn("2006-zr-bo-rd.png")}"><script id="__NEXT_DATA__" type="application/json">${data}</script>`;
  assert.deepEqual(last(pageGallery(html, { name: "ZR", main: cdn("2006-zr-bo-rd.png"), url: PAGE })), ["2006-zr-bo-rd.png", "front-OMhI8Mws.png", "back-Ehx7i.png"]);
});

test("a row of recommendations around the main picture is not its gallery", () => {
  const row = JSON.stringify({ items: [{ handle: "a", price: 1, image: cdn("alpha-camera.png") }, { handle: "b", price: 2, image: cdn("beta-tripod.png") }] });
  assert.deepEqual(last(pageGallery(`<script>${row}</script>`, { name: "Alpha", main: cdn("alpha-camera.png"), url: PAGE })), ["alpha-camera.png"]);
});

test("files named like the main picture belong to it, at their largest size, behind a resizer or not", () => {
  const html = `<img src="/_next/image?url=${encodeURIComponent(cdn("Dusk-Mattress-Carousel-A-2.jpg"))}&amp;w=640&amp;q=75" alt="">
    <img srcset="https://cdn.example.com/files/Dusk-Mattress-Carousel-A-3.jpg?width=300 300w, https://cdn.example.com/files/Dusk-Mattress-Carousel-A-3.jpg?width=2048 2048w">
    <img src="${cdn("Dusk-Mattress-thumb-1.jpg")}"><img src="${cdn("free-pillow.jpg")}" alt="Two free pillows">`;
  assert.deepEqual(pageGallery(html, { name: "Dusk", main: cdn("Dusk-Mattress-Carousel-A-1.jpg"), url: PAGE }), [
    cdn("Dusk-Mattress-Carousel-A-1.jpg"), cdn("Dusk-Mattress-Carousel-A-2.jpg"), `${cdn("Dusk-Mattress-Carousel-A-3.jpg")}?width=2048`,
  ]);
});

test("without a main picture, what names the product is taken; menus, logos, reviewers and counters are not", () => {
  const html = `<title>Explore Buds4 Pro – Wireless Earbuds</title>
    <img src="//cdn.example.com/gnb/GNB_Buds4-Pro_88x88.png" alt="Galaxy Buds4 Pro"><img src="${cdn("galaxy-buds4-pro-logo.png")}">
    <img src="https://photos.bazaarvoice.com/photo/1.jpg" alt="Galaxy Buds4 Pro"><img src="https://metrics.example.com/b/ss/1.png?page=galaxy_buds4_pro">
    <img src="${cdn("galaxy-buds4-pro-sound.jpg")}"><img src="${cdn("galaxy-buds4-pro-sound-mo.jpg")}"><img src="${cdn("kv.jpg")}" alt="Galaxy Buds4 Pro in white"><img src="${cdn("galaxy-watch9.jpg")}" alt="Galaxy Watch9">`;
  assert.deepEqual(last(pageGallery(html, { name: "Explore Buds4 Pro", known: "Galaxy Buds4 Pro", url: PAGE })), ["galaxy-buds4-pro-sound.jpg", "kv.jpg"]);
  assert.deepEqual(pageGallery(html, { name: "Explore Buds4 Pro", url: PAGE }), []); // a page that sells nothing, and no name to go by
});

test("on a brand's own site its products go without the brand's name", () => {
  const html = `<img src="${cdn("pair03b.jpg")}" alt="Air Pro Anodized"><img src="${cdn("pair05a.jpg")}" alt="Air in Anodized">`;
  assert.deepEqual(last(pageGallery(html, { name: "Desks", known: "XDesk Air Pro", url: "https://www.xdesk.com/air-pro" })), ["pair03b.jpg"]);
});

test("the reader uses the page's gallery only when the tags name one picture or none", () => {
  const html = (images: string[]) => `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Desk Shelf", image: images })}</script><img src="${cdn("desk-shelf-walnut-2.jpg")}">`;
  assert.deepEqual(last(extractProduct(html([cdn("desk-shelf-walnut-1.jpg")]), PAGE)!.images), ["desk-shelf-walnut-1.jpg", "desk-shelf-walnut-2.jpg"]);
  assert.deepEqual(last(extractProduct(html([cdn("a.jpg"), cdn("b.jpg")]), PAGE)!.images), ["a.jpg", "b.jpg"]);
});

test("what could not be fetched is said by its reason", () => {
  assert.equal(sayMissing([{ name: "Cooler", why: "refused" }, { name: "Old app", why: "gone" }, { name: "Watch", why: "refused" }]),
    "The shop turns our server away: Cooler, Watch. The page is gone: Old app.");
  assert.equal(sayMissing([]), "");
});

test("a number in a zoom attribute is no address (Oppo)", () => {
  const html = `<title>Find X10</title><meta property="og:image" content="${cdn("find-x10-white.png")}"><img data-zoom-image="0"><img data-zoom-image="1">`;
  assert.deepEqual(last(extractProduct(html, PAGE)!.images), ["find-x10-white.png"]);
});

test("an odd page does not hold the server up", () => {
  const start = performance.now();
  pageGallery(`<img src="https://res.example.com/image/upload/${"a_b_c_d_e_f/".repeat(12)}x.png">${"\\".repeat(200_000)}`, { name: "Desk", url: PAGE });
  assert.ok(performance.now() - start < 1000);
});

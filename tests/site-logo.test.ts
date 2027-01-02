import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { drawLogo } from "../src/lib/creator/images.ts";
import { extractProduct } from "../src/lib/scrape/extract.ts";
import { headerLogos } from "../src/lib/scrape/site-logo.ts";

const PAGE = "https://www.pan.example/products/pan";

test("the logo in the head row: the picture in the link home, called a logo", () => {
  const top = (inside: string) => `<header>${inside}</header><main><a href="/"><img class="logo" src="/late.png"></a></main>`;
  assert.deepEqual(headerLogos(top(`<a href="/" class="site-logo"><img src="data:image/gif;base64,x" data-src="/w.png"></a>`), PAGE), ["/w.png"]);
  assert.deepEqual(headerLogos(top(`<h1 class="header__logo"><a href="https://pan.example/en-us/"><img src="/w.svg"></a></h1>`), PAGE), ["/w.svg"]);
  // Not the way home, or nothing says it is a logo.
  assert.deepEqual(headerLogos(top(`<a href="/press"><img class="logo" src="/times.png"></a><a href="/"><svg class="house"></svg></a>`), PAGE), []);
  const [drawn] = headerLogos(top(`<a href="/" aria-label="Logo"><svg viewBox="0 0 9 3"><path d="M0 0h9v3z"/></svg></a>`), PAGE);
  assert.match(Buffer.from(drawn.split(",")[1], "base64").toString(), /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox/);
});

test("a page's logos, best first; only one that can be kept as it is stands alone", () => {
  const html = `<title>Pan</title><link rel="icon" href="//www.pan.example/cdn/shop/files/f.png?crop=center&height=32&width=32"><header><a href="/"><img class="logo" src="/w.svg"></a></header>`;
  const found = extractProduct(html, PAGE);
  assert.deepEqual(found?.logos, ["https://www.pan.example/w.svg", "https://www.pan.example/cdn/shop/files/f.png?width=1600"]);
  assert.equal(found?.logo, found?.logos?.[1]);
  assert.equal(extractProduct(html, "https://www.etsy.com/listing/1")?.logos, undefined);
});

test("a drawn logo becomes a picture, its empty edges cut off; an empty drawing does not", async () => {
  const svg = (inside: string, size = `viewBox="0 0 300 100"`) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${inside}</svg>`);
  const made = await drawLogo(svg(`<path d="M100 40h100v20h-100z"/><circle cx="110" cy="45" r="9" fill="red"/>`));
  const { width, height, format } = await sharp(made!).metadata();
  assert.equal(format, "png");
  assert.ok(width! > 300 && width! / height! > 3, `${width}x${height}`);
  assert.equal(await drawLogo(svg(`<use href="#elsewhere"/>`)), null);
  assert.equal(await drawLogo(Buffer.from("<svg><broken")), null);
});

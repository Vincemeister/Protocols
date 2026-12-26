import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { brandPage } from "../src/lib/brands/site.ts";
import { drawShowcase } from "../src/lib/creator/showcase.ts";
import { extractProduct, fromAppStoreJson, tidyImages } from "../src/lib/scrape/extract.ts";
import { appStorePictures, fromSteamJson, groupsOf, isAppOfBrand, isAppOfPage, linkedAppId, macPageUrl, macPictures, showcaseShots, showcaseUrl, steamDetailsUrl } from "../src/lib/scrape/apps.ts";
import { isMostlyGround } from "../src/lib/scrape/plain.ts";

const shot = (n: number, size = "392x696bb.png") => `https://is1-ssl.mzstatic.com/image/thumb/a/${n}.png/${size}`;
const ICON = "https://is1-ssl.mzstatic.com/a/512x512bb.jpg";

test("an App Store app shows its screenshots, side by side; the icon is its logo", () => {
  const p = fromAppStoreJson(JSON.stringify({ results: [{
    trackName: "Calm", sellerName: "Calm.com, Inc.", artistName: "Calm", artworkUrl512: ICON, sellerUrl: "https://www.calm.com",
    screenshotUrls: [1, 2, 3, 4, 5].map((n) => shot(n)), ipadScreenshotUrls: [shot(9, "552x414bb.png")],
  }] }), "https://apps.apple.com/us/app/calm/id571800810");
  assert.ok(p);
  assert.equal(p.images.length, 3); // three phones, two phones, one wide tablet picture
  assert.deepEqual(showcaseShots(p.images[0]), [1, 2, 3].map((n) => shot(n, "1600x1600bb.jpg")));
  assert.equal(p.images[2], shot(9, "1600x1600bb.jpg"));
  assert.ok(!p.images.includes(ICON));
  assert.equal(p.icon, ICON);
  assert.equal(p.logo, ICON);
});

test("an icon is a brand's logo only when app and brand are one", () => {
  for (const [brand, app] of [["Calm", "Calm"], ["Copilot Money", "Copilot: Track & Budget Money"], ["The Way App", "The Way: Meditation & Zen"], ["Lux Light Meter", "Lux Light Meter Pro"], ["Empower", "Empower ®"], ["Obsidian", "Obsidian - Connected Notes"]]) assert.ok(isAppOfBrand(brand, app), brand);
  for (const [brand, app] of [["Google", "Google Gemini"], ["OpenAI", "ChatGPT"], ["Amazon", "Amazon Kindle: Reading App"], ["Anthropic", "Claude by Anthropic"], ["Sam Harris", "Waking Up"]]) assert.ok(!isAppOfBrand(brand, app), brand);
});

test("screenshots go in groups without a lonely last one", () => {
  const sizes = (n: number) => groupsOf(Array.from({ length: n }, (_, i) => i), 3).map((g) => g.length);
  assert.deepEqual([1, 2, 4, 5, 7, 10].map(sizes), [[1], [2], [2, 2], [3, 2], [3, 2, 2], [3, 3, 2, 2]]);
  assert.deepEqual(groupsOf([1, 2, 3, 4], 3).flat(), [1, 2, 3, 4]);
  assert.deepEqual(appStorePictures({ screenshotUrls: [] }), []);
});

test("software of the desk shows the computer's screenshots first", () => {
  const app = { screenshotUrls: [shot(1), shot(2)], ipadScreenshotUrls: [shot(9, "552x414bb.png")] };
  const mac = ["https://is1-ssl.mzstatic.com/m1/1600x1600bb.jpg"], phones = showcaseUrl([shot(1, "1600x1600bb.jpg"), shot(2, "1600x1600bb.jpg")]), pad = shot(9, "1600x1600bb.jpg");
  assert.deepEqual(appStorePictures({ ...app, primaryGenreName: "Productivity" }, mac), [...mac, pad, phones]);
  assert.deepEqual(appStorePictures({ ...app, primaryGenreName: "Productivity" }), [pad, phones]); // no Mac version: the wide tablet picture
  assert.deepEqual(appStorePictures({ ...app, primaryGenreName: "Health & Fitness" }, mac), [phones, ...mac, pad]);
});

test("the Mac's screenshots are read from the store page's own data", () => {
  assert.equal(macPageUrl("https://itunes.apple.com/lookup?id=1487937127&country=de"), "https://apps.apple.com/de/app/id1487937127?platform=mac");
  const data = { data: [{ data: { shelfMapping: { product_media_mac_: { items: [{ screenshot: { template: "https://is1-ssl.mzstatic.com/m1.jpg/{w}x{h}{c}.{f}" } }] } } } }] };
  assert.deepEqual(macPictures(`<script type="application/json" id="serialized-server-data">${JSON.stringify(data)}</script>`), ["https://is1-ssl.mzstatic.com/m1.jpg/1600x1600bb.jpg"]);
  assert.deepEqual(macPictures("<html></html>"), []);
});

test("software's own page: its sharing picture and screenshots, not the icon it names as its image", () => {
  const ld = '<script type="application/ld+json">{"@type":"SoftwareApplication","name":"Alfred","image":"https://a.com/icon.png","screenshot":["https://a.com/window.png"]}</script>';
  assert.deepEqual(extractProduct(`${ld}<meta property="og:image" content="https://a.com/hero.png">`, "https://a.com/alfred")?.images, ["https://a.com/hero.png", "https://a.com/window.png"]);
  assert.deepEqual(extractProduct(ld.replace(/,"screenshot":\[.*?\]/, ""), "https://a.com/alfred")?.images, ["https://a.com/icon.png"]);
});

test("a set of screenshots is one address, which survives tidying", () => {
  const url = showcaseUrl([shot(1), shot(2), shot(3)]);
  assert.deepEqual(showcaseShots(tidyImages([url], "https://apps.apple.com/")[0]), [shot(1), shot(2), shot(3)]);
  assert.equal(showcaseShots("https://shop.com/a.jpg#zoom"), null);
});

test("a Google Play page gives its screenshots and keeps the icon as the logo", () => {
  const img = (n: number) => `<img src="https://play-lh.googleusercontent.com/shot${n}=w526-h296-rw" alt="Screenshot ${n} of 2" itemprop="image" />`;
  const p = extractProduct(`<script type="application/ld+json">{"@type":"SoftwareApplication","name":"Relay for reddit","image":"https://play-lh.googleusercontent.com/icon","author":{"@type":"Person","name":"DBrady","url":"https://relay.example"}}</script>${img(1)}${img(2)}<img src="https://play-lh.googleusercontent.com/other=s64" alt="Another app">`, "https://play.google.com/store/apps/details?id=free.reddit.news");
  assert.ok(p);
  assert.equal(p.images.length, 1);
  assert.deepEqual(showcaseShots(p.images[0]), ["https://play-lh.googleusercontent.com/shot1=w1600-h1600", "https://play-lh.googleusercontent.com/shot2=w1600-h1600"]);
  assert.equal(p.icon, "https://play-lh.googleusercontent.com/icon");
  assert.equal(p.logo, undefined); // DBrady is not Relay
  assert.equal(p.maker, "https://relay.example");
});

test("a Steam game is read from Steam's own data", () => {
  assert.equal(steamDetailsUrl("https://store.steampowered.com/app/1086940/Baldurs_Gate_3/"), "https://store.steampowered.com/api/appdetails?appids=1086940&l=en");
  assert.equal(steamDetailsUrl("https://example.com/app/1/"), null);
  const game = fromSteamJson(JSON.stringify({ 1086940: { data: { name: "Baldur's Gate 3", developers: ["Larian Studios"], header_image: "https://s/h.jpg", screenshots: [{ path_full: "https://s/1.jpg" }] } } }));
  assert.deepEqual(game, { name: "Baldur's Gate 3", brand: "Larian Studios", images: ["https://s/1.jpg"], url: "https://store.steampowered.com/app/1086940/" });
  assert.equal(fromSteamJson(JSON.stringify({ 1: { success: false } })), null);
});

test("a website's own app is found; a shop's companion app is not taken for the product", () => {
  assert.equal(linkedAppId('<meta name="apple-itunes-app" content="app-id=1307736395, x=y">'), "1307736395");
  assert.equal(linkedAppId('<a href="https://apps.apple.com/us/app/consensus/id6754839722?l=en">'), "6754839722");
  assert.equal(linkedAppId('<meta name="apple-itunes-app" content="app-id=1043837948"><button>Add to cart</button>'), null);
  assert.ok(isAppOfPage("Consensus: AI Search", { name: "AI for research", url: "https://consensus.app/" }));
  assert.ok(!isAppOfPage("Spotify: Music and Podcasts", { name: "Some podcast", url: "https://podcast.com/" }));
});

test("the Brands tab looks for a logo on the brand's site first, then in the app store", () => {
  const app = "https://apps.apple.com/us/app/calm/id571800810";
  assert.deepEqual(brandPage("Calm", [app, "https://www.calm.com/"]), { url: "https://www.calm.com/", own: true });
  assert.deepEqual(brandPage("Calm", ["https://shop.example/calm", app]), { url: app, own: true });
});

test("screenshots are drawn side by side at a card's shape; a logo card is told from a picture", async () => {
  const tall = (background: string) => sharp({ create: { width: 460, height: 1000, channels: 3, background } }).png().toBuffer();
  const drawn = await drawShowcase([await tall("#f00"), await tall("#0f0"), new Uint8Array([1, 2])]);
  const { width, height, hasAlpha } = await sharp(drawn!).metadata();
  assert.deepEqual([width, height, hasAlpha], [1600, 1200, true]);
  assert.equal(await drawShowcase([new Uint8Array([1])]), null);

  const card = sharp({ create: { width: 400, height: 200, channels: 3, background: "#fff" } }).composite([{ input: await sharp({ create: { width: 100, height: 40, channels: 3, background: "#123" } }).png().toBuffer() }]);
  assert.equal(await isMostlyGround(await card.png().toBuffer()), true);
  assert.equal(await isMostlyGround(drawn!), false);
});

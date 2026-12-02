import assert from "node:assert/strict";
import { test } from "node:test";
import { fromLazadaService, fromShopeeService, fromTokopediaService, lazadaItemId, lazadaRegion, serviceFor } from "../src/lib/scrape/services.ts";

test("serviceFor: which addresses go to a data service", () => {
  assert.equal(serviceFor("https://peakdesign.com/products/everyday-sling"), null);
  assert.equal(serviceFor("https://www.amazon.com/s?k=charger"), null); // a search, not a product
  assert.equal(serviceFor("https://www.amazon.de/dp/B0CFPJYX7P")?.marketplace, "amazon");
  assert.equal(serviceFor("https://www.tokopedia.com/eigeradventure"), null); // a shop, not a product
  assert.equal(serviceFor("https://www.tokopedia.com/eigeradventure/carrier-60l")?.marketplace, "tokopedia");
  assert.equal(serviceFor("https://shopee.sg/"), null);
  assert.equal(serviceFor("https://shp.ee/abc123")?.marketplace, "shopee");
  assert.equal(serviceFor("https://shopee.com.my/product/1/2")?.method, "POST");
  assert.equal(serviceFor("https://www.lazada.co.id/shop/anker"), null); // no item number
  assert.equal(serviceFor("https://www.lazada.co.id/products/pdp-i7654321.html")?.url, "https://lazada-datahub.p.rapidapi.com/item_detail_2?itemId=7654321&region=ID");
  assert.equal(serviceFor("notlazada.example.com/products/x-i7654321.html"), null);
});

test("Lazada: item number and country", () => {
  assert.equal(lazadaItemId("https://www.lazada.com.my/products/x-y-i301234567-s527654321.html?spm=1"), "301234567");
  assert.equal(lazadaItemId("https://www.lazada.com.my/products/pdp-i301234567.html"), "301234567");
  assert.equal(lazadaItemId("https://www.lazada.com.my/catalog/?q=i301"), null);
  assert.deepEqual(["lazada.sg", "lazada.com.my", "lazada.co.th", "lazada.com.ph", "lazada.vn", "lazada.co.id", "lazada.com"].map((d) => lazadaRegion(`https://www.${d}/x`)), ["SG", "MY", "TH", "PH", "VN", "ID", "ID"]);
});

test("the services' answers: a missing name, an error code or broken JSON is nothing", () => {
  const url = "https://shopee.co.id/x-i.1.2";
  assert.equal(fromShopeeService(JSON.stringify({ code: 404, data: { title: "x" } }), url), null);
  assert.equal(fromShopeeService(JSON.stringify({ code: 200, data: { main_imgs: [] } }), url), null);
  assert.equal(fromShopeeService("<html>Too many requests</html>", url), null);
  assert.equal(fromTokopediaService(JSON.stringify({ message: "You are not subscribed to this API." }), "https://www.tokopedia.com/a/b"), null);
  assert.equal(fromLazadaService(JSON.stringify({ result: { status: { code: 205 }, item: { title: "x" } } }), "https://www.lazada.sg/products/x-i1234567.html"), null);
});

test("the services' answers: long names are cut, pictures may be objects, a short link is kept as pasted", () => {
  const long = "Sepatu Lari Pria Wanita Original Import ".repeat(5);
  const toko = fromTokopediaService(JSON.stringify({ title: long, images: [{ url: "https://images.tokopedia.net/a.jpg" }, "http://images.tokopedia.net/b.jpg", 7] }), "https://www.tokopedia.com/a/b?x=1");
  assert.ok(toko && toko.name.length <= 80);
  assert.deepEqual(toko?.images, ["https://images.tokopedia.net/a.jpg", "https://images.tokopedia.net/b.jpg"]);
  const short = fromShopeeService(JSON.stringify({ code: 200, data: { title: "Tumbler", main_imgs: [] } }), "https://shp.ee/abc123?smtt=0.0.9");
  assert.equal(short?.url, "https://shp.ee/abc123?smtt=0.0.9");
});

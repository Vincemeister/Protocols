// Apps and games: what the stores show for them. A store's own data gives an
// icon and the screenshots its page shows; the icon is a logo, never the
// product's picture (Vini, 26 Dec 2026: "it's better to have some other kind
// of image there… a hero image or showcase image as found on the app stores").
// Pure, unit-tested in tests/apps.test.ts.

/** How many of a store's pictures a product starts with. */
const MAX_PANELS = 4, MAX_TABLET = 2, MAX_WIDE = 8, MAX_MAC = 5, MAX_MAC_AFTER = 3;

/** Letters and digits only, accents dropped. */
const letters = (value: string) => value.toLowerCase().replace(/ø/g, "o").normalize("NFD").replace(/[^a-z0-9]/g, "");

/** "Monarch: Budget & Track Money" → "Monarch": stores let an app put its slogan after its name. */
export const appTitle = (name: string) => name.split(/\s*[:|–—]\s*|\s+-\s+/)[0].trim() || name;

/**
 * Whether an app's icon may stand for a brand: the app and the brand are the
 * same thing (Calm by Calm, "Copilot" by Copilot Money). Not "Google Gemini"
 * for Google, whose badge would then show Gemini's icon on every Google product.
 */
export function isAppOfBrand(brand: string, appName: string): boolean {
  const b = letters(brand), a = letters(appTitle(appName));
  if (b.length < 2 || a.length < 2) return false;
  if (a === b || (a.length >= 3 && b.startsWith(a))) return true;
  return a.startsWith(b) && /^(app|mobile|pro|plus|\d+)$/.test(a.slice(b.length));
}

/** Whether an app a web page links to is the thing the page is about, not some other app it mentions. */
export function isAppOfPage(appName: string, page: { name: string; brand?: string; url: string }): boolean {
  const a = letters(appTitle(appName));
  if (a.length < 3) return false;
  const host = letters(new URL(page.url).hostname.replace(/^www\./, "").replace(/\.[^.]+$/, ""));
  return host.includes(a) || letters(page.name).startsWith(a) || isAppOfBrand(page.brand ?? "", appName);
}

// ---------------------------------------------------------------------------
// Showcase pictures. A phone's screenshot is a tall strip, and every frame in
// the app is wide or square: one alone would lose its top and bottom. So they
// are shown the way a store shows them, side by side. One address stands for
// the set: the first screenshot's, with the others after the "#". A browser
// ignores that part and shows the first; storeImageFromUrl draws them together.
// ---------------------------------------------------------------------------

/** One address for several screenshots shown side by side. */
export function showcaseUrl(shots: string[]) {
  return shots.length < 2 ? shots[0] : `${shots[0]}#${new URLSearchParams(shots.slice(1).map((s) => ["beside", s])).toString()}`;
}

/** The screenshots behind such an address, at most three; null for an ordinary picture. */
export function showcaseShots(address: string): string[] | null {
  const [first, rest] = address.split("#");
  const others = rest ? new URLSearchParams(rest).getAll("beside") : [];
  return others.length ? [first, ...others].slice(0, 3) : null;
}

/** Into groups of at most `size`, none of them a single one when that can be helped: 7 → 3, 2, 2. */
export function groupsOf<T>(items: T[], size: number): T[][] {
  const count = Math.ceil(items.length / size);
  return Array.from({ length: count }, (_, i) => {
    const from = i * Math.floor(items.length / count) + Math.min(i, items.length % count);
    return items.slice(from, from + Math.floor(items.length / count) + (i < items.length % count ? 1 : 0));
  });
}

const panels = (shots: string[], size: number, most: number) => groupsOf(shots, size).slice(0, most).map(showcaseUrl);

/** The size Apple put in a picture's address: ".../392x696bb.jpg". */
const APPLE_SIZE = /\/(\d+)x(\d+)(bb)?\.(jpe?g|png|webp)$/i;
const appleShot = (url: string) => {
  const m = url.match(APPLE_SIZE);
  // The box to fit it into: 1600 is the longest side we store.
  return { url: m ? url.replace(APPLE_SIZE, "/1600x1600bb.jpg") : url, tall: m ? Number(m[2]) > Number(m[1]) : true };
};

/** App Store categories of things people mostly do at a computer: writing, building, designing (Vince, 26 Dec: "if some apps are more desktop-heavy"). */
const DESK_WORK = ["Productivity", "Developer Tools", "Business", "Graphics & Design"];

/**
 * An App Store app's pictures: its phone screenshots side by side, then the
 * Mac's, then the tablet's. For software of the desk the computer's come
 * first, or a wide tablet's when it has no Mac version. Wide ones stand alone.
 */
export function appStorePictures(app: { screenshotUrls?: string[]; ipadScreenshotUrls?: string[]; primaryGenreName?: string }, mac: string[] = []): string[] {
  const phone = (app.screenshotUrls ?? []).map(appleShot), tablet = (app.ipadScreenshotUrls ?? []).map(appleShot);
  const wide = [...phone, ...tablet].filter((s) => !s.tall).map((s) => s.url);
  const phones = panels(phone.filter((s) => s.tall).map((s) => s.url), 3, MAX_PANELS);
  const tablets = panels(tablet.filter((s) => s.tall).map((s) => s.url), 2, MAX_TABLET);
  if (DESK_WORK.includes(app.primaryGenreName ?? "")) return [...mac.slice(0, MAX_MAC), ...wide.slice(0, mac.length ? MAX_MAC_AFTER : MAX_MAC), ...phones, ...tablets];
  return [...phones, ...mac.slice(0, MAX_MAC_AFTER), ...wide.slice(0, MAX_WIDE), ...tablets];
}

/** An App Store page as a Mac is shown it: Apple's lookup leaves the Mac's screenshots out. */
export function macPageUrl(lookupUrl: string) {
  const asked = new URL(lookupUrl).searchParams;
  return `https://apps.apple.com/${asked.get("country") ?? "us"}/app/id${asked.get("id")}?platform=mac`;
}

/** The Mac screenshots in that page's own data; none for an app without a Mac version. */
export function macPictures(html: string): string[] {
  const data = html.match(/id=["']?serialized-server-data["']?[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!data) return [];
  try {
    const page = JSON.parse(data) as { data?: { data?: { shelfMapping?: Record<string, { items?: { screenshot?: { template?: string } }[] }> } }[] };
    const items = page.data?.[0]?.data?.shelfMapping?.product_media_mac_?.items ?? [];
    return items.flatMap((item) => {
      const template = item.screenshot?.template;
      return template ? [template.replace("{w}x{h}{c}.{f}", "1600x1600bb.jpg")] : [];
    });
  } catch {
    return [];
  }
}

/** A Google Play page's screenshots, from its own markup, asked for at a size worth storing. */
export function playPictures(html: string): string[] {
  const shots: string[] = [];
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\balt=["']Screenshot\b/i.test(m[0])) continue;
    const src = m[0].match(/\ssrc=["'](https:\/\/play-lh\.googleusercontent\.com\/[^"'=]+)/i)?.[1];
    if (src && !shots.includes(`${src}=w1600-h1600`)) shots.push(`${src}=w1600-h1600`);
  }
  return panels(shots, 3, MAX_PANELS);
}

/** A Steam address → its store's own data. */
export function steamDetailsUrl(pageUrl: string) {
  const url = new URL(pageUrl);
  const id = url.hostname === "store.steampowered.com" ? url.pathname.match(/^\/(?:agecheck\/)?app\/(\d+)/)?.[1] : null;
  return id ? `https://store.steampowered.com/api/appdetails?appids=${id}&l=en` : null;
}

export function fromSteamJson(body: string): { name: string; brand?: string; images: string[]; url: string } | null {
  try {
    const [id, answer] = Object.entries(JSON.parse(body) as Record<string, { data?: { name?: string; developers?: string[]; header_image?: string; screenshots?: { path_full?: string }[] } }>)[0];
    const game = answer.data;
    if (!game?.name) return null;
    const shots = (game.screenshots ?? []).flatMap((s) => s.path_full ?? []).slice(0, MAX_WIDE);
    return { name: game.name, brand: game.developers?.[0], images: shots.length ? shots : [game.header_image ?? ""].filter(Boolean), url: `https://store.steampowered.com/app/${id}/` };
  } catch {
    return null;
  }
}

/**
 * The App Store app a web page points to: the banner it asks iPhones to show,
 * else the first App Store link in it. Not for a page that sells things: a
 * ring or a mattress has a companion app, and its screenshots are not the product.
 */
export function linkedAppId(html: string): string | null {
  if (/add[\s-]to[\s-](cart|bag|basket)|href=["'][^"']*\/(cart|basket|checkout)\b|free shipping/i.test(html)) return null;
  const banner = html.match(/<meta\b[^>]*apple-itunes-app[^>]*>/i)?.[0].match(/app-id=(\d+)/i)?.[1];
  return banner ?? html.match(/https?:(?:\/\/|\\\/\\\/)(?:apps|itunes)\.apple\.com[^"'\s<>]*?\bid(\d{6,})/i)?.[1] ?? null;
}

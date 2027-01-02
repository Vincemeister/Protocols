import { attributes, decodeEntities } from "./markup";

// Where a brand's site shows its logo when its data does not name one: in the
// page's head row, as the link back to the home page. Most shops draw it as an
// SVG, in a file or written into the page, which storage does not keep; the
// caller turns it into a picture (readLogo in creator/images.ts).

/** An inline drawing longer than this is an illustration, not a logo. */
const LONGEST_DRAWING = 60_000;
/** "/", "/en", "/en-us/": the home page, in whatever language. */
const HOME = /^\/([a-z]{2}([-_][a-z]{2})?\/?)?$/i;

function isHome(href: string | undefined, pageUrl: string) {
  if (!href) return false;
  try {
    const to = new URL(decodeEntities(href), pageUrl), page = new URL(pageUrl);
    return to.hostname.replace(/^www\./, "") === page.hostname.replace(/^www\./, "") && HOME.test(to.pathname) && !to.hash;
  } catch {
    return false;
  }
}

/** A drawing written into the page, as an address of its own. */
function drawing(svg: string) {
  if (svg.length > LONGEST_DRAWING) return null;
  const whole = /\sxmlns\s*=/.test(svg.slice(0, svg.indexOf(">"))) ? svg : svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;base64,${Buffer.from(whole).toString("base64")}`;
}

/**
 * The logo in a page's head row: the picture inside the link to the home page,
 * and only where the markup calls it a logo, so that a little house or an
 * award badge is never taken for one. Addresses as written, best first.
 */
export function headerLogos(html: string, pageUrl: string): string[] {
  // Up to where the page itself begins; a page may have several <header>s, a banner's first.
  const main = html.search(/<main\b/i), end = main > 0 ? main : html.search(/<\/header>/i);
  const top = html.slice(0, end > 0 ? end : 400_000);
  const out: string[] = [];
  for (const m of top.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
    const [link] = m, open = link.slice(0, link.indexOf(">") + 1);
    if (!isHome(attributes(open).href, pageUrl)) continue;
    if (!/logo/i.test(link) && !/logo[^<>]*>\s*$/i.test(top.slice(Math.max(0, m.index - 300), m.index))) continue;
    for (const part of link.matchAll(/<img\b[^>]*>|<svg\b[\s\S]*?<\/svg>/gi)) {
      if (/^<svg/i.test(part[0])) {
        const drawn = drawing(part[0]);
        if (drawn) out.push(drawn);
        continue;
      }
      const a = attributes(part[0]);
      // A picture loaded late has a stand-in as its src.
      const src = [a["data-src"], a.src, a["data-srcset"]?.split(/[\s,]/)[0], a.srcset?.split(/[\s,]/)[0]].find((s) => s && !s.startsWith("data:"));
      if (src) out.push(src);
    }
  }
  return out;
}

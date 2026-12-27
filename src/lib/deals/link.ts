import { notesToText } from "./feed";
import { amounts } from "./mentions";

// What a deal's own page says about it. Pure.

/**
 *   open    the page is there
 *   gone    there is no such page, or no such site
 *   unread  we were turned away, or it was too slow: that says nothing about the deal
 */
export interface LinkFinding { state: "open" | "gone" | "unread"; http?: number; /** Whether the page shows the deal's amount or code; absent when there is nothing to look for. */ offer?: boolean }

export function readDealPage(status: number, html: string, deal: { code: string | null; benefit: string | null }): LinkFinding {
  if (status === 404 || status === 410) return { state: "gone", http: status };
  if (status < 200 || status >= 300) return { state: "unread", http: status };
  // Some shops say "not found" with a page that claims to be fine.
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  if (/\b404\b|page (?:was )?not found|page (?:doesn|does not|can)[^<]*(?:exist|found)/i.test(title)) return { state: "gone", http: status };
  if (/just a moment|attention required|access denied|are you a robot|captcha/i.test(title)) return { state: "unread", http: status };
  const text = notesToText(html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " "));
  const wanted = amounts(deal.benefit ?? "");
  if (!wanted.length && !deal.code) return { state: "open", http: status };
  const shown = amounts(text);
  const offer = wanted.some((a) => shown.includes(a)) || Boolean(deal.code && text.toLowerCase().includes(deal.code.toLowerCase()));
  return { state: "open", http: status, offer };
}

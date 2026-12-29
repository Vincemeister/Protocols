import { dealOver, spoken, TYPED_IN } from "@/lib/data/deal";
import type { CodeRow } from "@/lib/data/dataset";

// A product's deal as its creator edits it: a code or an address, what it
// gives, and the last day it is valid. Pure, so it can be tested.
//
// The form is saved with every edit of a product, also when only the name
// changed. So the first question is always whether the deal was touched at
// all: a deal we found in the creator's sources (on a page they claimed) keeps
// its last mention, its last day and its weekly check until they change it.

export type StoredDeal = Pick<CodeRow, "code" | "link" | "benefit_text" | "last_seen_at" | "ends_on" | "limited">;
export interface DealFields { code: string; benefit: string; ends: string }
export const MAX_CODE = 200; // an address is longer than a code
export const MAX_BENEFIT = 200;

/** What the form shows for a stored deal. A deal without a code is shown by its address. */
export function dealFields(row: StoredDeal | null | undefined): DealFields {
  return { code: row?.code ?? (row?.link ? spoken(row.link) : undefined) ?? "", benefit: row?.benefit_text ?? "", ends: row?.ends_on ?? "" };
}

/** "eightsleep.com/you" → the address to open; undefined for a code. */
export function typedAddress(value: string): string | undefined {
  if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}([/?#]\S*)?$/i.test(value)) return;
  const href = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return URL.canParse(href) ? href : undefined;
}

/** `keep`: leave the row as it is. `values`: write these. `fields`: what to put right first. */
export type DealChange = { keep: true } | { remove: true } | { fields: { code?: string; ends?: string } } | { values: Record<string, unknown> };

/**
 * @param confirm  the creator pressed Save on the deal itself, not on the product around it. For a deal we
 *                 found, that says "still on", as good as naming it in an episode.
 */
export function dealChange(before: StoredDeal | null, form: DealFields, now: Date, confirm = false): DealChange {
  const shown = dealFields(before);
  const untouched = shown.code === form.code && shown.benefit === form.benefit && shown.ends === form.ends;
  const found = Boolean(before?.last_seen_at);
  if (untouched && !(confirm && found && form.code)) return { keep: true };
  if (!form.code) return before ? { remove: true } : { keep: true };
  if (form.ends && (!/^\d{4}-\d{2}-\d{2}$/.test(form.ends) || Number.isNaN(Date.parse(form.ends)))) return { fields: { ends: "Choose a date, or leave it empty." } };
  if (form.ends && dealOver(form.ends, now)) return { fields: { ends: "That day has passed. Choose a later one, or leave it empty." } };

  const same = form.code === shown.code;
  const address = same ? undefined : typedAddress(form.code);
  // An address without its terms names no deal (dealOf). One that never had any may stay as it is.
  if (!form.benefit && (address || (same && !before?.code && shown.benefit))) return { fields: { code: "Say what the address gives, like 10% off." } };

  const terms = { benefit_text: form.benefit || null, ends_on: form.ends || null, status: "active" };
  // The same code or address with other terms is still the deal we found, and stays in the weekly check.
  if (same && found) {
    return { values: { ...terms, limited: untouched ? Boolean(before?.limited) : false, last_seen_at: now.toISOString(), link_gone_at: null, check_result: null } };
  }
  // Anything else is the creator's own. A code beside a link keeps the link: "Go to product" follows it.
  const what = same ? {} : address ? { code: null, link: address } : { code: form.code };
  return { values: { ...TYPED_IN, ...terms, ...what } };
}

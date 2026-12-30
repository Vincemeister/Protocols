// What someone pressed before they had an account: "follow this creator",
// "save this product". It waits in a cookie while they sign in, and is carried
// out when they are back. Pure.
//
// Only a press on this site writes the cookie (social.ts). It is never read
// from an address, so a crafted link cannot make anybody follow anyone.

export const INTENT_COOKIE = "fv-intent";

export type Intent = { kind: "follow" | "product" | "list"; id: string };
/** What the sign-in page says it is for: /sign-in?why=follow. Only wording, so it may stand in the address. */
export type Why = "follow" | "save";

export const whyOf = (intent: Intent): Why => (intent.kind === "follow" ? "follow" : "save");
export const readWhy = (value: unknown): Why | undefined => (value === "follow" || value === "save" ? value : undefined);

export const writeIntent = ({ kind, id }: Intent) => `${kind}:${id}`;
export function readIntent(value: unknown): Intent | null {
  const found = typeof value === "string" ? /^(follow|product|list):([0-9a-f-]{36})$/i.exec(value) : null;
  return found ? { kind: found[1] as Intent["kind"], id: found[2] } : null;
}

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createPublicClient } from "@/lib/supabase/server";
import { hasSupabase } from "@/lib/supabase/env";
import { shortDate } from "@/lib/format";

// Requests about a curated page (supabase/migrations/20261224200100_page_requests.sql):
// claiming it, or asking for changes. The table is closed to the API; these
// read it through the two functions that answer to the right person.

export type RequestStatus = "open" | "approved" | "done" | "declined" | "closed";

/** One request as its own page shows it, to whoever has its link. */
export interface PageRequest {
  kind: "claim" | "changes"; status: RequestStatus;
  username: string; creator: string; email: string; message?: string; answer?: string;
  /** To be put somewhere only the creator can write, so whoever answers can see it is them. */
  proofCode: string;
  products: string[]; lessText: boolean; takeDown: boolean; date: string;
}
/** The same request as the admin sees it. */
export interface AdminRequest extends PageRequest { id: string; productIds: string[]; links: { kind: string; url: string }[] }

interface Row {
  id?: string; kind: PageRequest["kind"]; status: RequestStatus; username: string; display_name: string; email: string; message: string | null;
  answer: string | null; proof_code: string; products: string[]; product_ids?: string[]; less_text: boolean; take_down: boolean; created_at: string;
  links?: { kind: string; url: string }[] | null;
}
const shape = (r: Row): PageRequest => ({
  kind: r.kind, status: r.status, username: r.username, creator: r.display_name, email: r.email, message: r.message ?? undefined, answer: r.answer ?? undefined,
  proofCode: r.proof_code, products: r.products, lessText: r.less_text, takeDown: r.take_down, date: shortDate(r.created_at),
});

export const isToken = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export async function getRequest(token: string): Promise<PageRequest | null> {
  if (!isToken(token) || !hasSupabase()) return null;
  const { data, error } = await createPublicClient().rpc("page_request", { request_token: token });
  return error || !data ? null : shape(data as Row);
}

/** Every request, the open ones first. Empty for anyone but an admin, and while the database does not have them yet. */
export async function getRequests(db: SupabaseClient): Promise<AdminRequest[]> {
  const { data, error } = await db.rpc("seed_requests");
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({ ...shape(r), id: r.id!, productIds: r.product_ids ?? [], links: r.links ?? [] }));
}

/** What carried-out requests mean for the curation screens: products that are down, and pages (by username) that show short quotes only. */
export function inForce(requests: AdminRequest[]) {
  const done = requests.filter((r) => r.kind === "changes" && r.status === "done");
  return { down: new Set(done.flatMap((r) => r.productIds)), short: new Set(done.filter((r) => r.lessText).map((r) => r.username)) };
}

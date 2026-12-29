import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAll } from "@/lib/data/read-all";
import { sortLinks, type LinkRow, type LinksView } from "./attention";

/** What the link check found, for the Links tab. Undefined while the database has no link check yet; it answers only an admin. */
export async function getLinks(db: SupabaseClient): Promise<LinksView | undefined> {
  const { data, error } = await readAll<LinkRow>((from, to) => db.rpc("seed_links").range(from, to));
  return error ? undefined : sortLinks(data);
}

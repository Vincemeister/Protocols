"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireCreator } from "@/lib/creator/session";
import { inListOrder, type DatedReview } from "@/lib/data/dated";
import { refreshEverything } from "@/lib/data/refresh";
import { CONTACT_EMAIL } from "@/lib/legal";
import { hasSupabase } from "@/lib/supabase/env";
import { createPublicClient, createUserClient } from "@/lib/supabase/server";
import { CLAIM_COOKIE } from "./cookie";
import { isToken } from "./data";

// Asking about a curated page, answering, and taking the page over. The rules
// are the database's; these turn its refusals into sentences.

export interface AskState { error?: string; fields?: { email?: string; what?: string } }

const orWrite = CONTACT_EMAIL ? ` You can also write to ${CONTACT_EMAIL}.` : "";

/** Both forms land here: `kind` is "claim" or "changes". Success leads to the request's own page. */
export async function askAboutPage(_prev: AskState, form: FormData): Promise<AskState> {
  const kind = form.get("kind") === "claim" ? "claim" : "changes";
  const email = String(form.get("email") ?? "").trim();
  const note = String(form.get("message") ?? "").trim().slice(0, 2000);
  const products = form.getAll("product").filter(isToken);
  const shorter = form.get("shorter") === "on", whole = form.get("whole") === "on";
  // A field people never see; only a form-filling robot writes in it.
  if (form.get("website")) return { error: "We couldn't send that. Try again." };

  const fields: AskState["fields"] = {};
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "Enter your email address, like you@example.com.";
  if (kind === "changes" && !products.length && !shorter && !whole && !note) fields.what = "Choose what should change, or write it below.";
  if (Object.keys(fields).length) return { fields };
  if (!hasSupabase()) return { error: "This copy of the site isn't connected to its database, so nothing can be sent." };

  const { data: token, error } = await createPublicClient().rpc("request_page_change", {
    page: String(form.get("page") ?? ""), request_kind: kind, contact: email, note: note || null, products, shorter, whole_page: whole,
  });
  if (error || !isToken(token)) {
    if (/too many requests/.test(error?.message ?? "")) return { error: `Many requests just came in about this page. Try again in an hour.${orWrite}` };
    if (/not a curated page/.test(error?.message ?? "")) return { error: "This page is no longer curated by us, so there is nothing to ask for here." };
    if (/nothing was asked/.test(error?.message ?? "")) return { error: "Those products are already down." };
    return { error: `We couldn't send that. Try again.${orWrite}` };
  }
  redirect(`/requests/${token}`);
}

/** Remembers which claim someone is signing in for, so signing in brings them back to it. */
export async function signInToClaim(token: string): Promise<void> {
  if (isToken(token)) {
    (await cookies()).set(CLAIM_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 });
  }
  redirect("/sign-in");
}

/** Signed in with an address the claim was not approved for: out, and back to signing in for this claim. */
export async function switchAccount(token: string): Promise<void> {
  if (hasSupabase()) await (await createUserClient()).auth.signOut();
  await signInToClaim(token);
}

/**
 * A curated page shows its lists latest first; from the claim on the order is
 * the creator's own, which is the stored one. So the order they saw is written
 * down, or every list would jump. Not worth failing a claim over.
 */
async function keepListOrder(db: Awaited<ReturnType<typeof createUserClient>>) {
  const { data: me } = await db.rpc("my_profile").maybeSingle<{ id: string }>();
  if (!me) return;
  type Row = { id: string; list_id: string; position: number; reviews: DatedReview | DatedReview[] | null };
  const { data } = await db.from("products")
    .select("id, list_id, position, reviews(published_at, updated_at, is_verbatim, source_published_at)").eq("owner_id", me.id);
  const unreviewed: DatedReview = { published_at: null, updated_at: "" };
  await Promise.all([...Map.groupBy((data ?? []) as Row[], (p) => p.list_id)].map(([list, products]) =>
    db.rpc("reorder_products", {
      target_list: list,
      ordered_ids: inListOrder(products, { curation_status: "curated" }, (p) => [p.reviews].flat()[0] ?? unreviewed).map((p) => p.id),
    })));
}

/** The last step of a claim: the page becomes the signed-in person's. */
export async function claimPage(_prev: AskState, form: FormData): Promise<AskState> {
  const token = form.get("token");
  if (!isToken(token) || !hasSupabase()) return { error: "That link isn't complete. Open it again from where you saved it." };
  const db = await createUserClient();
  const { data, error } = await db.rpc("claim_page", { request_token: token });
  if (error) {
    if (/another address/.test(error.message)) return { error: "You're signed in with a different address than the one this claim was approved for." };
    if (/already has a page/.test(error.message)) return { error: "Your account already has a page, and an account holds one page." };
    if (/not signed in|permission denied/.test(error.message)) return { error: "Your sign-in has expired. Reload the page and sign in again." };
    if (/claimed|not an approved/.test(error.message)) return { error: "This claim is no longer open. Reload the page to see where it stands." };
    return { error: `We couldn't hand the page over. Try again.${orWrite}` };
  }
  await keepListOrder(db).catch(() => undefined);
  refreshEverything();
  const page = data as { username: string; is_public: boolean };
  // A page they had asked to have taken down is theirs but still hidden: the switch for that is on the privacy screen.
  redirect(page.is_public ? `/${page.username}` : "/settings/privacy");
}

export type AnswerState = { error?: string; done?: string } | null;

/** The admin's side: do what was asked, decline, or undo an answer. */
export async function answerRequest(_prev: AnswerState, form: FormData): Promise<AnswerState> {
  const me = await requireCreator();
  const request = form.get("request"), decision = String(form.get("decision"));
  if (!isToken(request) || !["accept", "decline", "undo"].includes(decision)) return { error: "That request is no longer there." };
  const { error } = await me.db.rpc("seed_answer_request", { request, decision, reply: String(form.get("reply") ?? "").trim().slice(0, 2000) || null });
  if (error) {
    if (/already answered|nothing to undo/.test(error.message)) return { error: "This request was answered meanwhile. Reload the page." };
    if (/claimed/.test(error.message)) return { error: "Its creator has claimed this page. What's on it is theirs to change." };
    return { error: /not allowed/.test(error.message) ? "Only an admin can answer requests." : "We couldn't save that. Try again." };
  }
  refreshEverything();
  revalidatePath("/admin/curation", "layout");
  return { done: decision === "undo" ? "Undone." : "Answered." };
}

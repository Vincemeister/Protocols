"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { CreatorScreen } from "@/components/creator/CreatorScreen";
import { Alert, Button, Checkbox, SearchField, TextArea, TextField } from "@/components/ui";
import { askAboutPage, type AskState } from "@/lib/requests/actions";
import "./requests.css";

interface Page { username: string; name: string }

/** What both forms share: who the page belongs to, the hidden parts, the address, and the way to write instead. */
function Ask({ page, kind, title, heading, intro, emailHelp, messageLabel, placeholder, submit, contact, other, children }: {
  page: Page; kind: "claim" | "changes"; title: string; heading: string; intro: string; emailHelp: string; messageLabel: string; placeholder: string; submit: string;
  contact?: string; other: { href: string; label: string }; children?: (state: AskState) => ReactNode;
}) {
  const [state, action, pending] = useActionState<AskState, FormData>(askAboutPage, {});
  return (
    <CreatorScreen title={title} backHref={`/${page.username}`} close>
      <form action={action}>
        <div className="creator-intro">
          <h2 className="heading-4">{heading}</h2>
          <p className="body-sm creator-muted">{intro}</p>
        </div>
        <input type="hidden" name="page" value={page.username} />
        <input type="hidden" name="kind" value={kind} />
        <div className="request-trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        {children?.(state)}
        <TextField
          id="email" name="email" type="email" inputMode="email" label="Your email" placeholder="you@example.com" autocomplete="email" autoCapitalize="none"
          required error={state.fields?.email} help={emailHelp}
        />
        <TextArea id="message" name="message" label={messageLabel} optional rows={4} maxLength={2000} placeholder={placeholder} />
        {state.error ? <Alert tone="danger" message={state.error} /> : null}
        <div className="creator-foot">
          <Button type="submit" variant="primary" size="lg" block disabled={pending} label={pending ? "Sending…" : submit} />
          <p className="caption request-foot-links">
            <Link href={other.href}>{other.label}</Link>
            {contact ? <span>Or write to <a href={`mailto:${contact}?subject=${encodeURIComponent(`About the page @${page.username}`)}`}>{contact}</a></span> : null}
          </p>
        </div>
      </form>
    </CreatorScreen>
  );
}

/** Claim a curated page: an address to sign in with, and anything worth saying. The rest happens on the request's own page. */
export function ClaimForm({ page, contact }: { page: Page; contact?: string }) {
  return (
    <Ask
      page={page} kind="claim" title="Claim this page" heading={`Are you ${page.name}?`}
      intro="We put this page together from what you've said in public. Claim it and it's yours: every list, product and review, to change, add to or delete."
      emailHelp="You'll sign in with this address once we've checked it's you. A Google account works best."
      messageLabel="Anything we should know?" placeholder="For example, that you work with them, and how we can check." submit="Claim this page" contact={contact}
      other={{ href: `/claim/${encodeURIComponent(page.username)}/changes`, label: "Ask for changes instead" }}
    />
  );
}

/** Ask for changes to a curated page: products to take down, shorter quotes, the whole page down, or in words. */
export function ChangesForm({ page, products, chosen, contact }: {
  page: Page; products: { id: string; name: string; list: string }[]; chosen?: string; contact?: string;
}) {
  const [picking, setPicking] = useState(Boolean(chosen));
  const [picked, setPicked] = useState<string[]>(chosen ? [chosen] : []);
  const [whole, setWhole] = useState(false);
  const [filter, setFilter] = useState("");
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  // A product they came from is first in the list; the others keep the page's order.
  const shown = products
    .filter((p) => words.every((w) => `${p.name} ${p.list}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));

  return (
    <Ask
      page={page} kind="changes" title="Ask for changes" heading="What should change?"
      intro={`This page quotes what ${page.name} has said in public. If you're ${page.name}, or work with them, tell us what to take down.`}
      emailHelp="Only to reach you about this. It's never shown." messageLabel="Anything else" placeholder="Something that isn't right, or how we can check it's you."
      submit="Send request" contact={contact} other={{ href: `/claim/${encodeURIComponent(page.username)}`, label: "Claim this page instead" }}
    >
      {(state) => (
        <fieldset className="request-options">
          <legend className="fv-label">Choose one or more</legend>
          <Checkbox label="Take some products down" checked={picking} disabled={whole} onChange={setPicking} help={picking && picked.length ? `${picked.length} chosen` : "You choose which"} />
          {picking && !whole ? (
            <div className="request-products">
              {picked.map((id) => <input key={id} type="hidden" name="product" value={id} />)}
              {products.length > 8 ? (
                // Enter in the search field should filter, not send the form around it.
                <div onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}>
                  <SearchField placeholder="Find a product" onChange={setFilter} />
                </div>
              ) : null}
              <div className="request-products-list" role="group" aria-label="Products">
                {shown.map((p) => (
                  <Checkbox key={p.id} label={p.name} help={p.list} checked={picked.includes(p.id)} onChange={(on) => setPicked((was) => (on ? [...was, p.id] : was.filter((id) => id !== p.id)))} />
                ))}
                {shown.length ? null : <p className="body-sm creator-muted">No product by that name on this page.</p>}
              </div>
            </div>
          ) : null}
          <Checkbox name="shorter" label="Quote less of the writing" help="Each review becomes one to three sentences, with its source" disabled={whole} />
          <Checkbox name="whole" label="Take the whole page down" help="Every list and product on it" onChange={setWhole} />
          {state.fields?.what ? <Alert tone="danger" message={state.fields.what} /> : null}
        </fieldset>
      )}
    </Ask>
  );
}

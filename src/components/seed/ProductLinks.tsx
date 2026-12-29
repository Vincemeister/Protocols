"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Badge, EmptyState, TextField } from "@/components/ui";
import type { LinkReply } from "@/lib/links/actions";
import type { CheckedLink, LinksView } from "@/lib/links/attention";
import "./curation.css";

type Act = (state: LinkReply, form: FormData) => Promise<LinkReply>;

const PROBLEM = {
  gone: { label: "Page gone", says: "Two visits in a row found no page at this address." },
  home: { label: "Leads to the front page", says: "The shop now sends visitors to its front page, which often means it stopped selling this." },
};

/** C18, Links: products whose link needs another address. */
export function ProductLinks({ links, answer }: { links: LinksView; answer: Act }) {
  const { attention, unsure, unread, fine, lastRun } = links;
  const counts = [fine ? `${fine} fine` : "", unsure ? `${unsure} to look at again next week` : "", unread ? `${unread} couldn't be opened` : ""].filter(Boolean).join(" · ");
  return (
    <div className="curation">
      <div className="curation-bar">
        <p className="body-sm curation-hint">
          {lastRun ? `Every link is opened once a month, last on ${lastRun}.` : "Every link is opened once a month. The first check hasn't run yet."}{counts ? ` ${counts}.` : ""} Amazon turns automatic visits away, so its links aren&apos;t checked.
        </p>
      </div>
      {attention.length ? attention.map((l) => <Broken key={l.id} link={l} answer={answer} />)
        : lastRun ? <EmptyState icon="check" title="Every link leads somewhere" message="Links that stop working appear here." /> : null}
    </div>
  );
}

function Broken({ link: l, answer }: { link: CheckedLink; answer: Act }) {
  const [state, action, pending] = useActionState(answer, null);
  const problem = PROBLEM[l.problem];
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline">{l.creator}</div>
          <h2 className="heading-6"><Link className="quiet-link" href={l.href}>{l.product}</Link></h2>
        </div>
        <Badge label={problem.label} tone="warning" />
      </div>
      <p className="body-sm">{problem.says}</p>
      <div className="curation-facts caption">
        <span>Since {l.since}</span>
        <a href={l.link} target="_blank" rel="noopener">Open {l.site}</a>
      </div>
      <form className="curation-form" action={action}>
        <input type="hidden" name="product" value={l.id} />
        <TextField id={`link-${l.id}`} name="link" label="New link" placeholder="shop.com/product" inputMode="url" autoCapitalize="none" spellCheck={false} />
        {state?.error ? <Alert tone="danger" message={state.error} /> : null}
        <div className="curation-actions">
          <button className="fv-btn fv-btn-tertiary" type="submit" name="decision" value="save" disabled={pending}>{pending ? "Saving" : "Save link"}</button>
          <button className="fv-btn fv-btn-link" type="submit" name="decision" value="works" disabled={pending}>The link works</button>
        </div>
      </form>
    </article>
  );
}

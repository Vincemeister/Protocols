"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Modal } from "@/components/me/Modal";
import { Alert, Avatar, Badge, Button, EmptyState, Icon, Tabs } from "@/components/ui";
import type { CurationState } from "@/lib/seed/actions";
import type { CreatorSummary } from "@/lib/seed/data";
import "@/components/me/me.css";
import "./curation.css";

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/**
 * The parts of the curation screen: what is waiting, what is already on a
 * profile, the brands' logos, what has been read, and what creators ask for.
 * On one creator's screen the first two stay with that creator.
 */
export function CurationTabs({ selected, creators, creator, requests }: { selected: "waiting" | "published" | "brands" | "deals" | "links" | "sources" | "requests"; creators: CreatorSummary[]; creator?: CreatorSummary; requests?: number }) {
  const of = creator ? [creator] : creators;
  const at = creator ? `/${creator.username}` : "";
  return (
    <div className="curation-tabs">
      <Tabs
        selected={selected}
        items={[
          { id: "waiting", label: "Waiting", count: of.reduce((n, c) => n + c.waiting, 0), href: `/admin/curation${at}` },
          { id: "published", label: "Published", count: of.reduce((n, c) => n + c.published, 0), href: `/admin/curation/published${at}` },
          { id: "brands", label: "Brands", href: "/admin/curation/brands" },
          { id: "deals", label: "Deals", href: "/admin/curation/deals" },
          { id: "links", label: "Links", href: "/admin/curation/links" },
          { id: "sources", label: "Sources", href: "/admin/curation/sources" },
          { id: "requests", label: "Requests", count: requests || undefined, href: "/admin/curation/requests" },
        ]}
      />
    </div>
  );
}

/** The first screen of Waiting and of Published: one row per creator, leading to theirs. */
export function CreatorRows({ creators, show }: { creators: CreatorSummary[]; show: "waiting" | "published" }) {
  const rows = creators.filter((c) => c[show] > 0);
  if (!rows.length) {
    return show === "waiting"
      ? <EmptyState icon="check" title="Nothing waiting" message="New candidates appear here after the next newsletter or episode is read." />
      : <EmptyState icon="check" title="Nothing published yet" message="Approved candidates appear here, where they can still be changed." />;
  }
  return (
    <nav className="me-menu" aria-label={show === "waiting" ? "Creators with products waiting" : "Creators with published products"}>
      {rows.map((c) => (
        <Link key={c.id} href={show === "waiting" ? `/admin/curation/${c.username}` : `/admin/curation/published/${c.username}`}>
          <Avatar name={c.name} src={c.avatar} size={40} />
          <span className="me-menu-text body">
            {c.name}
            <small className="caption">
              {(show === "waiting"
                ? [many(c.products, "product"), c.sponsors ? many(c.sponsors, "sponsor") : "", c.toCheck ? `${c.toCheck} to check` : ""]
                : [many(c.published, "product"), c.withoutPictures ? `${c.withoutPictures} without a picture` : ""]
              ).filter(Boolean).join(" · ")}
            </small>
          </span>
          {c.isPublic ? null : <Badge label="Hidden" />}
          <Icon name="chevron-right" />
        </Link>
      ))}
    </nav>
  );
}

/** Whose products these are, and whether their page can be seen: once something is on it, it can be shown or hidden here. */
export function CreatorHead({ creator: c, setPublic }: { creator: CreatorSummary; setPublic: (username: string, shown: boolean) => Promise<CurationState> }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const next = !c.isPublic;
  return (
    <div className="curation-creator">
      <Avatar name={c.name} src={c.avatar} size={48} />
      <div className="curation-creator-text">
        <h2 className="heading-6">{c.name}</h2>
        <div className="caption curation-note">{c.isPublic ? <Link href={`/${c.username}`}>@{c.username}</Link> : `@${c.username} · hidden from everyone`}</div>
      </div>
      {c.published ? <Button size="sm" label={next ? "Show page" : "Hide page"} onClick={() => { setError(undefined); setAsking(true); }} /> : null}
      {asking ? (
        <Modal
          title={next ? `Show ${c.name}'s page to everyone?` : `Hide ${c.name}'s page?`}
          onClose={() => { if (!pending) setAsking(false); }}
          body={
            <>
              <p>
                {next
                  ? `Anyone can then open it, with its ${many(c.published, "product")}.${c.withoutPictures ? ` ${c.withoutPictures} ${c.withoutPictures === 1 ? "has" : "have"} no picture yet.` : ""}${c.waiting ? " What is still waiting stays unseen." : ""}`
                  : "Nobody can open it until you show it again. Nothing is deleted."}
              </p>
              {error ? <Alert tone="danger" message={error} /> : null}
            </>
          }
          actions={[
            { label: "Cancel", variant: "tertiary", onClick: () => setAsking(false), disabled: pending },
            {
              label: pending ? (next ? "Showing" : "Hiding") : next ? "Show page" : "Hide page", variant: "primary", disabled: pending,
              onClick: () => start(async () => {
                const answer = await setPublic(c.username, next);
                if (answer?.error) setError(answer.error); else setAsking(false);
              }),
            },
          ]}
        />
      ) : null}
    </div>
  );
}

"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Alert, BrandChip, Button, EmptyState, Select, TextField, type BrandBadge } from "@/components/ui";
import type { BrandAnswer } from "@/lib/brands/actions";
import type { Brand } from "@/lib/brands/data";
import { brandPage } from "@/lib/brands/site";
import "./curation.css";

type FetchLogo = (brand: string, url: string) => Promise<BrandAnswer>;
type SetBadge = (brand: string, badge: BrandBadge) => Promise<BrandAnswer>;
type RemoveLogo = (brand: string) => Promise<BrandAnswer>;

const BADGES: { value: BrandBadge; label: string }[] = [
  { value: "auto", label: "Decide by its shape" },
  { value: "logo", label: "Logo only" },
  { value: "logo_name", label: "Logo and name" },
];
/** Rows shown at a time; a few hundred brands at once would make a phone stutter. */
const STEP = 40;

/**
 * C18, third tab: every brand once, with the one logo its products share and
 * how the badge looks. A change here shows on every product of the brand, on
 * every creator's page. Those without a logo come first.
 */
export function Brands({ brands, fetchLogo, setBadge, removeLogo }: { brands: Brand[]; fetchLogo: FetchLogo; setBadge: SetBadge; removeLogo: RemoveLogo }) {
  const [logos, setLogos] = useState<Record<string, string | undefined>>(() => Object.fromEntries(brands.map((b) => [b.id, b.logo])));
  const [words, setWords] = useState("");
  const [shown, setShown] = useState(STEP);
  const [run, setRun] = useState<{ done: number; total: number; found: number; over?: boolean } | null>(null);
  const stop = useRef(false);

  // The order is the one the screen opened with, so a row does not jump away as its logo arrives.
  const sorted = useMemo(() => [...brands].sort((a, b) => Number(!!a.logo) - Number(!!b.logo) || b.products - a.products || a.name.localeCompare(b.name)), [brands]);
  const matching = sorted.filter((b) => b.name.toLowerCase().includes(words.trim().toLowerCase()));
  const missing = brands.filter((b) => !logos[b.id]);
  // Only from a brand's own site by itself: a retailer's page would give the retailer's logo.
  const fillable = missing.flatMap((b) => {
    const page = brandPage(b.name, b.pages);
    return page?.own ? [{ id: b.id, url: page.url }] : [];
  });
  const running = run !== null && !run.over;

  const gotLogo = (id: string, logo: string | undefined) => setLogos((now) => ({ ...now, [id]: logo }));

  // One brand per request, two at a time, so nothing runs into the server's time limit and the count is true.
  async function fill() {
    const todo = [...fillable];
    let done = 0, found = 0;
    stop.current = false;
    setRun({ done, total: todo.length, found });
    const work = async () => {
      for (let next = todo.shift(); next && !stop.current; next = todo.shift()) {
        const { id, url } = next;
        const answer = await fetchLogo(id, url).catch(() => ({}) as BrandAnswer);
        if (answer.logo) { found += 1; gotLogo(id, answer.logo); }
        done += 1;
        setRun({ done, total: fillable.length, found });
      }
    };
    await Promise.all([work(), work()]);
    setRun({ done, total: fillable.length, found, over: true });
  }

  if (!brands.length) return <EmptyState icon="check" title="No brands yet" message="A brand appears here with its first product." />;
  return (
    <div className="curation">
      <div className="curation-bar">
        <p className="body-sm curation-note" style={{ margin: 0 }}>
          {`${count(brands.length, "brand")}, ${missing.length ? `${missing.length} without a logo` : "all with a logo"}. A logo set here shows on every product of the brand.`}
        </p>
        {fillable.length || run ? (
          <div className="curation-actions">
            {running
              ? <Button variant="tertiary" label={`Looking: ${run.done} of ${run.total}. Stop`} onClick={() => { stop.current = true; }} />
              : fillable.length ? <Button variant="tertiary" label={`Look for ${count(fillable.length, "logo")}`} onClick={fill} /> : null}
          </div>
        ) : null}
        {run?.over ? <Alert tone={run.found ? "success" : "warning"} message={`Found ${count(run.found, "logo")} on ${count(run.done, "brand's site", "brands' sites")}.`} /> : null}
        <TextField id="brand-search" label="Find a brand" value={words} onChange={(text) => { setWords(text); setShown(STEP); }} autoCapitalize="none" spellCheck={false} />
      </div>
      {matching.slice(0, shown).map((b) => (
        <Row key={b.id} brand={b} logo={logos[b.id]} gotLogo={(logo) => gotLogo(b.id, logo)} fetchLogo={fetchLogo} setBadge={setBadge} removeLogo={removeLogo} />
      ))}
      {matching.length > shown ? (
        <div className="curation-more"><Button variant="tertiary" label={`Show ${Math.min(STEP, matching.length - shown)} more`} onClick={() => setShown(shown + STEP)} /></div>
      ) : null}
      {matching.length ? null : <EmptyState icon="search" title="No brand by that name" message="Try fewer letters." />}
    </div>
  );
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Row({ brand: b, logo, gotLogo, fetchLogo, setBadge, removeLogo }: {
  brand: Brand; logo?: string; gotLogo: (logo: string | undefined) => void; fetchLogo: FetchLogo; setBadge: SetBadge; removeLogo: RemoveLogo;
}) {
  const [badge, show] = useState<BrandBadge>(b.badge);
  const [url, setUrl] = useState(() => brandPage(b.name, b.pages)?.url ?? "");
  const [answer, setAnswer] = useState<BrandAnswer | null>(null);
  const [busy, start] = useTransition();
  const ask = (work: () => Promise<BrandAnswer>, then: (a: BrandAnswer) => void) => start(async () => {
    const got = await work().catch(() => ({ error: "We couldn't save that. Try again." }) as BrandAnswer);
    setAnswer(got);
    then(got);
  });

  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <h2 className="heading-6">{b.name}</h2>
          <p className="caption curation-note">{count(b.products, "product")}</p>
        </div>
        <BrandChip name={b.name} logo={logo} badge={badge} />
      </div>
      {logo ? (
        <Select
          id={`badge-${b.id}`} label="Badge" value={badge} options={BADGES}
          onChange={(value) => {
            const before = badge;
            show(value as BrandBadge); // at once on the chip above, put back if it cannot be saved
            ask(() => setBadge(b.id, value as BrandBadge), (a) => { if (a.error) show(before); });
          }}
        />
      ) : null}
      {answer?.error ? <Alert tone="danger" message={answer.error} /> : null}
      <details className="curation-pictures">
        <summary className="caption">{logo ? "Replace or remove the logo" : "No logo · add one"}</summary>
        <form
          className="curation-form"
          onSubmit={(e) => { e.preventDefault(); ask(() => fetchLogo(b.id, url.trim()), (a) => { if (a.logo) gotLogo(a.logo); }); }}
        >
          <TextField
            id={`site-${b.id}`} type="url" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://"
            label={`${b.name}'s own site`} value={url} onChange={setUrl}
            help="The logo is read from this page. A shop that sells many brands shows its own logo."
          />
          <div className="curation-actions">
            <Button type="submit" variant="tertiary" label={busy ? "Working" : "Fetch logo"} disabled={busy} />
            {logo ? <Button variant="link" label="Remove logo" disabled={busy} onClick={() => ask(() => removeLogo(b.id), (a) => { if (!a.error) gotLogo(undefined); })} /> : null}
          </div>
        </form>
      </details>
    </article>
  );
}

import { Badge } from "@/components/ui";
import type { ReviewSource } from "@/lib/data/public";

/**
 * Where a quoted review comes from, under the review: "From 5-Bullet Friday,
 * 17 Oct 2026 · bullet 3". On a curated profile the review is the creator's
 * own words from their newsletter or podcast; this line is the attribution,
 * so the review itself carries no quotation marks (seed pipeline, section 7).
 * The title links to the source when it has a public address. A product the
 * creator recommended more than once names the other times after it:
 * "From 5-Bullet Friday, 16 Aug 2024 · also 18 Sep 2020".
 *
 * A product the creator was paid to recommend opens the line with a
 * "Sponsored" badge, also when its deal is long over.
 *
 * Not in the design system yet: caption type on ink-muted, nothing new.
 * Give it a README at the system's next re-export.
 */
/** A date never breaks across two lines ("18" / "Sep 2020"). */
const nowrap = (date: string) => date.replace(/ /g, "\u00a0");

export function SourceLine({ source, sponsored }: { source?: ReviewSource; sponsored?: boolean }) {
  if (!source) return sponsored ? <p className="caption source-line"><Badge label="Sponsored" /></p> : null;
  return (
    <p className="caption app-muted source-line">
      {sponsored ? <><Badge label="Sponsored" />{" "}</> : null}
      From{" "}
      {source.url ? <a href={source.url} target="_blank" rel="noopener">{source.title}</a> : source.title}
      {source.date ? `, ${source.date}` : ""}
      {source.hint ? ` · ${source.hint}` : ""}
      {/* The same product recommended elsewhere too: one product, every source cited. */}
      {source.also?.length ? (
        <>
          {" · also "}
          {source.also.map((m, i) => (
            <span key={`${m.date}-${i}`}>
              {i ? ", " : ""}
              {m.title && m.title !== source.title ? `${m.title}, ` : ""}
              {m.url ? <a href={m.url} target="_blank" rel="noopener">{nowrap(m.date)}</a> : nowrap(m.date)}
            </span>
          ))}
        </>
      ) : null}
    </p>
  );
}

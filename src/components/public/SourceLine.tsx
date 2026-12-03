import type { ReviewSource } from "@/lib/data/public";

/**
 * Where a quoted review comes from, under the review: "From 5-Bullet Friday,
 * 17 Oct 2026 · bullet 3". On a curated profile the review is the creator's
 * own words from their newsletter or podcast; this line is the attribution,
 * so the review itself carries no quotation marks (seed pipeline, section 7).
 * The title links to the source when it has a public address.
 *
 * Not in the design system yet: caption type on ink-muted, nothing new.
 * Give it a README at the system's next re-export.
 */
export function SourceLine({ source }: { source: ReviewSource }) {
  return (
    <p className="caption app-muted source-line">
      From{" "}
      {source.url ? <a href={source.url} target="_blank" rel="noopener">{source.title}</a> : source.title}
      {source.date ? `, ${source.date}` : ""}
      {source.hint ? ` · ${source.hint}` : ""}
    </p>
  );
}

import { reviewParts } from "@/lib/review-text";

/**
 * The full review on the product page. A blank line starts a new paragraph,
 * and a web address in the text is a link, shown by its site's name and
 * leading to the address exactly as written (see src/lib/review-text.ts).
 * Words the creator set in bold or italics are shown so.
 *
 * Not in the design system yet: body-lg type and the `link` token ("Inline
 * links… Underline on hover only"), nothing new. Give it a README at the
 * system's next re-export.
 */
export function ReviewText({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\s*\n/).filter(Boolean).map((paragraph, i) => (
        <p key={i} className="body-lg review-text">
          <ReviewWords text={paragraph} />
        </p>
      ))}
    </>
  );
}

/** One stretch of a creator's words: links and emphasis as written. */
export function ReviewWords({ text }: { text: string }) {
  return (
    <>
      {reviewParts(text).map((part, j) =>
        "text" in part ? (
          // The creator's own bold and italics, where the source has them.
          part.bold || part.italic ? (
            part.bold
              ? <strong key={j}>{part.italic ? <em>{part.text}</em> : part.text}</strong>
              : <em key={j}>{part.text}</em>
          ) : part.text
        ) : (
          <span key={j}>
            {part.bracketed ? " (" : ""}
            {/* nofollow: the link is the creator's, not our recommendation to a search engine. The address is never changed. */}
            <a href={part.url} target="_blank" rel="noopener nofollow" title={part.url}>{part.label}</a>
            {part.bracketed ? ")" : ""}
          </span>
        ),
      )}
    </>
  );
}

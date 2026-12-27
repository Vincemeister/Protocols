import { Badge, CodeFrame, Icon } from "@/components/ui";
import type { PublicCode } from "@/lib/data/public";

/**
 * A code with what we know about it. A creator's own code is just the code
 * frame. A code found in a creator's sources (seed pipeline) also says when
 * it was last seen there, because we never claim it still works; a sponsor's
 * code is badged as one; and a code not seen for half a year is muted and says
 * "Not seen since 12 Sep". An offer whose source names its last day says
 * "Ends 30 Nov" instead. (Deals that are over never reach this component.)
 *
 * Many sponsors give an address instead of a code ("eightsleep.com/huberman").
 * That address stands where the code would, in the same frame, and opens the
 * shop. Not in the design system yet: a CodeFrame without a code is ruled out
 * there, so give the deal link a README at the next re-export.
 */
export function SeenCode({ code }: { code: PublicCode }) {
  const frame = code.code ? (
    <CodeFrame label={code.label} code={code.code} />
  ) : code.link ? (
    <a className="fv-code-frame deal-link" href={code.link.href} target="_blank" rel="noopener">
      <span className="deal-link-text">
        <span className="fv-code-label">{code.label}</span> <code>{code.link.address}</code>
      </span>
      <Icon name="external-link" size="sm" />
    </a>
  ) : null;
  if (!code.sponsor && !code.seen) return frame;
  return (
    <div className={code.stale ? "seen-code is-stale" : "seen-code"}>
      {frame}
      <p className="caption app-muted seen-code-note">
        {code.sponsor ? <Badge label="Sponsor" /> : null}
        {code.seen}
      </p>
    </div>
  );
}

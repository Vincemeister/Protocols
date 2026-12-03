import { Badge, CodeFrame } from "@/components/ui";
import type { PublicCode } from "@/lib/data/public";

/**
 * A code with what we know about it. A creator's own code is just the code
 * frame. A code found in a creator's sources (seed pipeline) also says when
 * it was last seen there, because we never claim it still works; a sponsor's
 * code is badged as one; and a code not seen for six weeks is muted and says
 * "Not seen since 12 Sep". (Expired codes never reach this component.)
 */
export function SeenCode({ code }: { code: PublicCode }) {
  const frame = <CodeFrame label={code.label} code={code.code} />;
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

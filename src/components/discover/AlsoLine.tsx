import Link from "next/link";
import { Badge } from "@/components/ui";
import { joinerOf, namedOf } from "@/lib/data/shared";
import { Faces } from "./Faces";
import "./discover.css";

export type Face = { username: string; name: string; avatar?: string; /** Paid to mention it. */ sponsored?: boolean };

/**
 * On a card, under the review: "Also recommended by Rich Roll and Kevin Rose".
 * Whoever was paid to mention it carries a "Sponsored" tag, and comes last.
 */
export function AlsoLine({ href, others }: { href: string; others: Face[] }) {
  const named = others.slice(0, namedOf(others.length));
  const rest = others.slice(named.length);
  const paid = rest.filter((o) => o.sponsored).length;
  return (
    <Link className="also-line caption" href={`${href}#also`}>
      <Faces people={others} max={3} />
      <span>
        Also recommended by{" "}
        {named.map((o, i) => (
          <span key={o.username}>
            {joinerOf(i, named.length, others.length)}{o.name}
            {o.sponsored ? <>{" "}<Badge label="Sponsored" /></> : null}
          </span>
        ))}
        {/* Nobody paid may hide behind a number. */}
        {rest.length ? ` and ${rest.length} others${paid ? ` (${paid} sponsored)` : ""}` : null}
      </span>
    </Link>
  );
}

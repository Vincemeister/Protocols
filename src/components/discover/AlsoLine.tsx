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
  return (
    <Link className="also-line caption" href={`${href}#also`}>
      <Faces people={others} max={3} />
      <span>Also recommended by <Names people={others} /></span>
    </Link>
  );
}

/** "Rich Roll, Kevin Rose [Sponsored] and 3 others (2 sponsored)": nobody paid may hide behind a number. `counted`: the line above already says how many are sponsored. */
export function Names({ people, counted }: { people: Face[]; counted?: boolean }) {
  const named = people.slice(0, namedOf(people.length));
  const rest = people.slice(named.length);
  const paid = rest.filter((o) => o.sponsored).length;
  return (
    <>
      {named.map((o, i) => (
        <span key={o.username}>
          {joinerOf(i, named.length, people.length)}{o.name}
          {o.sponsored ? <>{" "}<Badge label="Sponsored" /></> : null}
        </span>
      ))}
      {rest.length ? ` and ${rest.length} others${paid && !counted ? ` (${paid} sponsored)` : ""}` : null}
    </>
  );
}

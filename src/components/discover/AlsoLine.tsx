import Link from "next/link";
import { namesOf } from "@/lib/data/shared";
import { Faces } from "./Faces";
import "./discover.css";

export type Face = { username: string; name: string; avatar?: string };

/** On a card, under the review: "Also recommended by Rich Roll and Kevin Rose". */
export function AlsoLine({ href, others }: { href: string; others: Face[] }) {
  return (
    <Link className="also-line caption" href={`${href}#also`}>
      <Faces people={others} max={3} />
      <span>Also recommended by {namesOf(others.map((o) => o.name))}</span>
    </Link>
  );
}

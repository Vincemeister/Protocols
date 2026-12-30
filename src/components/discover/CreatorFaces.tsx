import Link from "next/link";
import { Avatar } from "@/components/ui";
import { plural } from "@/lib/format";
import { SectionHead } from "./MostRecommended";
import "@/components/me/me.css";
import "./discover.css";

export interface CreatorFace { username: string; name: string; avatar?: string; products: number }

/** One creator as a face, a name and how much is on their page; the whole of it leads there. */
export function CreatorTile({ creator }: { creator: CreatorFace }) {
  return (
    <Link className="face-tile" href={`/${creator.username}`}>
      <Avatar name={creator.name} src={creator.avatar} size={72} />
      <span className="face-name body-sm app-strong">{creator.name}</span>
      <span className="caption app-muted">{plural(creator.products, "product")}</span>
    </Link>
  );
}

/** At the end of a creator's page: the next creators, as a row that swipes. */
export function MoreCreators({ creators }: { creators: CreatorFace[] }) {
  if (!creators.length) return null;
  return (
    <section className="more">
      <SectionHead title="More creators" href="/creators" all="See all creators" />
      <ul className="strip is-faces">{creators.map((c) => <li key={c.username}><CreatorTile creator={c} /></li>)}</ul>
    </section>
  );
}

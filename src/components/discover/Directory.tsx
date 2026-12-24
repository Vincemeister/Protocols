/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ForViewer } from "@/components/frame/ForViewer";
import { FollowSmall } from "@/components/social/controls";
import { Avatar } from "@/components/ui";
import type { DirectoryEntry } from "@/lib/data/discover";
import { plural } from "@/lib/format";
import "./discover.css";

/** The creators directory: who they are, how much is on their page, and a look at it. */
export function Directory({ entries }: { entries: DirectoryEntry[] }) {
  return (
    <ul className="directory">
      {entries.map(({ profile, products, lists, latest }) => (
        <li key={profile.id} className="directory-card">
          <div className="app-row">
            <Link href={`/${profile.username}`} tabIndex={-1} aria-hidden="true"><Avatar name={profile.name} src={profile.avatar} size={56} /></Link>
            <div className="app-row-text">
              <Link className="directory-name heading-5" href={`/${profile.username}`}>{profile.name}</Link>
              <div className="caption app-muted">
                {plural(products, "product")} · {plural(lists, "list")}
                {profile.followers ? ` · ${plural(profile.followers, "follower")}` : ""}
              </div>
            </div>
            <ForViewer>
              {(viewer) => (viewer?.profile?.id === profile.id ? null : <FollowSmall profileId={profile.id} following={!!viewer?.following.has(profile.id)} />)}
            </ForViewer>
          </div>
          {profile.bio ? <p className="directory-bio body-sm">{profile.bio}</p> : null}
          {/* Four pictures or none: a half-empty row reads as something missing. */}
          {latest.length === 4 ? (
            <div className="directory-latest">
              {latest.map((p) => (
                <Link key={p.id} className="fv-product-image" href={p.href} aria-label={p.name} title={p.name}><img src={p.image} alt="" loading="lazy" /></Link>
              ))}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

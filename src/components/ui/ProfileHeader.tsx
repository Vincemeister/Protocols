import Link from "next/link";
import type { MouseEventHandler } from "react";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { cx } from "./cx";
import { FollowButton } from "./FollowButton";
import { Icon, type IconName } from "./Icon";

export interface ProfileLink { href: string; label?: string; icon?: IconName }

export interface ProfileHeaderProps {
  name: string;
  handle?: string;
  avatar?: string;
  bio?: string;
  /** Up to four, in the creator's order; icon is a Lucide name (youtube, instagram, globe, link). */
  links?: ProfileLink[];
  /** One link; kept for compatibility. */
  link?: ProfileLink;
  counts?: { value: string; label: string; /** Beyond index.d.ts: where the count leads. */ href?: string }[];
  /** 144px avatar and display type (desktop). */
  large?: boolean;
  /** Your own profile: Edit instead of Follow. */
  own?: boolean;
  following?: boolean;
  onFollow?: (following: boolean) => void;
  onEdit?: MouseEventHandler<HTMLElement>;
  onShare?: MouseEventHandler<HTMLElement>;
  // --- Beyond index.d.ts (seed pipeline) ---
  /**
   * A profile built from the creator's public output and not yet theirs: the
   * sentence that says so, shown under the bio, with a way to claim the page
   * and a way for the creator to ask for changes to it.
   */
  curated?: { note: string; claimHref?: string; changesHref?: string };
  /** A photo used under an open licence: who took it and which licence, as the licence asks. */
  photoCredit?: { author: string; source: string; licence: string; licenceUrl: string };
}

export function ProfileHeader({
  name, handle, avatar, bio, links, link, counts, large, own, following, onFollow, onEdit, onShare, curated, photoCredit,
}: ProfileHeaderProps) {
  const allLinks = links || (link ? [link] : []);
  return (
    <header className={cx("fv-profile", large && "fv-profile-lg")}>
      <div className="fv-profile-top">
        <Avatar name={name} src={avatar} size={large ? 144 : 72} bordered={!!avatar} />
        <div className="fv-profile-actions">
          {own ? (
            <Button variant="tertiary" label="Edit profile" icon="pencil" onClick={onEdit} />
          ) : (
            <FollowButton following={!!following} onToggle={onFollow} />
          )}
          <Button variant="tertiary" icon="share" ariaLabel="Share profile" onClick={onShare} />
        </div>
      </div>
      <div>
        <h1 className="fv-profile-name">{name}</h1>
        {handle ? <p className="fv-profile-handle">{handle}</p> : null}
      </div>
      {bio ? <p className="fv-profile-bio">{bio}</p> : null}
      {curated ? (
        <p className="caption profile-curated">
          {curated.note}
          {curated.claimHref ? <> · <Link href={curated.claimHref}>Claim this page</Link></> : null}
          {curated.changesHref ? <> · <Link href={curated.changesHref}>Ask for changes</Link></> : null}
        </p>
      ) : null}
      {photoCredit ? (
        <p className="caption profile-curated">
          Photo: <a href={photoCredit.source} target="_blank" rel="noopener">{photoCredit.author}</a>,{" "}
          <a href={photoCredit.licenceUrl} target="_blank" rel="noopener license">{photoCredit.licence}</a>, cropped
        </p>
      ) : null}
      {allLinks.length ? (
        <div className="fv-profile-links">
          {allLinks.slice(0, 4).map((l) => (
            <a key={l.href} className="fv-profile-link" href={l.href} target="_blank" rel="noopener">
              <Icon name={l.icon || "link"} size="sm" />
              {l.label || l.href}
            </a>
          ))}
        </div>
      ) : null}
      {counts ? (
        <ul className="fv-profile-counts">
          {counts.map((c) => (
            <li key={c.label}>{c.href ? <Link href={c.href} scroll={false}><b>{c.value}</b>{c.label}</Link> : <><b>{c.value}</b>{c.label}</>}</li>
          ))}
        </ul>
      ) : null}
    </header>
  );
}

/* eslint-disable @next/next/no-img-element */
import { Fragment } from "react";
import Link from "next/link";
import { Avatar } from "./Avatar";
import { CoverMosaic } from "./CoverMosaic";
import { cx } from "./cx";

export interface ListCardProps {
  name: string;
  /** "12 products" */
  count: string;
  cover?: string;
  /** Beyond index.d.ts: the list's product pictures. When there are any, the cover is a mosaic of them and `cover` is only the fallback. */
  pictures?: string[];
  creator: { name: string; avatar?: string; followers?: string };
  href?: string;
  /** sm for 2-column mobile grids and the suggestions rail. */
  size?: "md" | "sm";
}

/** A username may break after a dot, a hyphen or an underscore, so a long one takes a second line instead of leaving a small card. */
const breakable = (name: string) => name.split(/(?<=[._-])/).map((part, i) => <Fragment key={i}>{i ? <wbr /> : null}{part}</Fragment>);

export function ListCard({ name, count, cover, pictures, creator, href = "#", size }: ListCardProps) {
  const cls = cx("fv-list-card", size === "sm" && "fv-list-card-sm");
  const content = (
    <>
      {pictures?.length ? <CoverMosaic pictures={pictures} /> : cover ? <img src={cover} alt="" /> : null}
      <div className="fv-list-top">
        <Avatar name={creator.name} src={creator.avatar} size={size === "sm" ? 24 : 32} />
        <div>
          <div className="fv-name">{breakable(creator.name)}</div>
          {creator.followers ? <div className="fv-followers">{creator.followers}</div> : null}
        </div>
      </div>
      <div className="fv-list-bottom">
        <h3 className="fv-list-title">{name}</h3>
        <p className="fv-list-count">{count}</p>
      </div>
    </>
  );
  return href.startsWith("/") ? <Link className={cls} href={href}>{content}</Link> : <a className={cls} href={href}>{content}</a>;
}

"use client";

import Link from "next/link";
import { startTransition, useEffect, useState } from "react";
import { AlsoLine, type Face } from "@/components/discover/AlsoLine";
import { BrandLine, type BrandLineData } from "@/components/discover/BrandLine";
import { CardMarks } from "@/components/social/marks";
import { Icon, Photo, ProductCard, type BrandBadge } from "@/components/ui";
import type { PublicCode, ReviewSource } from "@/lib/data/public";
import type { ShopMark } from "@/lib/shop-mark";
import { CardGallery } from "./CardGallery";
import { SeenCode } from "./SeenCode";
import { SourceLine } from "./SourceLine";

// The product cards of a page, drawn from a short record each. They are drawn
// in the browser's code ("use client") for the page's weight, not because they
// do anything: a server component is sent as its whole tree of elements beside
// the HTML, about four times the size of the record it is made from, and a
// creator has two hundred of them.

export interface CardData {
  id: string; name: string; href: string; image?: string;
  /** All of its pictures, when there is more than one. */
  images?: string[];
  creator?: { name: string; person?: string; avatar?: string; href?: string }; listName?: string; listHref?: string; number?: string;
  brand?: string; brandLogo?: string; brandBadge?: BrandBadge; brandMark?: ShopMark; brandHref?: string;
  text: string; source?: ReviewSource; sponsored?: boolean; code?: PublicCode; also?: Face[]; reach?: BrandLineData; url?: string;
}

/** How many cards come as finished HTML. The rest follow by themselves once the page is up. */
const FIRST = 24;
const STEP = 48;
/** How many cards' pictures load with the page; the others load as they are scrolled near. */
const EAGER = 2;

/**
 * How many to show now: the first at once, then the others in steps, each when
 * the browser is done with the one before, without waiting for a scroll. So a
 * long page opens as fast as a short one and is whole a moment later.
 * (`startTransition` marks the work as interruptible: a tap or a scroll goes first.)
 */
function useGrowing(total: number) {
  const [shown, setShown] = useState(FIRST);
  useEffect(() => {
    if (shown >= total) return;
    const timer = setTimeout(() => startTransition(() => setShown((n) => n + STEP)), 50);
    return () => clearTimeout(timer);
  }, [shown, total]);
  return shown;
}

/** Products stacked as cards (ProductFeed). */
export function Cards({ cards }: { cards: CardData[] }) {
  const shown = useGrowing(cards.length);
  return <>{cards.slice(0, shown).map((c, i) => <Card key={c.id} card={c} eager={i < EAGER} />)}</>;
}

/** The same products as cards and as a grid of pictures and names; CSS shows one (ProductViews). */
export function CardViews({ cards }: { cards: CardData[] }) {
  const shown = useGrowing(cards.length);
  return (
    <>
      <div className="product-grid app-grid fv-rise">
        {cards.slice(0, shown).map((c) => (
          <Link key={c.id} className="product-tile" href={c.href}>
            <span className="fv-product-image">{c.image ? <Photo src={c.image} widths={[480]} /> : <Icon name="image" />}</span>
            <span className="product-tile-name body-sm app-strong">{c.name}</span>
          </Link>
        ))}
      </div>
      <div className="product-rows"><Cards cards={cards} /></div>
    </>
  );
}

function Card({ card: c, eager }: { card: CardData; eager: boolean }) {
  return (
    <ProductCard
      creator={c.creator} listName={c.listName} listHref={c.listHref} number={c.number}
      product={{ name: c.name, image: c.image, brand: c.brand, brandLogo: c.brandLogo, brandBadge: c.brandBadge, brandMark: c.brandMark, brandHref: c.brandHref }}
      review={c.text}
      reviewNote={<><SourceLine source={c.source} sponsored={c.sponsored} />{c.also ? <AlsoLine href={c.href} others={c.also} /> : null}{c.reach ? <BrandLine line={c.reach} /> : null}</>}
      codeSlot={c.code ? <SeenCode code={c.code} /> : undefined}
      href={c.href} imageRatio="4 / 3" eager={eager}
      media={c.images ? <CardGallery images={c.images} name={c.name} href={c.href} ratio="4 / 3" eager={eager} /> : undefined}
      actions={
        // Save, and "Go to product". (No likes, see CLAUDE.md; comments are v2.)
        <div className="fv-product-actions">
          <CardMarks id={c.id} />
          {c.url ? (
            <a className="fv-icon-btn fv-icon-btn-right" href={c.url} target="_blank" rel="noopener">
              Go to product <Icon name="external-link" size="sm" />
            </a>
          ) : null}
        </div>
      }
    />
  );
}

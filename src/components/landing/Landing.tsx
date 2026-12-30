import Link from "next/link";
import { CreatorTile } from "@/components/discover/CreatorFaces";
import { MostRecommendedStrip, SectionHead } from "@/components/discover/MostRecommended";
import { VisitorBar } from "@/components/frame/AppFrame";
import { ProductFeed } from "@/components/public/ProductFeed";
import { Button, ListCard, Mark, Photo } from "@/components/ui";
import { APP_NAME, SITE_HOST } from "@/lib/config";
import type { HeroPicture, getFrontPage } from "@/lib/data/front";
import { plural } from "@/lib/format";
import { legalReady } from "@/lib/legal";
import "./landing.css";

/** How many creators the front page shows: whole rows of three on a phone and of six on desktop. */
const FACES = 12;

type Props = Awaited<ReturnType<typeof getFrontPage>>;

/**
 * A8 Landing: what a visitor sees at the root address; someone signed in sees
 * their home feed there instead. The pitch in one breath, then the thing
 * itself: every creator, what they agree on, lists to open. What it offers to
 * someone who wants a page of their own comes after that (Vince, 30 Dec:
 * people want to look around before they sign up). A part without data, on a
 * fresh checkout, is left out.
 */
export function Landing({ hero, creators, most, lists, example }: Props) {
  return (
    <div className="landing">
      <div className="landing-inner">
        <header className="landing-head">
          <Link href="/" className="landing-brand">
            <span className="fv-mark-box"><Mark /></span>
            <span>{APP_NAME}</span>
          </Link>
          <nav aria-label="Site" className="landing-nav">
            <Button variant="link" href="/creators" label="Explore creators" className="landing-wide" />
            <Button variant="tertiary" href="/sign-in" label="Sign in" />
            <Button variant="secondary" href="/sign-in" label={`Create your ${APP_NAME}`} className="landing-wide" />
          </nav>
        </header>

        <section className="landing-hero">
          <div className="landing-hero-text">
            {/* The brand pink on the half of the sentence that is the point (accent-vivid is allowed on display type). */}
            <h1 className="heading-1 landing-headline">The products you actually use, <span className="landing-pink">in your own words.</span></h1>
            <p className="body-lg landing-muted">
              See what creators use and why, with their own review on every product. When you&apos;re ready, make a page like it for everything you&apos;d recommend to a friend.
            </p>
            <div className="landing-cta">
              <Button variant="primary" size="lg" href="/creators" label="Explore creators" />
              <Button variant="tertiary" size="lg" href="/sign-in" label={`Create your ${APP_NAME}`} />
            </div>
            <p className="caption landing-muted">Look around without an account. Free for creators, no ads, no marketplace.</p>
          </div>
          {/* The mark's geometry as a mosaic of real products: squares, one of them subdivided, with the mark's pink in it.
              Each leads to its product. It assembles once on arrival the way the mark does (design system, Motion: "The mark assembles"). */}
          {hero.length ? (
            <div className="landing-mosaic-wrap">
              <div className="landing-mosaic">
                {hero.slice(0, 4).map((p) => <HeroTile key={p.href} picture={p} />)}
                <div className="landing-mosaic-mark">
                  {hero.slice(8).map((p) => <HeroTile key={p.href} picture={p} />)}
                  <span style={{ background: "var(--accent-vivid)" }} />
                  <span style={{ background: "var(--accent-vivid)" }} />
                </div>
                {hero.slice(4, 8).map((p) => <HeroTile key={p.href} picture={p} />)}
              </div>
            </div>
          ) : null}
        </section>

        {creators.length ? (
          <section className="landing-browse">
            <SectionHead title="Creators" href="/creators" all="See all creators" />
            <ul className="landing-faces">{creators.slice(0, FACES).map((c) => <li key={c.username}><CreatorTile creator={c} /></li>)}</ul>
            {/* Nobody here signed up for this: their pages say so, and so does the first place that shows them together. */}
            <p className="caption landing-muted">Pages marked &quot;Curated by {APP_NAME}&quot; are put together by us from what the creator has published, with the source on every review. They are not run or endorsed by the creator.</p>
          </section>
        ) : null}
        {most.length ? <section className="landing-browse"><MostRecommendedStrip items={most} /></section> : null}
        {lists.length ? (
          <section className="landing-browse">
            <div className="me-section"><h2 className="fv-overline">Lists to start with</h2></div>
            <div className="app-grid">
              {lists.map(({ list, creator }) => (
                <ListCard key={list.id} size="sm" name={list.name} count={plural(list.productCount, "product")} cover={list.cover} pictures={list.pictures} href={list.href} creator={{ name: creator.username, person: creator.name, avatar: creator.avatar }} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="landing-features">
          <div>
            <h2 className="heading-5">Profile</h2>
            <p className="body-sm landing-muted">Lists of what you own and use, with a review on every single product. Nothing without one.</p>
          </div>
          <div>
            <h2 className="heading-5">Codes</h2>
            <p className="body-sm landing-muted">Your referral codes sit under your words, where someone is about to buy. One tap to copy.</p>
          </div>
          <div>
            <h2 className="heading-5">Search</h2>
            <p className="body-sm landing-muted">Find what people you trust use for the thing you need, instead of a wall of five-star strangers.</p>
          </div>
          <div>
            <h2 className="heading-5">Home</h2>
            <p className="body-sm landing-muted">New products from the people you follow, with their reasons, as they add them.</p>
          </div>
        </section>

        <section className="landing-why">
          <div className="landing-why-text">
            <p className="fv-overline">Why a person</p>
            <h2 className="heading-1">Fake reviews are getting easier. A name on the review is the answer.</h2>
            <p className="body landing-muted">
              Every review on {APP_NAME} is in the words of a named creator with a face, a handle and a reputation to lose. We don&apos;t sell ads, and we don&apos;t let anyone publish a product without saying why it&apos;s on their list.
            </p>
          </div>
          {/* A real review, so the argument is shown and not only made. */}
          {example ? <div className="landing-why-card"><ProductFeed products={[example]} as="mixed" /></div> : null}
        </section>

        <section className="landing-band">
          <div>
            <h2 className="heading-3">{SITE_HOST ? `${SITE_HOST}/you, in your bio by tonight.` : `Your ${APP_NAME}, in your bio by tonight.`}</h2>
            <p className="body landing-muted">Sign in with your email, name your first list, add one product and say why. Speak the review if you&apos;d rather not type.</p>
          </div>
          <Button variant="primary" size="lg" href="/sign-in" label={`Create your ${APP_NAME}`} />
        </section>

        <footer className="landing-foot body-sm">
          <div>
            <span className="fv-mark-box"><Mark /></span>
            <span>{APP_NAME}</span>
          </div>
          {/* Terms and Privacy appear once their text is approved (src/lib/legal.ts); Contact joins when its page exists (A10). */}
          <nav aria-label="Footer">
            <Link href="/creators">Explore creators</Link>
            <Link href="/sign-in">Sign in</Link>
            {legalReady ? <Link href="/terms">Terms</Link> : null}
            {legalReady ? <Link href="/privacy">Privacy</Link> : null}
          </nav>
        </footer>
      </div>
      <div className="app-bottom"><VisitorBar current="Home" /></div>
    </div>
  );
}

/** Not `eager`: on a phone the mosaic is not shown, and a picture that waits is then never fetched. */
function HeroTile({ picture: { name, by, href, image } }: { picture: HeroPicture }) {
  const label = `${name}, recommended by ${by}`;
  return <Link className="landing-tile" href={href} aria-label={label} title={label}><Photo src={image} widths={[480]} /></Link>;
}

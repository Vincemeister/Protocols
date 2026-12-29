import type { ReactNode } from "react";
import { AddProduct } from "@/components/creator/AddProduct";
import { CreatorScreen } from "@/components/creator/CreatorScreen";
import { DetailsForm } from "@/components/creator/DetailsForm";
import { ListForm } from "@/components/creator/ListForm";
import { ReviewForm } from "@/components/creator/ReviewForm";
import { WelcomeForm } from "@/components/creator/WelcomeForm";
import { AppFrame } from "@/components/frame/AppFrame";
import { ConfirmDelete } from "@/components/me/ConfirmDelete";
import { NotificationRows } from "@/components/me/NotificationRows";
import { People } from "@/components/me/People";
import { ReferralList } from "@/components/me/ReferralList";
import { AccountSettings, PrivacySettings, ProfileSettingsForm, ThemeSettings } from "@/components/me/SettingsForms";
import { SettingsMenu } from "@/components/me/SettingsMenu";
import { Gallery } from "@/components/public/Gallery";
import { ProductFeed } from "@/components/public/ProductFeed";
import { CoverMosaic, EmptyState, ListCard, ProductCard, ProfileHeader, Tabs, TopBar } from "@/components/ui";
import { Landing } from "@/components/landing/Landing";
import { SeenCode } from "@/components/public/SeenCode";
import { CurationQueue } from "@/components/seed/CurationQueue";
import { CreatorHead, CreatorRows, CurationTabs } from "@/components/seed/CurationTabs";
import { PublishedReviews } from "@/components/seed/PublishedReviews";
import { PageRequests } from "@/components/seed/PageRequests";
import { ChangesForm, ClaimForm } from "@/components/requests/RequestForms";
import { RequestStatus } from "@/components/requests/RequestStatus";
import type { AdminRequest } from "@/lib/requests/data";
import { Brands } from "@/components/seed/Brands";
import { Deals } from "@/components/seed/Deals";
import { ProductLinks } from "@/components/seed/ProductLinks";
import { SourceUpload } from "@/components/seed/SourceUpload";
import { ReviewText } from "@/components/public/ReviewText";
import { SourceLine } from "@/components/public/SourceLine";
import { TextPage } from "@/components/legal/TextPage";
import { PRIVACY, TERMS } from "@/lib/legal";
import type { MyList } from "@/lib/creator/data";
import { demoAnswer, demoDeal, demoLink, demoApprove, demoBadge, demoBrandLogo, demoFetchLogo, demoFetchOne, demoFetchPictures, demoFinish, demoMove, demoReject, demoRemoveLogo, demoRestore, demoSave, demoSetOrder, demoSetPublic, demoStore, demoTakeBack } from "./demo-actions";
import { CURATORS, CURATION_LISTS, PUBLISHED, WAITING } from "./demo-curation";

import { getCreators, getFeed } from "@/lib/data/public";
import { PEOPLE_PHOTOS } from "@/lib/people-photos";

// The creator and signed-in screens with made-up data, so they can be looked at (and
// screenshotted at 390px and 1280px in both themes) without signing in. The
// forms are live but nothing here can save: the actions need a session.

const lists: MyList[] = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Camera bag essentials", slug: "camera-bag-essentials", isPublic: true, numbered: false, intro: "What is in the bag on every shoot, and why it earned the space." },
  { id: "00000000-0000-4000-8000-000000000002", name: "Desk setup", slug: "desk-setup", isPublic: true, numbered: true, intro: "" },
  { id: "00000000-0000-4000-8000-000000000003", name: "Bali travel kit", slug: "bali-travel-kit", isPublic: false, numbered: false, intro: "" },
];
const sling = { name: "Everyday Sling 6L", brand: "Peak Design", images: ["/demo/covers/slate.svg", "/demo/covers/umber.svg", "/demo/covers/sage.svg", "/demo/covers/plum.svg"], url: "https://www.peakdesign.com/products/everyday-sling", domain: "peakdesign.com" };
const product = { id: "00000000-0000-4000-8000-000000000010", name: "Everyday Sling 6L", brand: "Peak Design", listName: "Camera bag essentials" };
const recent = [{ id: product.id, name: "Everyday Sling 6L", meta: "Camera bag essentials · yesterday" }];
const SPOKEN = "So this bag, I've had it, um, two years now, carried it through four countries and it still looks new. The strap is the thing, the reason I bought it really, one pull and the bag swings round to the front and the, the magnetic latch has never opened on its own, not once, even in a crowd";
const TIDIED = "So this bag, I've had it two years now, carried it through four countries and it still looks new. The strap is the thing, the reason I bought it really: one pull and the bag swings round to the front, and the magnetic latch has never opened on its own, not once, even in a crowd.";

// Requests about an invented creator's curated page.
const mira = { username: "mira.makes", name: "Mira Santoso" };
const claimOf: AdminRequest = { id: "r1", kind: "claim", status: "open", username: mira.username, creator: mira.name, email: "mira@example.com", message: "Hi, this is me. I'd like to add the kilns.", proofCode: "favolist-3f9a1c02", products: [], productIds: [], lessText: false, takeDown: false, date: "22 Dec 2026", links: [{ kind: "youtube", url: "https://www.youtube.com/@mira" }, { kind: "website", url: "https://example.com" }] };
const changesOf: AdminRequest = { ...claimOf, id: "r2", kind: "changes", proofCode: "favolist-b07e44d1", message: undefined, lessText: true, products: ["Mudtools Sherrill rib", "The Unknown Craftsman"], date: "21 Dec 2026" };
const TOKEN = "00000000-0000-4000-8000-0000000000aa";
const miraProducts = ["Mudtools Sherrill rib", "Shimpo banding wheel", "The Unknown Craftsman", "Kiln Share", "Everyday Sling 6L", "Porcelain slip", "Bamboo whisk", "Linen apron", "Trimming tool", "Digital kiln thermometer"].map((name, i) => ({ id: `m${i}`, name, list: i === 2 ? "Books" : "Studio tools" }));

const people = [
  { id: "p1", name: "Mira Santoso", username: "mira.makes", meta: "1.2k followers", following: true },
  { id: "p2", name: "Ketut Arta", username: "ketut.rides", meta: "348 followers", following: false },
  { id: "p3", name: "Sebastian Holm", username: "seb.holm", meta: "12 followers", following: false },
];

/** A signed-in screen as it sits in the page frame, with its top bar. */
function Framed({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AppFrame>
      <TopBar title={title} backHref="/dev/screens" />
      {children}
    </AppFrame>
  );
}

/** The home feed, filled with whatever public products exist (the demo profiles on a fresh checkout). */
async function FeedDemo() {
  const creators = await getCreators();
  const { products } = await getFeed(creators.map((c) => c.id).sort(), 0, 6);
  return (
    <AppFrame current="Home">
      <div className="app-mobile-only"><TopBar brand /></div>
      <ProductFeed products={products} as="mixed" />
    </AppFrame>
  );
}

export const SCREENS: { name: string; title: string; render: () => ReactNode }[] = [
  { name: "landing", title: "A8 Landing", render: () => <Landing creatorHref="/vince.rehms" /> },
  { name: "terms", title: "A9 Terms (draft)", render: () => <TextPage doc={TERMS} draft /> },
  { name: "privacy", title: "A9 Privacy (draft)", render: () => <TextPage doc={PRIVACY} draft /> },
  {
    // Seed pipeline: how a curated profile reads. Invented creator, newsletter and words: a real
    // person's name next to made-up quotations would be exactly what the pipeline exists to prevent.
    name: "curated", title: "A1 / A3 Curated profile: curated line, source line, found codes",
    render: () => (
      <div style={{ maxWidth: "var(--content-max)", margin: "0 auto" }}>
        <ProfileHeader
          name="Mira Santoso" handle="@mira.makes" bio="Ceramics, slow mornings, and the tools that earn their shelf space."
          counts={[{ value: "1.2k", label: "followers" }, { value: "4", label: "lists" }, { value: "31", label: "products" }]}
          curated={{ note: "Curated by Favolist from Mira's public newsletter and podcast · not yet claimed", claimHref: "/dev/screens/claim/light", changesHref: "/dev/screens/changes/light" }}
        />
        <ProductCard
          creator={{ name: "mira.makes" }} listName="Studio tools" product={{ name: "Mudtools Sherrill rib", brand: "Mudtools" }} imageRatio="4 / 3" actions={<></>}
          review="I have thrown with the same red rib for nine years. It bends exactly as far as my hand wants it to, and I have never found another that does."
          reviewNote={<SourceLine source={{ title: "The Slow Lane", date: "17 Oct 2026", hint: "bullet 3", also: [{ date: "4 Apr 2025" }, { date: "18 Sep 2020" }] }} sponsored />}
          codeSlot={<SeenCode code={{ code: "MIRA", label: "15% off with", seen: "Last seen 17 Oct" }} />}
        />
        <ProductCard
          creator={{ name: "mira.makes" }} listName="Studio tools" product={{ name: "Shimpo banding wheel", brand: "Shimpo" }} imageRatio="4 / 3" actions={<></>}
          review="Heavy enough that it keeps turning while I think. I bought mine second-hand and it will outlive me."
          reviewNote={<SourceLine source={{ title: "Clay Hours #112", url: "https://example.com/clay-hours-112", date: "2 Sep 2026", hint: "41:20" }} />}
          codeSlot={<SeenCode code={{ code: "CLAYHOURS", label: "Code", seen: "Not seen since 12 Sep", stale: true }} />}
        />
        <ProductCard
          creator={{ name: "mira.makes" }} listName="Studio tools" product={{ name: "Everyday Sling 6L", brand: "Peak Design" }} imageRatio="4 / 3" actions={<></>}
          review="A sponsor who gives an address instead of a code: the address stands where the code would."
          codeSlot={<SeenCode code={{ link: { href: "https://example.com/mira", address: "example.com/mira" }, label: "One free week supply of glaze with a studio subscription at", sponsor: true, seen: "Last seen 21 Dec" }} />}
        />
        <ProductCard
          creator={{ name: "mira.makes" }} listName="Studio tools" product={{ name: "Winter glaze set", brand: "Mudtools" }} imageRatio="4 / 3" actions={<></>}
          review="A seasonal offer whose source names its last day."
          reviewNote={<SourceLine source={{ title: "The Slow Lane", date: "19 Dec 2026" }} sponsored />}
          codeSlot={<SeenCode code={{ code: "WINTER", label: "30% off your first glaze set with", seen: "Ends 6 Jan 2027" }} />}
        />
        <ProductCard
          creator={{ name: "mira.makes" }} listName="Studio tools" product={{ name: "Apron", brand: "Mudtools" }} imageRatio="4 / 3" actions={<></>}
          review="An offer for a limited time, without a last day."
          reviewNote={<SourceLine source={{ title: "The Slow Lane", date: "19 Dec 2026" }} sponsored />}
          codeSlot={<SeenCode code={{ link: { href: "https://example.com/mira", address: "example.com/mira" }, label: "15% off at", seen: "Limited time, last seen 19 Dec" }} />}
        />
        <ProductCard
          creator={{ name: "mira.makes" }} listName="Studio tools" product={{ name: "Everyday Sling 6L", brand: "Peak Design" }} imageRatio="4 / 3" actions={<></>}
          review="A creator's own code, typed in by them: no badge and no date, as before."
          codeSlot={<SeenCode code={{ code: "VINCE10", label: "10% off with" }} />}
        />
      </div>
    ),
  },
  {
    // The real photos and credits, with no words or products beside them.
    name: "photos", title: "A1 Profile photos of curated creators, with their credits",
    render: () => (
      <div className="app-stack" style={{ maxWidth: "var(--content-max)", margin: "0 auto" }}>
        <div className="app-grid">
          <ListCard size="sm" name="List card, small" count="A photo in its corner" pictures={["/demo/covers/plum.svg","/demo/covers/rose.svg","/demo/covers/sage.svg","/demo/covers/slate.svg"]} href="#" creator={{ name: "tim.ferriss", avatar: "/people/tim-ferriss.jpg" }} />
          <ListCard name="List card" count="A photo in its corner" href="#" creator={{ name: "tim.ferriss", avatar: "/people/tim-ferriss.jpg" }} />
        </div>
        {Object.entries(PEOPLE_PHOTOS).map(([src, credit]) => (
          <ProfileHeader key={src} name={src.replace(/^.*\/|\.jpg$/g, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} avatar={src} photoCredit={credit} />
        ))}
      </div>
    ),
  },
  // Invented creators and words again; the buttons answer without touching anything.
  {
    name: "curation", title: "C18 Curation queue, creators (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CurationTabs selected="waiting" creators={CURATORS} />
        <CreatorRows creators={CURATORS} show="waiting" />
      </Framed>
    ),
  },
  {
    name: "curation-creator", title: "C18 Curation queue, one creator (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CreatorHead creator={CURATORS[0]} setPublic={demoSetPublic} />
        <CurationTabs selected="waiting" creators={CURATORS} creator={CURATORS[0]} />
        <CurationQueue candidates={WAITING} lists={CURATION_LISTS} actions={{ approve: demoApprove, reject: demoReject, restore: demoRestore, finish: demoFinish, fetchOne: demoFetchOne }} />
      </Framed>
    ),
  },
  {
    name: "curation-published", title: "C18 Curation queue, published (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CreatorHead creator={CURATORS[0]} setPublic={demoSetPublic} />
        <CurationTabs selected="published" creators={CURATORS} creator={CURATORS[0]} />
        <PublishedReviews
          reviews={PUBLISHED} lists={CURATION_LISTS}
          actions={{ save: demoSave, fetchPictures: demoFetchPictures, fetchLogo: demoFetchLogo, setOrder: demoSetOrder, move: demoMove, takeBack: demoTakeBack, finish: demoFinish, fetchOne: demoFetchOne }}
        />
      </Framed>
    ),
  },
  {
    // Invented brands and logos; the buttons answer without saving.
    name: "curation-brands", title: "C18 Curation queue, brands (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CurationTabs selected="brands" creators={CURATORS} />
        <Brands
          fetchLogo={demoBrandLogo} setBadge={demoBadge} removeLogo={demoRemoveLogo}
          brands={[
            { id: "b1", name: "Ridgeline", badge: "auto", products: 4, logo: "/demo/logos/symbol.svg", pages: ["https://ridgeline.example.com/a"] },
            { id: "b2", name: "Melid", badge: "auto", products: 2, logo: "/demo/logos/wordmark.svg", pages: [] },
            { id: "b3", name: "Clayworks", badge: "auto", products: 3, pages: ["https://clayworks.example.com/wheel"] },
            { id: "b4", name: "Gripline", badge: "auto", products: 1, pages: ["https://www.amazon.com/dp/B000000000"] },
          ]}
        />
      </Framed>
    ),
  },
  {
    // The three ways a brand's badge can look, on the public card.
    name: "brand-badges", title: "Product cards with brand badges",
    render: () => (
      <div style={{ maxWidth: "var(--content-max)", margin: "0 auto" }}>
        {([["Ridgeline", "symbol", "auto"], ["Ridgeline", "symbol", "logo"], ["Melid", "wordmark", "auto"], ["Melid", "wordmark", "logo_name"], ["Melid", "wordmark-ink", "auto"], ["Melid", "wordmark-pale", "auto"], ["Gripline", undefined, "auto"]] as const).map(([brand, logo, brandBadge], i) => (
          <ProductCard
            key={i} number={`0${i + 1}`} imageRatio="4 / 3" actions={<></>}
            product={{ name: `${brand} day pack`, brand, brandLogo: logo && `/demo/logos/${logo}.svg`, brandBadge, image: "/demo/covers/sage.svg" }}
            review="It has been on my back most days for two years, and nothing on it has worn through yet."
          />
        ))}
      </div>
    ),
  },
  {
    // Invented deals; the buttons answer without saving.
    name: "curation-deals", title: "C18 Curation queue, deals (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CurationTabs selected="deals" creators={CURATORS} />
        <Deals
          answer={demoDeal}
          deals={{
            fine: 38, waiting: 0, lastRun: "28 Dec 2026", unreadFeeds: ["Mira Santoso"],
            attention: [
              { id: "d1", creator: "Mira Santoso", product: "Ridgeline day pack", href: "#", benefit: "20% off", terms: "20% off with MIRA20", link: "https://ridgeline.example.com/mira", seen: "8 Oct 2026", problem: "changed", said: { line: "Ridgeline: https://ridgeline.example.com/mira for 30% off the travel bundle", date: "9 Dec 2026", url: "https://example.com" } },
              { id: "d2", creator: "Mira Santoso", product: "Clayworks starter wheel", href: "#", benefit: "10% off", terms: "10% off at clayworks.example.com/mira", link: "https://clayworks.example.com/mira", seen: "2 Sep 2026", problem: "hidden" },
              { id: "d3", creator: "Ketut Ardana", product: "Gripline phone mount", href: "#", benefit: "Free shipping", terms: "Free shipping with KETUT", link: "https://gripline.example.com", seen: "14 Dec 2026", problem: "noOffer" },
            ],
            unread: [{ id: "d4", creator: "Ketut Ardana", product: "Melid travel mug", href: "#", benefit: "", terms: "", link: "https://melid.example.com/ketut", seen: "1 Dec 2026" }],
          }}
        />
      </Framed>
    ),
  },
  {
    name: "curation-links", title: "C18 Curation queue, links (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CurationTabs selected="links" creators={CURATORS} />
        <ProductLinks
          answer={demoLink}
          links={{
            fine: 512, unsure: 3, unread: 41, lastRun: "4 Jan 2027",
            attention: [
              { id: "l1", creator: "Mira Santoso", product: "Clayworks starter wheel", href: "#", link: "https://clayworks.example.com/wheel", site: "clayworks.example.com", problem: "gone", since: "28 Dec 2026" },
              { id: "l2", creator: "Ketut Ardana", product: "Gripline phone mount", href: "#", link: "https://gripline.example.com/mount", site: "gripline.example.com", problem: "home", since: "28 Dec 2026" },
            ],
          }}
        />
      </Framed>
    ),
  },
  {
    // Choose any Markdown file in the export's shape: it is read in the browser, and the Store button answers without saving.
    name: "curation-sources", title: "C18 Curation queue, sources (admin)",
    render: () => (
      <div style={{ maxWidth: "var(--content-max)", margin: "0 auto" }}>
        <TopBar title="Curation queue" backHref="/dev/screens" />
        <CurationTabs selected="sources" creators={CURATORS} />
        <SourceUpload
          store={demoStore} finish={demoFinish}
          profiles={[{ id: "p1", username: "mira.makes", creator: "Mira Santoso", wholePassage: true }]}
          stored={[{ profileId: "p1", username: "mira.makes", sources: 16, withSections: 0, first: "9 Jan 2026", last: "21 Nov 2026" }]}
        />
      </div>
    ),
  },
  {
    name: "curation-requests", title: "C18 Curation queue, requests (admin)",
    render: () => (
      <Framed title="Curation queue">
        <CurationTabs selected="requests" creators={CURATORS} requests={2} />
        <PageRequests answer={demoAnswer} requests={[claimOf, changesOf, { ...changesOf, id: "r3", status: "done", lessText: false, products: ["Kiln Share"], answer: "Taken down, sorry about that." }, { ...claimOf, id: "r4", status: "approved" }]} />
      </Framed>
    ),
  },
  { name: "claim", title: "D1 Claim a curated page", render: () => <ClaimForm page={mira} contact="hello@example.com" /> },
  { name: "changes", title: "D2 Ask for changes", render: () => <ChangesForm page={mira} contact="hello@example.com" products={miraProducts} chosen="m1" /> },
  { name: "request-open", title: "D3 A claim, just sent", render: () => <RequestStatus token={TOKEN} request={claimOf} viewer={null} /> },
  { name: "request-done", title: "D3 A request, done", render: () => <RequestStatus token={TOKEN} request={{ ...changesOf, status: "done", answer: "All three are done. Sorry about that, and thank you for writing." }} viewer={null} /> },
  { name: "request-approved", title: "D3 A claim, approved: sign in", render: () => <RequestStatus token={TOKEN} request={{ ...claimOf, status: "approved" }} viewer={null} /> },
  { name: "request-takeover", title: "D3 A claim, approved: take over", render: () => <RequestStatus token={TOKEN} request={{ ...claimOf, status: "approved" }} viewer={{ email: "mira@example.com" }} /> },
  { name: "request-other", title: "D3 A claim, signed in with another address", render: () => <RequestStatus token={TOKEN} request={{ ...claimOf, status: "approved" }} viewer={{ email: "someone@example.com", username: "someone" }} /> },
  {
    // The review block of the product page (A3) with links and emphasis in it: a newsletter's bracketed addresses, one typed on its own, and its bold and italics.
    name: "review-links", title: "A3 Review with links",
    render: () => (
      <div style={{ maxWidth: "var(--content-max)", margin: "0 auto", padding: "var(--space-4)", display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <ReviewText text={"**The Mudtools Sherrill rib** (https://www.example.com/sherrill-rib?tag=mira-20). I have thrown with the same red rib for *nine years*, and the kiln wash (https://shop.example-ceramics-supply.com/kiln-wash) is the other thing I never run out of.\n\nThe maker explains the stiffnesses at https://example.com/ribs/guide. Read that before you pick one. ***Soft is not the same as cheap.***"} />
      </div>
    ),
  },
  { name: "welcome", title: "B5 Welcome", render: () => <WelcomeForm suggestedUsername="vince.rehms" host="favolist.com" /> },
  { name: "new-list", title: "C3 New list", render: () => <ListForm closeHref="/dev/screens" /> },
  {
    name: "edit-list", title: "C3 Edit list + C8 Reorder",
    render: () => (
      <ListForm
        closeHref="/dev/screens" viewHref="/dev/screens" list={{ ...lists[1], intro: "Everything on the desk, in the order I would buy it again." }}
        products={[
          { id: "00000000-0000-4000-8000-000000000011", slug: "a", name: "Studio Display", brand: "Apple", reviewed: true },
          { id: "00000000-0000-4000-8000-000000000012", slug: "b", name: "MX Master 3S", brand: "Logitech", reviewed: true },
          { id: "00000000-0000-4000-8000-000000000013", slug: "c", name: "Keychron Q1 Pro", brand: "Keychron", reviewed: false },
        ]}
      />
    ),
  },
  { name: "add-source", title: "C4 Paste a link", render: () => <AddProduct lists={lists} recent={recent} closeHref="/dev/screens" /> },
  { name: "add-fetching", title: "C4 Fetching", render: () => <AddProduct lists={lists} closeHref="/dev/screens" demo={{ step: "fetching", url: sling.url }} /> },
  { name: "add-failed", title: "C4 Failed", render: () => <AddProduct lists={lists} closeHref="/dev/screens" demo={{ step: "failed", url: "https://www.somestore.id/p/9918-sling", reason: "not_found" }} /> },
  { name: "add-details", title: "C5 Details", render: () => <AddProduct lists={lists} closeHref="/dev/screens" demo={{ step: "details", url: sling.url, product: { ...sling, logo: "/brand/favicon-128.png" } }} /> },
  {
    name: "add-amazon", title: "C5 Details, Amazon would not show the page (a book)",
    render: () => (
      <AddProduct
        lists={lists} closeHref="/dev/screens"
        demo={{ step: "details", url: "https://www.amazon.com/dp/0593135202", product: { name: "Project Hail Mary", brand: "Andy Weir", images: ["/demo/covers/umber.svg"], url: "https://www.amazon.com/dp/0593135202", domain: "amazon.com", kind: "book", partial: true } }}
      />
    ),
  },
  {
    name: "add-manual", title: "C5 Details, by hand (first product)",
    render: () => (
      <CreatorScreen title="Check the details" step="2 of 3" backHref="/dev/screens">
        <DetailsForm lists={[]} values={{}} />
      </CreatorScreen>
    ),
  },
  { name: "review", title: "C6 Review", render: () => <ReviewForm product={product} serverTranscribes={false} backHref="/dev/screens" /> },
  { name: "review-recording", title: "C6 Review, listening", render: () => <ReviewForm product={product} serverTranscribes={false} backHref="/dev/screens" demo={{ recording: true, seconds: 14, text: SPOKEN }} /> },
  {
    name: "covers", title: "List covers made of product pictures",
    render: () => {
      const tones = ["slate", "umber", "sage", "plum"];
      const pics = (n: number) => Array.from({ length: n }, (_, i) => `/demo/covers/${tones[i % 4]}.svg`);
      return (
        <Framed title="List covers">
          <div className="app-grid">
            {[1, 3, 4, 7, 9, 12].map((n) => (
              <ListCard key={n} size="sm" name={n === 1 ? "One product" : `${n} products`} count={`${n} with a picture`} pictures={pics(n)} creator={{ name: "vince.rehms" }} />
            ))}
            {["andrew.huberman", "chris.williamson", "averylongusernamewithoutdots"].map((name) => (
              <ListCard key={name} size="sm" name="A long name" count="9 products" pictures={pics(9)} creator={{ name }} />
            ))}
          </div>
          {[1, 2, 8].map((n) => (
            <div className="list-cover" key={n} style={{ marginTop: "var(--space-4)" }}>
              <CoverMosaic pictures={pics(n)} shape="banner" />
              <div className="list-cover-text"><h2 className="heading-3">The list page, {n} {n === 1 ? "picture" : "pictures"}</h2></div>
            </div>
          ))}
        </Framed>
      );
    },
  },
  {
    name: "gallery", title: "A3 Product page, many pictures",
    render: () => {
      const tones = ["slate", "umber", "sage", "plum"];
      return (
        <Framed title="Camera bag essentials">
          <Gallery name="Everyday Sling 6L" images={Array.from({ length: 12 }, (_, i) => `/demo/covers/${tones[i % 4]}.svg?n=${i}`)} />
          <div className="product-body"><h2 className="heading-4">Everyday Sling 6L</h2></div>
        </Framed>
      );
    },
  },
  {
    name: "edit-pictures", title: "C7 Edit product, pictures already saved",
    render: () => (
      <CreatorScreen title="Check the details" step="2 of 3" backHref="/dev/screens">
        <DetailsForm lists={lists} values={{ id: product.id, name: "Everyday Sling 6L", brand: "Peak Design", listId: lists[0].id, deal: { code: "VINCE10", benefit: "10% off", ends: "2027-01-31" }, images: ["/demo/covers/slate.svg", "/demo/covers/umber.svg", "/demo/covers/sage.svg", "/demo/covers/plum.svg", "/demo/covers/slate.svg?2", "/demo/covers/umber.svg?2"] }} />
      </CreatorScreen>
    ),
  },
  { name: "home-feed", title: "C1 Home feed", render: () => <FeedDemo /> },
  {
    name: "home-empty", title: "C1 Home feed, nobody followed yet",
    render: () => (
      <AppFrame current="Home">
        <div className="app-mobile-only"><TopBar brand /></div>
        <EmptyState icon="home" title="Your feed starts with a follow" message="Follow a few creators and their newest products show up here." action={{ label: "Add a product of your own", href: "/create", variant: "tertiary" }} />
        <div className="me-section"><h2 className="fv-overline">Creators to follow</h2></div>
        <People people={people.map((p) => ({ ...p, following: false }))} />
      </AppFrame>
    ),
  },
  {
    name: "referrals", title: "C10 Referral codes",
    render: () => (
      <Framed title="Referral codes">
        <ReferralList
          items={[
            { productId: "r4", name: "Pod 6", listName: "Home & sleep", deal: { code: "eightsleep.com/you", benefit: "$350 off", ends: "" }, label: "$350 off at", note: { state: "off", text: "Its link didn't open two weeks in a row. It comes back by itself if the link opens, or save it again if the deal is still on." }, reviewed: true },
            { productId: "r5", name: "Creatine", listName: "Supplements", deal: { code: "MODERN", benefit: "35% off", ends: "" }, label: "35% off with", note: { state: "look", text: "On 4 Jan 2027 you said: “Get 40% off your first order with the code MODERN.”", href: "https://example.com" }, reviewed: true },
            { productId: "r6", name: "Electrolytes", listName: "Supplements", deal: { code: "drinklmnt.com/you", benefit: "A free sample pack", ends: "" }, label: "A free sample pack at", note: { text: "Last mentioned 21 Dec 2026" }, reviewed: true },
            { productId: "r1", name: "Everyday Sling 6L", listName: "Camera bag essentials", deal: { code: "VINCE10", benefit: "10% off", ends: "2027-01-31" }, label: "10% off with", note: { text: "Ends 31 Jan 2027" }, reviewed: true },
            { productId: "r2", name: "Studio Display", listName: "Desk setup", deal: { code: "", benefit: "", ends: "" }, reviewed: true },
            { productId: "r3", name: "Keychron Q1 Pro", listName: "Desk setup", deal: { code: "", benefit: "", ends: "" }, reviewed: false },
          ]}
        />
      </Framed>
    ),
  },
  {
    name: "notifications", title: "C11 Notifications",
    render: () => (
      <Framed title="Notifications">
        <NotificationRows
          items={[
            { id: "n0", actor: { name: "Favolist" }, message: "took your Pod 6 deal off your page: its link no longer opens.", time: "today", read: false, href: "/dev/screens" },
            { id: "n1", actor: { name: "Mira Santoso" }, message: "started following you.", time: "today", read: false, href: "/dev/screens" },
            { id: "n2", actor: { name: "Ketut Arta" }, message: "saved Everyday Sling 6L.", time: "yesterday", read: false, href: "/dev/screens" },
            { id: "n3", actor: { name: "Sebastian Holm" }, message: "saved your list Desk setup.", time: "3 days ago", read: true, href: "/dev/screens" },
          ]}
        />
      </Framed>
    ),
  },
  {
    name: "follows", title: "C12 Followers",
    render: () => (
      <Framed title="Followers">
        <Tabs selected="followers" items={[{ id: "followers", label: "Followers", count: 3 }, { id: "following", label: "Following", count: 1 }]} />
        <People people={people} removable />
      </Framed>
    ),
  },
  { name: "settings", title: "C13 Settings", render: () => <Framed title="Settings"><SettingsMenu email="vince@example.com" /></Framed> },
  {
    name: "settings-profile", title: "C14 Settings, profile",
    render: () => (
      <Framed title="Profile">
        <ProfileSettingsForm
          host="favolist.com"
          profile={{ id: "me", username: "vince.rehms", name: "Vince Rehms", bio: "Travel photographer in Bali.", about: "", links: [{ kind: "instagram", url: "https://instagram.com/vince" }], isPublic: true, theme: null }}
        />
      </Framed>
    ),
  },
  { name: "settings-account", title: "C15 Settings, account", render: () => <Framed title="Account"><AccountSettings email="vince@example.com" username="vince.rehms" /></Framed> },
  { name: "settings-privacy", title: "C16 Settings, privacy", render: () => <Framed title="Privacy"><PrivacySettings isPublic /></Framed> },
  { name: "settings-theme", title: "Settings, theme", render: () => <Framed title="Theme"><ThemeSettings stored={null} /></Framed> },
  {
    name: "confirm-delete", title: "C17 Delete confirmation (tap the button)",
    render: () => (
      <Framed title="Delete">
        <div className="me-pad">
          <ConfirmDelete label="Delete product" title="Delete Everyday Sling 6L?" message="It comes off Camera bag essentials, with your review and the recording. This cannot be undone." action={async () => { "use server"; return { error: "Nothing is deleted on this page." }; }} />
        </div>
      </Framed>
    ),
  },
  { name: "review-tidied", title: "C6 Review, tidied", render: () => <ReviewForm product={product} serverTranscribes={false} backHref="/dev/screens" demo={{ tidied: true, text: TIDIED }} /> },
];

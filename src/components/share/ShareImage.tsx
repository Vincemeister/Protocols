/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text -- drawn into a picture, never put on a page */
import type { CSSProperties, ReactNode } from "react";
import tokens from "../../../design-system/tokens.json";
import { initials, tone } from "@/components/ui/Avatar";
import { APP_NAME } from "@/lib/config";

// The share image: what a chat or a social app shows when someone pastes a
// link. 1200 x 630, seen at about half that size on a phone, so every size
// here is a design-system size doubled. Colours come from tokens.json; the
// drawing library knows no CSS variables, only flex boxes and plain values.

/** The light theme only: a preview cannot know the reader's theme, and most apps put it on white. */
const color = (name: string) => (tokens.color.tokens.find((t) => t.name === name)!.value as { light: string }).light;

const W = 1200, H = 630, EDGE = 64;
const GAP = 8; // between squares, as in the mark
const UI = "Outfit, Outfit Ext";
const WORDS = "Atkinson, Atkinson Ext";
const row: CSSProperties = { display: "flex", alignItems: "center" };
const column: CSSProperties = { display: "flex", flexDirection: "column" };
const between: CSSProperties = { ...column, gap: 36, width: "100%" };

export interface Person { name: string; username: string; avatar: string | null; /** A page Favolist put together, not claimed by its creator yet. */ curated?: boolean }
export type Shared =
  | { kind: "profile"; person: Person; facts: string; pictures: string[] }
  | { kind: "list"; person: Person; title: string; facts: string; pictures: string[] }
  | { kind: "product"; person: Person; title: string; quote: string; picture: string | null };

function Mark({ size }: { size: number }) {
  const u = size / 128, ink = color("mark-ink"), pink = color("accent-vivid");
  const sq = (x: number, y: number, s: number, fill: string) => <rect x={x} y={y} width={s} height={s} fill={fill} />;
  return (
    <svg width={128 * u} height={128 * u} viewBox="0 0 128 128">
      {sq(0, 0, 60, ink)}{sq(68, 0, 60, ink)}{sq(0, 68, 60, ink)}
      {sq(68, 68, 26, ink)}{sq(102, 68, 26, ink)}{sq(68, 102, 26, pink)}{sq(102, 102, 26, pink)}
    </svg>
  );
}

function Brand() {
  return (
    <div style={{ ...row, gap: 14 }}>
      <Mark size={40} />
      <div style={{ fontFamily: UI, fontWeight: 700, fontSize: 40, lineHeight: 1, letterSpacing: "-0.02em", color: color("ink") }}>{APP_NAME}</div>
    </div>
  );
}

const TONES = [["accent-soft", "accent"], ["success-soft", "success"], ["warning-soft", "warning"]];
function Face({ person, size }: { person: Person; size: number }) {
  const [ground, text] = TONES[tone(person.name) - 1];
  if (person.avatar) return <img src={person.avatar} width={size} height={size} style={{ borderRadius: size }} />;
  return (
    <div style={{ ...row, justifyContent: "center", width: size, height: size, borderRadius: size, flexShrink: 0, background: color(ground), color: color(text), fontFamily: UI, fontWeight: 600, fontSize: size * 0.4 }}>
      {initials(person.name)}
    </div>
  );
}

function By({ person, note }: { person: Person; note: string }) {
  return (
    <div style={{ ...row, gap: 20, width: "100%" }}>
      <Face person={person} size={72} />
      <div style={{ ...column, flex: 1, gap: 4 }}>
        <div style={{ fontFamily: UI, fontWeight: 600, fontSize: 30, lineHeight: 1.2, color: color("ink") }}>{person.name}</div>
        <div style={{ display: "block", lineClamp: 2, fontFamily: UI, fontSize: 26, lineHeight: 1.25, color: color("ink-muted") }}>{note}</div>
      </div>
    </div>
  );
}

const photo = (src: string, x: number, y: number, s: number) => <img key={`${x}-${y}`} src={src} width={s} height={s} style={{ position: "absolute", left: x, top: y }} />;

/** Squares in a square: the mark's own shape from seven pictures (three large, four small), 2 x 2 from four, else one. */
function Squares({ pictures, size }: { pictures: string[]; size: number }) {
  const big = (size - GAP) / 2, small = (big - GAP) / 2, b = big + GAP, s = b + small + GAP;
  const spots: [number, number, number][] = pictures.length >= 7
    ? [[0, 0, big], [b, 0, big], [0, b, big], [b, b, small], [s, b, small], [b, s, small], [s, s, small]]
    : pictures.length >= 4 ? [[0, 0, big], [b, 0, big], [0, b, big], [b, b, big]] : [[0, 0, size]];
  return <div style={{ display: "flex", position: "relative", width: size, height: size, background: color("line") }}>{spots.map(([x, y, w], i) => photo(pictures[i], x, y, w))}</div>;
}

/** With no pictures to show, the mark itself, very large. */
function BigMark({ size }: { size: number }) {
  return <div style={{ ...row, justifyContent: "center", width: size, height: size, background: color("surface-sunken") }}><Mark size={size * 0.5} /></div>;
}

const fit = (text: string, steps: [number, number][]) => (steps.find(([max]) => text.length <= max) ?? steps[steps.length - 1])[1];
const Title = ({ children, size, ink }: { children: string; size: number; ink: string }) => (
  <div style={{ display: "block", lineClamp: 3, fontFamily: UI, fontWeight: 700, fontSize: size, lineHeight: 1.08, letterSpacing: "-0.02em", color: ink }}>{children}</div>
);
const Quote = ({ children, size, ink }: { children: string; size: number; ink: string }) => (
  <div style={{ display: "block", fontFamily: WORDS, fontSize: size, lineHeight: 1.36, color: ink }}>{`“${children}”`}</div>
);
const Page = ({ children }: { children: ReactNode }) => (
  <div style={{ display: "flex", position: "relative", width: W, height: H, background: color("surface") }}>{children}</div>
);

/** Words on the left, the products as one square on the right. */
export function ShareImage({ page }: { page: Shared }) {
  const hasPicture = page.kind === "product" ? !!page.picture : true;
  const ink = color("ink");
  return (
    <Page>
      <div style={{ ...column, justifyContent: "space-between", width: hasPicture ? W - H : W, height: H, padding: `56px ${hasPicture ? 48 : EDGE}px 56px ${EDGE}px` }}>
        <Brand />
        {page.kind === "product" ? (
          <div style={between}>
            <Quote size={fit(page.quote, hasPicture ? [[70, 44], [110, 38], [170, 32]] : [[90, 60], [150, 50], [230, 42]])} ink={ink}>{page.quote}</Quote>
            <By person={page.person} note={`on ${page.title}`} />
          </div>
        ) : page.kind === "list" ? (
          <div style={between}>
            <Title size={fit(page.title, [[8, 88], [26, 72], [99, 56]])} ink={ink}>{page.title}</Title>
            <By person={page.person} note={page.facts} />
          </div>
        ) : (
          <div style={{ ...column, gap: 20 }}>
            <Face person={page.person} size={112} />
            <Title size={fit(page.person.name, [[14, 80], [26, 68], [99, 52]])} ink={ink}>{page.person.name}</Title>
            <div style={{ fontFamily: UI, fontSize: 30, lineHeight: 1.3, color: color("ink-muted") }}>{page.facts}</div>
            {/* Said here too: the picture travels without the page, and must not look like the creator's own. */}
            {page.person.curated ? <div style={{ fontFamily: UI, fontSize: 24, color: color("ink-muted") }}>{`Curated by ${APP_NAME}`}</div> : null}
          </div>
        )}
      </div>
      {page.kind === "product"
        ? page.picture ? <div style={{ display: "flex", width: H, height: H, borderLeft: `2px solid ${color("line")}` }}><img src={page.picture} width={H} height={H} /></div> : null
        : page.pictures.length ? <Squares pictures={page.pictures} size={H} /> : <BigMark size={H} />}
    </Page>
  );
}

/** The site itself: the landing page's headline and its mosaic of squares. */
export function SiteImage() {
  const big = (H - GAP) / 2, small = (big - GAP) / 2;
  const square = (size: number, fill: string) => <div style={{ width: size, height: size, background: color(fill) }} />;
  const line: CSSProperties = { display: "flex", gap: GAP };
  return (
    <Page>
      <div style={{ ...column, justifyContent: "space-between", width: W - H, height: H, padding: `56px 40px 56px ${EDGE}px` }}>
        <Brand />
        <div style={{ ...column, fontFamily: UI, fontWeight: 700, fontSize: 64, lineHeight: 1.08, letterSpacing: "-0.02em", color: color("ink") }}>
          <div>The products you actually use,</div>
          <div style={{ color: color("accent-vivid") }}>in your own words.</div>
        </div>
      </div>
      <div style={{ ...column, gap: GAP }}>
        <div style={line}>{square(big, "ink")}{square(big, "accent-soft")}</div>
        <div style={line}>
          {square(big, "ink")}
          <div style={{ ...column, gap: GAP }}>
            <div style={line}>{square(small, "ink")}{square(small, "ink")}</div>
            <div style={line}>{square(small, "accent-vivid")}{square(small, "accent-vivid")}</div>
          </div>
        </div>
      </div>
    </Page>
  );
}

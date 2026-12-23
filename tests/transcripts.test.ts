// The transcript reader: a file of pasted transcripts in, whole sources out.
// The words here are invented; the shape is what YouTube's panel copies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isTranscripts, readTranscripts } from "../src/lib/seed/transcripts.ts";

const FILE = `# Transcripts

## 14 March 2026 — Mira Makes — Everything on my bench — again

- **Link:** https://www.youtube.com/watch?v=abc_DEF-123
- **Chapter:** 0:00 Intro
- **Chapter:** 1:21 The wheel

Transcript
Intro
0:00
All right, so this is
0:03
3 seconds
the bench. [Music]
[Music]
The wheel
1:21
1 minute, 21 seconds
I've had this wheel for
1:24
nine years.

## 2 May 2025 — Mira Makes — Not pasted yet

- **Link:** https://www.youtube.com/watch?v=xyz

## 9 June 2025 — The Kiln Hour — Glazes

- **Kind:** podcast

Mira: I only use one glaze.

Guest: Really?
It has six
colours.

## Someday — Mira Makes — No date

Words.
`;

test("a pasted transcript keeps its words and loses the timestamps, filed by chapter", () => {
  const { transcripts } = readTranscripts(FILE);
  assert.deepEqual(transcripts[0], {
    show: "Mira Makes", title: "Everything on my bench — again", url: "https://www.youtube.com/watch?v=abc_DEF-123", kind: "web",
    externalId: "mira-makes-2026-03-14-everything-on-my-bench-again", published: "2026-03-14T12:00:00.000Z",
    sections: [
      { heading: "Intro", body: "All right, so this is the bench. [Music]", product: false },
      { heading: "The wheel", body: "I've had this wheel for nine years.", product: false },
    ],
  });
});

test("without timestamps, the paragraphs stay", () => {
  const episode = readTranscripts(FILE).transcripts[1];
  assert.equal(episode.kind, "podcast");
  assert.equal(episode.url, null);
  assert.deepEqual(episode.sections, [{ heading: "Transcript", body: "Mira: I only use one glaze.\n\nGuest: Really? It has six colours.", product: false }]);
});

test("a heading with nothing under it, or no date, is named and not guessed", () => {
  const { skipped } = readTranscripts(FILE);
  assert.equal(skipped.length, 2);
  assert.match(skipped[0], /Not pasted yet.*no transcript/);
  assert.match(skipped[1], /No date.*needs a date/);
});

test("a chapter's title said aloud is kept; an impossible date is refused", () => {
  const { transcripts } = readTranscripts("## 1 May 2026 — S — T\n- **Chapter:** 0:00 Recovery\n\n0:00\nRecovery\nmatters most\n0:04\nto me\n");
  assert.equal(transcripts[0].sections[0].body, "Recovery matters most to me");
  assert.equal(readTranscripts("## 31 February 2026 — S — T\n\nWords.\n").transcripts.length, 0);
});

test("the two kinds of file are told apart by their headings", () => {
  assert.equal(isTranscripts(FILE), true);
  assert.equal(isTranscripts("## Saturday, 10 January 2026, 9:05 AM WITA — 5-Bullet Friday — A rib\n"), false);
});

test("a conversation: a paragraph per turn, a section per ### heading", () => {
  const { transcripts } = readTranscripts(`## 9 June 2025 — The Kiln Hour — #12 Glazes

- **Kind:** podcast

Hello and welcome.

### 0:00 Tools

**Mira** (00:00:04): I only use one rib.

**Guest** (00:00:09): Really?

### 12:34 Kilns
0:01
It fires
0:04
evenly.
`);
  assert.deepEqual(transcripts[0].sections, [
    { heading: "Introduction", body: "Hello and welcome.", product: false },
    { heading: "0:00 Tools", body: "**Mira** (00:00:04): I only use one rib.\n\n**Guest** (00:00:09): Really?", product: false },
    { heading: "12:34 Kilns", body: "It fires evenly.", product: false },
  ]);
});

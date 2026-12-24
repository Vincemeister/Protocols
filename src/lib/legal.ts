import { APP_NAME } from "@/lib/config";

// A9 Legal: the Terms and the Privacy notice.
//
// DRAFTS, written 1 Dec 2026 from what the app actually does (see the notes
// beside each claim) and from the 2023 Favolist terms. They are not legal
// advice and nobody with legal training has read them. They stay off the
// live site until Vini has read them and both values below are filled in:
// while either is empty, /terms and /privacy answer "not found" and the
// landing page's footer does not link to them. Read the drafts at
// /dev/screens (Terms, Privacy).
//
// Choices in the text that are his to confirm: the governing law (Singapore,
// carried over from the 2023 terms), the minimum age (13), and 30 days'
// notice of changes (also from 2023).

/**
 * Who runs Favolist: the company named in both documents. Filled in on
 * 2 Dec 2026 from Vini's own records (ACRA business profile, 14 Jun 2023).
 * The company is dormant but still registered (Vini, 2 Dec 2026), and he
 * chose to keep it as the name for now.
 */
export const OPERATOR = "Favolist Pte. Ltd.";
/** Printed once after the name, in the Terms' first sentence and under Contact. */
const REGISTRATION = "a company registered in Singapore (UEN 202323329M)";
/**
 * Where questions and removal requests go. Vini's own address, for now
 * (his call, 2 Dec 2026): the 2023 address (at favolist.xyz) is on a domain
 * that is no longer ours. Swap in a Favolist address once there is a domain.
 * Left empty, the pages go back off the live site.
 */
export const CONTACT_EMAIL = "v.rehms@gmail.com";
/** Shown as "Last updated"; change it whenever the text changes. */
const UPDATED = "24 December 2026";

/** True once both values above are filled in: the pages go live and the footer links to them. */
export const legalReady = Boolean(OPERATOR && CONTACT_EMAIL);

/** A paragraph, or a list of points. */
export type LegalBlock = string | string[];
export interface LegalSection { heading: string; body: LegalBlock[] }
export interface LegalDoc { slug: "terms" | "privacy"; title: string; updated: string; intro: string[]; sections: LegalSection[] }

const operator = OPERATOR || "[who runs Favolist]";
const email = CONTACT_EMAIL || "[contact email]";

export const TERMS: LegalDoc = {
  slug: "terms",
  title: "Terms",
  updated: UPDATED,
  intro: [
    `${APP_NAME} is run by ${operator}${OPERATOR ? `, ${REGISTRATION}` : ""} ("we"). These terms are the agreement between you and us when you visit ${APP_NAME} or create a page on it. If you do not agree with them, please do not use ${APP_NAME}.`,
  ],
  sections: [
    {
      heading: "What Favolist is",
      body: [
        `${APP_NAME} is a place where a creator keeps the products they use, with their own review on each one, and shares that page. We do not sell the products, we do not ship them, and we are not a party to anything you buy after following a link from ${APP_NAME}.`,
      ],
    },
    {
      heading: "Your account",
      body: [
        "You sign in with a link sent to your email address, or with Google. There is no password. Keep access to that email account safe, because whoever can open it can sign in as you.",
        "You must be at least 13, and old enough to agree to these terms where you live. One person or one business per account; a username may not pretend to be someone you are not.",
      ],
    },
    {
      heading: "What you publish",
      body: [
        "Your lists, reviews, pictures, recordings and codes stay yours. By publishing them you give us permission to store them, show them on your page, in search and in the feeds of people who follow you, and to make the copies and resized versions needed to do that. The permission ends when you delete the content or your account.",
        "You are responsible for what you publish. In particular:",
        [
          "A review is your own experience of a product you have used, in your own words. No reviews written for you by a brand, and none of products you have not used.",
          "Upload only pictures you took or have the right to use. A picture fetched from the product's own page is used to show that product, as its seller intends.",
          "Nothing unlawful, hateful, harassing or deceptive, and nothing that infringes someone else's rights.",
        ],
      ],
    },
    {
      heading: "Codes, links and sponsors",
      body: [
        "A creator may earn a commission, a discount or another benefit when you use a code or follow a link on their page. Creators: if a brand pays you, gives you a product, or pays you a commission, say so wherever the law where you and your audience live requires it. Codes are provided by the creator and the brand; we cannot promise that a code still works.",
      ],
    },
    {
      heading: "Brands and product information",
      body: [
        `Product names, brand names and logos on ${APP_NAME} belong to their owners and are shown only to identify the product a creator is reviewing. Their presence does not mean the brand endorses ${APP_NAME} or the creator. If you own a brand or a picture and want it removed, write to ${email} and we will act on it.`,
      ],
    },
    {
      heading: "Removing content and closing accounts",
      body: [
        "You can delete any product, any list, or your whole account at any time in Settings; deleting your account removes your page and everything on it.",
        "We may remove content or suspend an account that breaks these terms or the law, or that puts other people or the service at risk. Where we reasonably can, we will tell you why.",
      ],
    },
    {
      heading: "The service as it is",
      body: [
        `${APP_NAME} is free for creators and is provided as it is. We work to keep it running and your content safe, but we do not promise it will always be available or free of errors. Reviews are the opinions of the creators who wrote them, not ours, and are not professional advice.`,
        "To the extent the law allows, we are not liable for indirect or consequential losses, or for losses arising from products bought after following a link, or from codes that do not work. Nothing in these terms limits any right you have that the law does not allow to be limited.",
      ],
    },
    {
      heading: "Changes",
      body: [
        "We may change these terms as the service grows. If a change matters, we will tell you by email or on the site at least 30 days before it takes effect. Using the service after that means you accept the new terms.",
      ],
    },
    {
      heading: "Law",
      body: ["These terms are governed by the laws of the Republic of Singapore."],
    },
    {
      heading: "Contact",
      body: [`Questions about these terms: ${email}.`],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  slug: "privacy",
  title: "Privacy",
  updated: UPDATED,
  intro: [
    `This notice says what ${APP_NAME}, run by ${operator}, knows about you and what we do with it. The short version: we keep what you give us to run your page, we show publicly only what you publish, we do not sell your data, and we show no ads.`,
  ],
  sections: [
    {
      heading: "What we keep",
      body: [
        // Each point below names where it lives in the code, so the text can be checked against the app when either changes.
        [
          "Your email address, to sign you in and to send the sign-in link. If you use Google, Google also tells us your name and profile picture.", // src/lib/auth/actions.ts
          "Your profile: username, name, picture, bio and the links you add.", // profiles
          "What you publish: lists, products, pictures, reviews and codes.", // lists, products, reviews, referral_codes
          "If you speak a review: the recording and its word-for-word transcript, kept with the review. They are not shown or played to anyone else.", // src/app/api/voice, reviews.audio_url, reviews.raw_transcript
          "What you do with other creators' pages: who you follow, and what you like and save.", // follows, likes, saves
          "If you claim a page we curated, or ask for changes to one: the email address and message you give us, kept with the request so we can answer it and keep to it.", // page_requests
          "The technical records any website keeps for a short time, such as the address your request came from, held by the companies that host the service.",
        ],
      ],
    },
    {
      heading: "What is public",
      body: [
        "Your page is public: your username, name, picture, bio, links, public lists, and every product that has a published review, with that review and any code. Follower and like counts are public too.",
        "Not public: your email address, drafts, lists you keep private, your recordings and transcripts, what you have saved, and your notifications. You can hide your whole page from everyone under Settings, Privacy.", // privacy switch: profiles.is_public
      ],
    },
    {
      heading: "What we use it for",
      body: [
        "To run the service: show your page, sign you in, build your feed, tell you when someone follows you or saves your product, and keep the service secure. We do not sell your data, we do not use it for advertising, and we do not use advertising or tracking cookies.",
      ],
    },
    {
      heading: "Cookies",
      body: [
        "Two kinds, both needed for the site to work: the ones that keep you signed in, and one that remembers whether you chose the light or the dark theme.", // Supabase session cookies; fv-theme (src/lib/theme.ts)
      ],
    },
    {
      heading: "Who helps us run it",
      body: [
        "We use other companies to run the service, and they handle data only to do that:",
        [
          "Supabase stores the database, the pictures and the recordings, in Singapore, and sends the sign-in emails.", // project region: Singapore
          "Vercel hosts the website.",
          "OpenAI turns a spoken review into text; the recording is sent to it for that purpose. While you speak, your browser's own speech service may also be listening to show the words live.", // src/lib/voice/transcribe.ts (when OPENAI_API_KEY is set); the browser's SpeechRecognition otherwise and for live words
          "A product data service (through RapidAPI) receives the address of a product page you paste from some marketplaces, so its name and pictures can be fetched. It is told nothing about you.", // src/lib/scrape/services.ts
          "Google, only if you choose to sign in with Google.",
        ],
        "Some of these companies are outside the country you live in.",
      ],
    },
    {
      heading: "How long we keep it",
      body: [
        "For as long as you have an account. Delete a product or a list and it is gone, with its pictures and any recording. Delete your account (Settings, Account) and your profile, lists, products, reviews, pictures, recordings, follows and saves are removed, along with your sign-in.", // src/lib/me/actions.ts deleteAccount → delete_my_account()
      ],
    },
    {
      heading: "Your choices",
      body: [
        `You can see and change your profile and everything you published in the app, and delete any of it. For a copy of your data, or for anything you cannot do yourself, write to ${email}. Depending on where you live, the law may give you further rights over your data, such as objecting to a use or complaining to a data protection authority; we will honour them.`,
      ],
    },
    {
      heading: "Children",
      body: [`${APP_NAME} is not for children under 13, and we do not knowingly keep data about them.`],
    },
    {
      heading: "Changes",
      body: ["If this notice changes in a way that matters, we will say so by email or on the site before the change takes effect."],
    },
    {
      heading: "Contact",
      body: [`${operator}${OPERATOR ? `, ${REGISTRATION}` : ""} · ${email}`],
    },
  ],
};

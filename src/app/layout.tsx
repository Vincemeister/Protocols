import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { APP_NAME } from "@/lib/config";
import { DESCRIPTION, TAGLINE, robotsFor } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { productViewInitScript } from "@/lib/product-view";
import { themeInitScript } from "@/lib/theme";
import "@/styles/tokens.css";
import "../../design-system/components/bundle.css";
import "@/styles/app.css";

// Outfit, self-hosted from the @fontsource package (the same files Google
// Fonts serves), so builds never depend on reaching fonts.googleapis.com.
const outfit = localFont({
  variable: "--font-outfit",
  display: "swap",
  src: [
    {
      path: "../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
});

// Atkinson Hyperlegible Next, for the creator's own words only: the text of
// a review on the product page and on cards (see .review-text in frame.css).
// Outfit stays the voice of everything the app says. Chosen by Vince on 16 Dec
// over Source Serif 4, Fraunces and Literata: a sans drawn for legibility, so
// reviews read easily and still sit with Outfit. Self-hosted for the same
// reason as Outfit; its italic is loaded too, as reviews keep the creator's italics.
const reading = localFont({
  variable: "--font-reading",
  display: "swap",
  src: [
    { path: "../../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2", weight: "200 800", style: "normal" },
    { path: "../../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-italic.woff2", weight: "200 800", style: "italic" },
  ],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${APP_NAME}: ${TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: DESCRIPTION,
  openGraph: { siteName: APP_NAME, type: "website", title: `${APP_NAME}: ${TAGLINE}`, description: DESCRIPTION },
  // The large picture in a post; the picture itself is the page's opengraph-image.
  twitter: { card: "summary_large_image" },
  robots: robotsFor(false),
  icons: { icon: "/brand/favicon-128.png", apple: "/brand/app-icon-180.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#150508" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The inline script sets data-theme (and data-products) before paint, so the attribute
    // differs from what the server sent: suppressHydrationWarning covers it.
    <html lang="en" className={`${outfit.variable} ${reading.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript + productViewInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

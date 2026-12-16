import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { APP_NAME } from "@/lib/config";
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

// Fraunces, for the creator's own words only: the text of a review on the
// product page and on cards (see .review-text in frame.css). Outfit stays the
// voice of everything the app says. Fraunces is a soft, rounded serif that
// echoes Outfit's curves; the "full" files carry its SOFT axis, set in CSS.
// Self-hosted for the same reason as Outfit. Its italic is loaded too:
// reviews keep the creator's italics.
const reading = localFont({
  variable: "--font-reading",
  display: "swap",
  src: [
    { path: "../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2", weight: "100 900", style: "normal" },
    { path: "../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-italic.woff2", weight: "100 900", style: "italic" },
  ],
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "The products people actually use, reviewed in their own words.",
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

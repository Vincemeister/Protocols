import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/config";

// The web app manifest (served at /manifest.webmanifest; Next links it from
// every page). It does two things:
//
// 1. Makes Favolist installable: "Add to Home screen" gives it its own icon
//    and opens it without the browser's bars.
// 2. Puts Favolist in the phone's share sheet once installed (`share_target`).
//    Sharing a product page from a shop's app or the browser opens
//    /create?url=…, which fetches the link at once: the paste-a-link step is
//    skipped. Android only for now; iOS does not let installed sites receive
//    shares.
//
// The icons are drawn from the mark by scripts/build-app-icons.mjs.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: "The products people actually use, reviewed in their own words.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // The light theme's surface; the app itself still follows the device's theme once open.
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/brand/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Some apps share a link as `url`, others put it inside `text`; /create reads both.
    share_target: { action: "/create", method: "GET", params: { title: "title", text: "text", url: "url" } },
    shortcuts: [{ name: "Add a product", url: "/create" }],
  };
}

import { SIZE, TYPE } from "@/lib/share/draw";
import { siteImage } from "@/lib/share/pages";

// The picture a chat or a social app shows for a link to any page without one of its own.
export const alt = "Favolist: the products you actually use, in your own words";
export const size = SIZE;
export const contentType = TYPE;

export default function Image() {
  return siteImage();
}

import { SIZE, TYPE } from "@/lib/share/draw";
import { profileImage } from "@/lib/share/pages";

export const alt = "The creator's name beside pictures of the products they recommend";
export const size = SIZE;
export const contentType = TYPE;

export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  return profileImage((await params).username);
}

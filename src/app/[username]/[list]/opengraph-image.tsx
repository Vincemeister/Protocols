import { SIZE, TYPE } from "@/lib/share/draw";
import { listImage } from "@/lib/share/pages";

export const alt = "The list's name beside pictures of the products in it";
export const size = SIZE;
export const contentType = TYPE;

export default async function Image({ params }: { params: Promise<{ username: string; list: string }> }) {
  const { username, list } = await params;
  return listImage(username, list);
}

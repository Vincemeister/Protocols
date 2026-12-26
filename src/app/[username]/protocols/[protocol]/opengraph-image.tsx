import { SIZE, TYPE } from "@/lib/share/draw";
import { protocolImage } from "@/lib/share/pages";

export const alt = "The protocol's name beside pictures of the products in it";
export const size = SIZE;
export const contentType = TYPE;

export default async function Image({ params }: { params: Promise<{ username: string; protocol: string }> }) {
  const { username, protocol } = await params;
  return protocolImage(username, protocol);
}

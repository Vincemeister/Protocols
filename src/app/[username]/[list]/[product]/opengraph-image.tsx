import { SIZE, TYPE } from "@/lib/share/draw";
import { productImage } from "@/lib/share/pages";

export const alt = "The creator's own words about the product, beside its picture";
export const size = SIZE;
export const contentType = TYPE;

export default async function Image({ params }: { params: Promise<{ username: string; list: string; product: string }> }) {
  const { username, list, product } = await params;
  return productImage(username, list, product);
}

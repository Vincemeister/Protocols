import "server-only";
import { getExample, getMostMixed } from "./discover";
import { getFaces, getStartingLists } from "./public";

/** What a visitor finds on the front page (A8): the creators, what they agree on, lists to start with, and one real review. */
export async function getFrontPage() {
  const [creators, most, lists, example] = await Promise.all([getFaces(), getMostMixed(8), getStartingLists(8), getExample()]);
  return { creators, most, lists, example };
}

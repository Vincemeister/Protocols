// Where the Back arrow goes. Pure, so it can be tested without a browser.
//
// The arrow used to lead one level up whatever came before: from the home feed
// to a product and "back" to the product's list, a page the visitor had never
// seen, their place in the feed gone. Now it returns to the page they came
// from, as the phone's own back gesture does. The level above stays as the
// link's address, for whoever arrives straight on the page, and on the page
// itself as a link (the title, "In Food & drink").

/** Screens one passes through to do something: going "back" into a finished form would be a loop. */
const PASSING = /^\/(create|lists|welcome|sign-in|auth|claim|requests)(\/|$)/;
/** Tabs with an address each are one screen: Back leaves it, and does not step through the tabs. */
const TABBED = ["/most-recommended", "/follows"];

const screenOf = (path: string) => TABBED.find((t) => path === t || path.startsWith(`${t}/`)) ?? path;

/**
 * How many steps back in the history the nearest page to return to is, or null
 * when there is none. `paths` are the addresses visited on this site in this
 * tab, oldest first; `at` is where in them the visitor is now.
 */
export function stepsBack(paths: (string | null)[], at: number): number | null {
  const here = paths[at];
  for (let i = at - 1; i >= 0; i--) {
    const path = paths[i];
    if (!path || PASSING.test(path) || (here && screenOf(path) === screenOf(here))) continue;
    return at - i;
  }
  return null;
}

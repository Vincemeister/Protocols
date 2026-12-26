// Profile photos of curated creators, and whose they are.
//
// A curated creator never gave us a photo, so theirs is one its photographer
// lets anyone use: a Creative Commons licence, or the public domain. Most of
// those licences ask for the same things wherever the photo appears: name the
// photographer, link the photo and the licence, and say if it was changed.
// The profile page does that under the name, from this list.
//
// The files are in public/people/, cropped square. A profile shows one by
// having its address ("/people/tim-ferriss.jpg") as avatar_url. The credit is
// found by that address, so when a creator claims the page and puts up a photo
// of their own, the credit goes with the old one.
//
// Adding one: read the photo's page, not just its licence tag. "Own work" by
// someone who plainly did not take it, or a one-photo account, is no licence.
// NonCommercial and NoDerivatives licences are out: Favolist is a product, and
// the photo is cropped.

const LICENCES = {
  "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
  "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/",
  "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "public domain": "https://creativecommons.org/publicdomain/mark/1.0/",
} as const;

export interface PhotoCredit { author: string; source: string; licence: string; licenceUrl: string }

const photo = (author: string, file: string, licence: keyof typeof LICENCES): PhotoCredit => ({
  author, licence, licenceUrl: LICENCES[licence],
  source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`,
});

/**
 * A still from a video its own channel filmed and put under YouTube's Creative
 * Commons licence (CC BY 3.0; the video's description says so). The source
 * leads to the second it was taken from. Never from a re-upload.
 */
const still = (channel: string, video: string, second: number): PhotoCredit => ({
  author: channel, licence: "CC BY 3.0", licenceUrl: LICENCES["CC BY 3.0"],
  source: `https://www.youtube.com/watch?v=${video}&t=${second}s`,
});

export const PEOPLE_PHOTOS: Record<string, PhotoCredit> = {
  // Released by Tim Ferriss's side; permission on file with Wikimedia (ticket 2024102110010555).
  "/people/tim-ferriss.jpg": photo("Todd White", "Tim Ferriss.jpg", "CC BY-SA 4.0"),
  "/people/andrew-huberman.jpg": photo("Steve Jurvetson", "Andrew Huberman Reunion.jpg", "CC BY 2.0"),
  // Released by himself (ticket 2021120710009238).
  "/people/marques-brownlee.jpg": photo("Marques Brownlee", "Marques Brownlee cropped.jpg", "CC BY-SA 4.0"),
  "/people/joe-rogan.jpg": photo("The White House", "P20260418DT-0015 President Donald J. Trump holds a press conference after signing an Executive Order accelerating medical treatments for serious mental illness.jpg", "public domain"),
  // From his own Flickr account.
  "/people/lex-fridman.jpg": photo("Lex Fridman", "Lex Fridman teaching at MIT in 2018.png", "CC0"),
  "/people/peter-attia.jpg": photo("Jop van Velthuis", "Peter Attia in 2025.jpg", "CC BY-SA 4.0"),
  "/people/tom-bilyeu.jpg": photo("Cjcaprio", "Tom Bilyeu.jpg", "CC BY-SA 4.0"),
  // Permission on file with Wikimedia (ticket 2015101210026788).
  "/people/bryan-johnson.jpg": photo("OS Fund", "Bryan Johnson 2015.jpg", "CC BY 3.0"),
  "/people/naval-ravikant.jpg": photo("Edmund Hillary Fellowship", "Naval2019.png", "CC BY 3.0"),
  "/people/kevin-rose.jpg": photo("TechCrunch", "Kevin Rose 2025.jpg", "CC BY 4.0"),
  "/people/rich-roll.jpg": photo("Compassion Over Killing", "Rich Roll at DC VegFest (cropped).jpg", "CC BY 2.0"),
  // Not the Flickr account in his name ("Images free to use online"): Wikimedia
  // deleted a photo from it on 11 Aug 2026 as another photographer's.
  "/people/steven-bartlett.jpg": still("World Economic Forum", "47vkf49s41E", 2508),
  "/people/chris-williamson.jpg": still("Mind Pump Show", "FTfTOehle9o", 4960),
  "/people/ali-abdaal.jpg": still("Kharma Medic", "V1lKBXnGIy0", 29),
};

/** The credit a profile photo needs, if it is one of these. */
export const creditOf = (avatar?: string | null): PhotoCredit | undefined => (avatar ? PEOPLE_PHOTOS[avatar] : undefined);

// The database stops a question after three seconds. That happens when it is
// busy (a picture run, or the curation screens comparing texts), and the same
// question takes a quarter of a second moments later. A build asks a few
// hundred and used to fail on the first one stopped, so a read gets two more
// tries. Writes and function calls (POST) are never repeated.

/** How long to wait before the second and the third try, in milliseconds. */
const PAUSES = [1000, 4000];

export function patientFetch(ask: typeof fetch = fetch, pauses = PAUSES): typeof fetch {
  return async (input, init) => {
    const read = (init?.method ?? "GET").toUpperCase() === "GET";
    for (const pause of read ? pauses : []) {
      const answer = await ask(input, init).catch(() => null);
      if (answer && answer.status < 500) return answer;
      await new Promise((go) => setTimeout(go, pause));
    }
    return ask(input, init);
  };
}

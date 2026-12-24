// The database answers at most 1,000 rows to one question and says nothing
// about the rest, so a longer table is read a page at a time. The query must
// be ordered by something unique, or rows could repeat or go missing between
// pages. Pure, so it can be tested.

interface Answer<T> { data: T[] | null; error: { message: string } | null }

export const PAGE_ROWS = 1000;

/** `atOnce`: how many pages to ask for together, for a table known to be longer than one. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<Answer<T>>, atOnce = 1): Promise<{ data: T[]; error: Answer<T>["error"] }> {
  const rows: T[] = [];
  for (let from = 0; ; from += atOnce * PAGE_ROWS) {
    const starts = Array.from({ length: atOnce }, (_, i) => from + i * PAGE_ROWS);
    for (const { data, error } of await Promise.all(starts.map((s) => page(s, s + PAGE_ROWS - 1)))) {
      if (error) return { data: rows, error };
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < PAGE_ROWS) return { data: rows, error: null };
    }
  }
}

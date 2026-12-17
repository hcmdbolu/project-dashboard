// Zero-overhead paginated Supabase PostgREST fetcher preventing silent 1,000-row truncation at scale
const DEFAULT_PAGE_SIZE = 1000;
const MAX_SAFE_ROWS = 50_000;

interface RangeQueryResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

/**
 * Fetches all rows for a Supabase query cleanly.
 * - Under 1,000 rows: executes a single HTTP request (zero overhead vs direct `.select()`).
 * - Above 1,000 rows: seamlessly pages `.range(from, to)` until complete (up to 50,000 rows)
 *   so KPIs, budgets, and scorecards never suffer PostgREST's default 1,000-row silent cutoff.
 */
export async function fetchAllRows<T>(
  runPage: (from: number, to: number) => PromiseLike<RangeQueryResult>,
  pageSize = DEFAULT_PAGE_SIZE
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  let offset = 0;

  while (offset < MAX_SAFE_ROWS) {
    const { data, error } = await runPage(offset, offset + pageSize - 1);
    if (error) {
      return { data: rows, error };
    }
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return { data: rows, error: null };
}

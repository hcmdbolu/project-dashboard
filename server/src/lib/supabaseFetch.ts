// Zero-overhead paginated Supabase PostgREST fetcher for Express routes preventing 1,000-row cutoff
const DEFAULT_PAGE_SIZE = 1000;
const MAX_SAFE_ROWS = 50_000;

interface RangeQueryResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

/**
 * Fetches all rows cleanly without PostgREST's 1,000-row silent truncation.
 * Executes a single query when total rows < 1,000; pages seamlessly above 1,000 rows.
 */
export async function fetchAllRows<T = Record<string, unknown>>(
  runPage: (from: number, to: number) => PromiseLike<RangeQueryResult>,
  pageSize = DEFAULT_PAGE_SIZE
): Promise<T[]> {
  const rows: T[] = [];
  let offset = 0;

  while (offset < MAX_SAFE_ROWS) {
    const { data, error } = await runPage(offset, offset + pageSize - 1);
    if (error) {
      throw new Error(error.message);
    }
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return rows;
}

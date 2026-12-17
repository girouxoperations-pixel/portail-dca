/**
 * Supabase (PostgREST) returns at most 1000 rows per request.
 * fetchAll pages through a query until every row is loaded.
 *
 * Usage:
 *   const rows = await fetchAll((from, to) =>
 *     db.from('cash_entries').select('*').order('entry_date', { ascending: false }).order('id').range(from, to))
 *
 * Give the query a stable order (add .order('id') last) so pages never overlap or skip rows.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1)
    if (error) throw new Error(error.message)
    const chunk = data ?? []
    rows.push(...chunk)
    if (chunk.length < pageSize) break
  }
  return rows
}

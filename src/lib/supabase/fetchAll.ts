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

type PageResult = { data: unknown[] | null; error: { message: string } | null }
type Pageable = PromiseLike<PageResult> & {
  range: (from: number, to: number) => unknown
  order: (column: string, options?: { ascending?: boolean }) => unknown
}

/**
 * Drop-in wrapper for a list query that may pass 1000 rows:
 *   const { data } = await allRows(db.from('cash_entries').select('*').order('entry_date'))
 * Same { data, error } shape as the query itself, but every page is loaded.
 * Adds a final order on id so pages never overlap or skip rows.
 */
export async function allRows<Q extends Pageable>(query: Q, pageSize = 1000): Promise<Awaited<Q>> {
  query.order('id')
  const rows: unknown[] = []
  for (let from = 0; ; from += pageSize) {
    query.range(from, from + pageSize - 1)
    const res = await query
    if (res.error) return res as Awaited<Q>
    const chunk = res.data ?? []
    rows.push(...chunk)
    if (chunk.length < pageSize) return { ...(res as object), data: rows } as Awaited<Q>
  }
}

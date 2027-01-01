/**
 * Lit toutes les lignes d'une requête. PostgREST en renvoie au plus 1 000 sans le signaler (`max_rows`).
 * `page(from, to)` construit la requête d'une tranche ; elle doit être triée de façon stable.
 * @returns {Promise<{ data: any[] | null, error: object | null }>} même forme qu'une réponse Supabase.
 */
export async function fetchAll(page, { size = 500 } = {}) {
  const rows = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) return { data: null, error }
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < size) return { data: rows, error: null }
  }
}

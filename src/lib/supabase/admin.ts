import { createClient } from '@supabase/supabase-js'

/**
 * Personne connectée qui fait la requête, lue dans le cookie de session (sans appel réseau).
 * Sert seulement à signer le journal des activités : la base la note comme « acteur ».
 * Retourne null hors d'une requête (cron, script) ou si personne n'est connecté.
 */
async function acteurCourant(): Promise<string | null> {
  try {
    const { cookies } = await import('next/headers')
    const tous = (await cookies()).getAll().filter(c => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    if (!tous.length) return null
    const brut = tous
      .sort((a, b) => Number(a.name.split('.').pop()) - Number(b.name.split('.').pop()))
      .map(c => c.value).join('')
    const json = brut.startsWith('base64-') ? Buffer.from(brut.slice(7), 'base64').toString('utf8') : brut
    const token = JSON.parse(json)?.access_token as string | undefined
    if (!token) return null
    const sub = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))?.sub
    return typeof sub === 'string' && /^[0-9a-f-]{36}$/.test(sub) ? sub : null
  } catch {
    return null
  }
}

/**
 * Client Supabase avec la service role key — contourne la RLS.
 * À utiliser UNIQUEMENT dans des Server Components / Route Handlers.
 * Ne jamais exposer côté client.
 * Chaque requête porte l'en-tête x-acteur pour que le journal des activités sache qui a agi.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const acteur = await acteurCourant()
          if (!acteur) return fetch(input, init)
          const headers = new Headers(init?.headers)
          headers.set('x-acteur', acteur)
          return fetch(input, { ...init, headers })
        },
      },
    }
  )
}

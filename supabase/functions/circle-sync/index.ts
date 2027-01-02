// Synchro des membres Circle (dernière connexion, publications, commentaires) vers circle_membres.
// Jeton Circle : secret CIRCLE_API_TOKEN (Circle → Paramètres → Développeurs → Jetons, type « Admin V2 »).
// GET ?key=...   -> synchro complète (toutes les pages)
// Appelée toutes les heures par pg_cron (tâche « circle-sync »).
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "Cs5c9634dab39ebc9bc80eb7f65385";
const API = "https://app.circle.so/api/admin/v2";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const attendre = (ms: number) => new Promise(r => setTimeout(r, ms));

async function page(n: number): Promise<any> {
  const jeton = Deno.env.get("CIRCLE_API_TOKEN");
  if (!jeton) throw new Error("secret CIRCLE_API_TOKEN manquant");
  for (let essai = 0; essai < 4; essai++) {
    const r = await fetch(`${API}/community_members?per_page=100&page=${n}&status=all`, { headers: { Authorization: `Bearer ${jeton}`, Accept: "application/json" } });
    if (r.status === 429) { await attendre(2000 * (essai + 1)); continue; }
    if (!r.ok) throw new Error(`Circle ${r.status} : ${(await r.text()).slice(0, 200)}`);
    return await r.json();
  }
  throw new Error("Circle : trop de demandes (429)");
}

Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("key") !== CLE) return rep({ erreur: "accès refusé" }, 401);
  try {
    let n = 1, total = 0;
    while (n <= 60) {
      const p = await page(n);
      const lignes = ((p?.records ?? []) as any[]).map(m => ({
        id: m.id,
        email: m.email ?? null,
        nom: m.name ?? [m.first_name, m.last_name].filter(Boolean).join(" "),
        derniere_connexion: m.last_seen_at ?? null,
        membre_depuis: m.created_at ?? null,
        profil_confirme: !!m.profile_confirmed_at,
        actif: m.active !== false,
        publications: m.posts_count ?? 0,
        commentaires: m.comments_count ?? 0,
        synchro_le: new Date().toISOString(),
      }));
      if (lignes.length) {
        const { error } = await sb.from("circle_membres").upsert(lignes, { onConflict: "id" });
        if (error) throw new Error(error.message);
      }
      total += lignes.length;
      if (!p?.has_next_page) break;
      n++;
    }
    return rep({ ok: true, membres: total, pages: n });
  } catch (e) {
    return rep({ ok: false, erreur: String((e as Error).message ?? e) }, 500);
  }
});

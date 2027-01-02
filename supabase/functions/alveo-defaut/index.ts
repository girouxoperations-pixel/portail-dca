// Réception des prélèvements Alveo refusés -> dossier de suivi (onglet Alveo › Paiements sautés).
// Appelée par Make (scénario « Paiements-Principal », branche « Prélèvement refusé »).
// POST ?key=...  JSON { payeur, montant, reference, courriel_envoye, courriel, prenom }
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "Av-7czQIbZWss_TRknDFogmqneV2BSdWmAN";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

function nombre(v: unknown): number | null {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/[^0-9,.\-]/g, "").replace(",", ".");
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}
function vrai(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  return ["true", "1", "oui", "yes"].includes(String(v ?? "").trim().toLowerCase());
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("key") !== CLE) return rep({ ok: false, erreur: "clé invalide" }, 401);
  if (req.method !== "POST") return rep({ ok: false, erreur: "POST seulement" }, 405);

  let corps: Record<string, unknown> = {};
  try { corps = await req.json(); } catch { return rep({ ok: false, erreur: "JSON invalide" }, 400); }

  const payeur = String(corps.payeur ?? "").trim();
  if (!payeur) return rep({ ok: false, erreur: "payeur manquant" }, 400);
  const courriel = String(corps.courriel ?? "").trim() || null;

  const { data, error } = await sb.rpc("enregistrer_defaut_alveo", {
    p_payeur: payeur,
    p_montant: nombre(corps.montant),
    p_reference: String(corps.reference ?? "").trim() || null,
    p_courriel_envoye: vrai(corps.courriel_envoye),
    p_courriel: courriel,
    p_prenom: String(corps.prenom ?? "").trim() || null,
  });
  if (error) return rep({ ok: false, erreur: error.message }, 500);
  return rep(data);
});

// Réponse d'une élève reçue dans info@shecloses.ca -> son dossier Alveo passe « En discussion » et les courriels automatiques s'arrêtent.
// Appelée par Make « Portail — Réponses Alveo » pour chaque courriel reçu.
// POST ?key=...  JSON { de, sujet, recu }
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "Ap-BeU9AQDnHDrKo6tqwz9yheisPeQEs24i";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("key") !== CLE) return rep({ ok: false, erreur: "clé invalide" }, 401);
  let c: Record<string, unknown> = {};
  try { c = await req.json(); } catch { return rep({ ok: false, erreur: "JSON invalide" }, 400); }
  const de = String(c.de ?? "").trim().toLowerCase();
  if (!de.includes("@")) return rep({ ok: true, dossier: null });
  const recu = new Date(String(c.recu ?? ""));
  const { data, error } = await sb.rpc("marquer_reponse_alveo", {
    p_courriel: de,
    p_sujet: String(c.sujet ?? ""),
    p_recu: isNaN(recu.getTime()) ? new Date().toISOString() : recu.toISOString(),
  });
  if (error) return rep({ ok: false, erreur: error.message }, 500);
  return rep(data);
});

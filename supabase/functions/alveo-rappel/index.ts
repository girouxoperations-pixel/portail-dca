// Rappel du matin des paiements Alveo sautés (appelé chaque jour à 9 h par Make « Portail — Rappel Alveo du matin »).
// GET ?key=...  -> { envoyer: boolean, n, texte }   (envoyer = false quand rien n'est dû : aucun message)
// Mêmes règles que src/lib/alveoDefauts.ts (relance 3 j, suspension 7 j, collection 30 j).
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "Ar-YBgb5LkszEEBx3p8LoP17dfYVn38WbjJ";
const PORTAIL = "https://portail-dca.vercel.app";
const JACINTHE = "U081J3DQ38A";
const JOUR = 86_400_000, RELANCE_J = 3, SUSPENSION_J = 7, COLLECTION_J = 30;

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const argent = (n: number) => new Intl.NumberFormat("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + " $";

type D = { id: string; client_name: string; etape: string; montant_du: number; ouvert_le: string; derniere_action: string; entente_le: string | null };

function prochaine(d: D, t: number): { quoi: string; echeance: number } | null {
  const ouvert = new Date(d.ouvert_le).getTime(), dernier = new Date(d.derniere_action).getTime();
  switch (d.etape) {
    case "avisee": return { quoi: "relancer", echeance: dernier + RELANCE_J * JOUR };
    case "relancee": return t >= ouvert + SUSPENSION_J * JOUR
      ? { quoi: "suspendre l'accès", echeance: ouvert + SUSPENSION_J * JOUR }
      : { quoi: "obtenir une date de régularisation", echeance: ouvert + SUSPENSION_J * JOUR };
    case "discussion": return { quoi: "elle a répondu : obtenir une date de régularisation", echeance: dernier + RELANCE_J * JOUR };
    case "entente": return { quoi: "confirmer avec Alveo que c'est réglé", echeance: d.entente_le ? new Date(d.entente_le + "T23:59:00").getTime() : dernier + RELANCE_J * JOUR };
    case "suspendu": return t >= ouvert + COLLECTION_J * JOUR
      ? { quoi: "envoyer en collection", echeance: ouvert + COLLECTION_J * JOUR }
      : { quoi: "attendre la régularisation", echeance: ouvert + COLLECTION_J * JOUR };
    default: return null;
  }
}

Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("key") !== CLE) return rep({ ok: false, erreur: "clé invalide" }, 401);
  const { data, error } = await sb.from("alveo_dossiers")
    .select("id, client_name, etape, montant_du, ouvert_le, derniere_action, entente_le").not("etape", "in", "(regle,ferme)");
  if (error) return rep({ ok: false, erreur: error.message }, 500);
  const t = Date.now();
  const dus = ((data ?? []) as D[])
    .map(d => ({ d, p: prochaine(d, t) }))
    .filter(x => x.p && x.p.echeance <= t)
    .sort((a, b) => a.p!.echeance - b.p!.echeance);
  if (!dus.length) return rep({ ok: true, envoyer: false, n: 0, texte: "" });
  const lignes = dus.map(({ d, p }) => {
    const jour = Math.floor((t - new Date(d.ouvert_le).getTime()) / JOUR);
    return `• *${d.client_name}* : ${p!.quoi} (jour ${jour}) · ${argent(Number(d.montant_du))} <${PORTAIL}/paiements-sautes?d=${d.id}|Ouvrir>${["avisee", "relancee", "suspendu"].includes(d.etape) ? ` · <${PORTAIL}/paiements-sautes?d=${d.id}&action=repondu|Elle a répondu>` : ""}`;
  });
  const texte = `<@${JACINTHE}> ${dus.length} dossier${dus.length > 1 ? "s" : ""} Alveo à traiter aujourd'hui :\n${lignes.join("\n")}`;
  return rep({ ok: true, envoyer: true, n: dus.length, texte });
});

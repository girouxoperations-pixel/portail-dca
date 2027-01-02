// Rappel du matin des paiements Alveo sautés (appelé chaque jour à 9 h par Make « Portail — Rappel Alveo du matin »).
// GET ?key=...  -> { envoyer: boolean, n, texte }   (envoyer = false quand rien n'est dû : aucun message)
// Règles : regles.ts (copie de src/lib/alveoDefauts.ts du portail). Seules les actions humaines sont listées ;
// les courriels automatiques de la séquence n'y apparaissent pas.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { aTraiter, jours } from "./regles.ts";

const CLE = "Ar-YBgb5LkszEEBx3p8LoP17dfYVn38WbjJ";
const PORTAIL = "https://portail-dca.vercel.app";
const JACINTHE = "U081J3DQ38A";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const argent = (n: number) => new Intl.NumberFormat("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + " $";
const ACTION_LIEN: Record<string, string> = { capital: "capital", pourcentage: "pourcentage", acces_retire: "acces_retire", entente: "entente", regle: "regle" };

Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("key") !== CLE) return rep({ ok: false, erreur: "clé invalide" }, 401);
  const { data, error } = await sb.from("alveo_dossiers").select("*").not("etape", "in", "(regle,ferme)");
  if (error) return rep({ ok: false, erreur: error.message }, 500);
  const t = Date.now();
  const dus = aTraiter(((data ?? []) as any[]).filter(d => !d.test && !String(d.client_name).startsWith("ZZ Test")), t)
    .sort((a, b) => a.p!.echeance - b.p!.echeance);
  if (!dus.length) return rep({ ok: true, envoyer: false, n: 0, texte: "" });
  const lignes = dus.map(({ d, p }) => {
    const act = ACTION_LIEN[p!.type];
    const repondu = ["avisee", "relancee", "recouvrement", "mise_en_demeure"].includes(d.etape)
      ? ` · <${PORTAIL}/paiements-sautes?d=${d.id}&action=repondu|Elle a répondu>` : "";
    return `• *${d.client_name}* : ${p!.action.charAt(0).toLowerCase() + p!.action.slice(1)} (jour ${jours(d.ouvert_le, t)}) · ${argent(Number(d.montant_du))} <${PORTAIL}/paiements-sautes?d=${d.id}${act ? `&action=${act}` : ""}|Ouvrir>${repondu}`;
  });
  const texte = `<@${JACINTHE}> ${dus.length} dossier${dus.length > 1 ? "s" : ""} Alveo à traiter aujourd'hui :\n${lignes.join("\n")}`;
  return rep({ ok: true, envoyer: true, n: dus.length, texte });
});

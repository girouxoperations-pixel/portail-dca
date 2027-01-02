// Résumé du matin des clientes à risque, envoyé dans Slack #clientes-a-risques (via Make).
// Chaque heure (pg_cron « risque-resume ») : si on est entre 8 h et 9 h au Québec et que le résumé du jour n'est pas parti,
// on prend la photo du jour, on la compare à celle de la veille et on envoie les clientes devenues « À appeler ».
// GET ?key=...            -> envoi normal (une fois par jour, vers 8 h 30)
// GET ?key=...&forcer=1   -> envoie maintenant (test)
// GET ?key=...&apercu=1   -> renvoie le texte sans l'envoyer
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "Rrc4bd744c1259d8dea744b898bc63";
const MAKE = "https://hook.us2.make.com/e2j4frh6hx91giau7axyiwlvavi8n494";
const PORTAIL = "https://portail-dca.vercel.app";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

const qc = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: Number(p.hour) % 24 };
};
const veille = (j: string) => new Date(Date.parse(j + "T12:00:00Z") - 86_400_000).toISOString().slice(0, 10);
const prenom = (s: string | null) => (s ?? "").split(" ")[0] || "sans CSM";

Deno.serve(async (req) => {
  const u = new URL(req.url);
  if (u.searchParams.get("key") !== CLE) return rep({ erreur: "accès refusé" }, 401);
  const forcer = u.searchParams.get("forcer") === "1", apercu = u.searchParams.get("apercu") === "1";
  const { jour, heure } = qc();
  try {
    const { data: dejaFait } = await sb.from("risque_historique").select("csm_client_id").eq("jour", jour).limit(1);
    if (!forcer && !apercu && (heure !== 8 || (dejaFait ?? []).length)) return rep({ ok: true, rien: "pas l'heure ou déjà envoyé", jour, heure });

    const { data: lignes, error } = await sb.rpc("clientes_a_risque");
    if (error) throw new Error(error.message);
    const toutes = (lignes ?? []) as any[];
    const { data: hier } = await sb.from("risque_historique").select("csm_client_id, niveau").eq("jour", veille(jour));
    const avant = new Map((hier ?? []).map((h: any) => [h.csm_client_id, h.niveau]));
    const premiereFois = !(hier ?? []).length;

    const rouges = toutes.filter(c => c.niveau === "rouge");
    const nouvelles = premiereFois ? [] : rouges.filter(c => avant.get(c.id) !== "rouge");
    const orange = toutes.filter(c => c.niveau === "orange").length;

    const ligne = (c: any) => `• *<${PORTAIL}/csm/${c.id}|${c.nom}>* — ${c.raisons?.[0]?.texte ?? ""}${c.raisons?.length > 1 ? ` (+${c.raisons.length - 1})` : ""} · ${prenom(c.csm_nom)}`;
    let texte: string;
    if (premiereFois) {
      texte = `:rotating_light: *Clientes à risque — premier résumé*\n${rouges.length} clientes à appeler et ${orange} à surveiller en ce moment. Dès demain, ce message montrera seulement celles qui viennent de passer « À appeler ».\n<${PORTAIL}/a-risque|Ouvrir la liste et les textos prêts>`;
    } else if (nouvelles.length) {
      const liste = nouvelles.sort((a, b) => b.score - a.score).slice(0, 15).map(ligne).join("\n");
      texte = `:red_circle: *${nouvelles.length} nouvelle${nouvelles.length > 1 ? "s" : ""} cliente${nouvelles.length > 1 ? "s" : ""} à appeler ce matin*\n${liste}${nouvelles.length > 15 ? `\n… et ${nouvelles.length - 15} autres` : ""}\n\nAu total : ${rouges.length} à appeler · ${orange} à surveiller. <${PORTAIL}/a-risque|Ouvrir la liste et les textos prêts>`;
    } else {
      texte = `:large_green_circle: *Aucune nouvelle cliente à appeler ce matin.*\nAu total : ${rouges.length} à appeler · ${orange} à surveiller. <${PORTAIL}/a-risque|Ouvrir la liste>`;
    }
    if (apercu) return rep({ ok: true, texte, nouvelles: nouvelles.length });

    const r = await fetch(MAKE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texte, nouvelles: nouvelles.length, a_appeler: rouges.length, a_surveiller: orange, jour }) });
    if (!r.ok) throw new Error(`Make ${r.status} : ${(await r.text()).slice(0, 200)}`);

    const photo = toutes.map(c => ({ jour, csm_client_id: c.id, niveau: c.niveau }));
    for (let i = 0; i < photo.length; i += 500) {
      const { error: e } = await sb.from("risque_historique").upsert(photo.slice(i, i + 500), { onConflict: "jour,csm_client_id" });
      if (e) throw new Error(e.message);
    }
    return rep({ ok: true, envoye: true, nouvelles: nouvelles.length, a_appeler: rouges.length });
  } catch (e) {
    return rep({ ok: false, erreur: String((e as Error).message ?? e) }, 500);
  }
});

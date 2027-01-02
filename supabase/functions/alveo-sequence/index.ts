// Séquence de courriels des paiements Alveo sautés. Appelée toutes les heures par pg_cron (tâche « alveo-sequence »).
// Textes : doc « Courriels automatiques — paiements Alveo sautés ».
//   1  Avis de défaut            -> envoyé par Make (Paiements-Principal) dès l'avis d'Alveo
//   2  Relance courte            -> 24 h après le 1, automatique
//   3  Dernier rappel + A (fiche demandée à Alveo) -> 48 h après le 2, automatique
//   4  Avis de recouvrement      -> 72 h après le 3, automatique dès que capital confirmé + % + accès retirés
//   5  Mise en demeure           -> 10 jours après le 4 : préparée dans le dossier (portail) + alerte Samuel / Rosalie
//   6  Les deux options          -> quand Jacinthe choisit « Elle veut résilier » : préparé dans le dossier + alerte
// Une réponse de l'élève (étape « discussion ») arrête tout.
// GET ?key=...                 -> passe sur tous les dossiers
// GET ?key=...&dossier=<id>     -> passe sur ce dossier seulement
// GET ?key=...&apercu=<id>&n=2 -> renvoie le courriel n de ce dossier, sans rien envoyer
// Dossier test (colonne test) : aucun courriel à Alveo, sujets « [TEST] », alertes Slack sans mention.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "As-nVE5rPEr5djqK-fVv1UflDu8vVWP1ssL";
const ENVOI = "https://hook.us2.make.com/ctg997gf0jgi9dvlugpcgbngogr0dtj2"; // Make « Portail — Courriels Alveo (envoi) »
const PORTAIL = "https://portail-dca.vercel.app";
const JACINTHE = "U081J3DQ38A", SAMUEL = "U08UZLK73LL", ROSALIE = "U080RNZ00TZ";
const H = 3_600_000, JOUR = 24 * H;

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

const argent = (n: number) => new Intl.NumberFormat("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const dateFr = (s: string | Date) => new Date(s).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Toronto" });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const p = (...l: string[]) => l.map(x => `<p>${x}</p>`).join("\n");
const liste = (l: string[]) => `<ul>${l.map(x => `<li>${x}</li>`).join("")}</ul>`;

type D = Record<string, any>;
type Courriel = { mode: "envoyer" | "alveo" | "brouillon"; a?: string; sujet: string; html: string };

function prenom(d: D) { return esc(d.prenom || String(d.client_name).split(" ")[0]); }
function montant(d: D) { return argent(Number(d.montant_refuse ?? d.montant_du ?? 0)); }
function prevu(d: D) { return d.date_prevue ? esc(d.date_prevue) : "prévu récemment"; }

function ventilation(c: any): string {
  const s = c.services as any[];
  const rencontres = s.filter(x => String(x.service).startsWith("Rencontre")).reduce((t, x) => t + Number(x.consomme), 0);
  const f = (n: string) => s.find(x => x.service === n);
  return [
    `rencontres M1 à M4 : ${argent(rencontres)} $`,
    `formation théorique (${esc(f("Formation théorique").detail)}) : ${argent(f("Formation théorique").consomme)} $`,
    `communauté (${esc(f("Communauté").detail)}) : ${argent(f("Communauté").consomme)} $`,
    `séances virtuelles (${esc(f("Séances virtuelles").detail)}) : ${argent(f("Séances virtuelles").consomme)} $`,
    `Opportunités (${esc(f("Opportunités").detail)}) : ${argent(f("Opportunités").consomme)} $`,
  ].join(" ; ") + `, avant taxes (TPS ${argent(c.tps)} $, TVQ ${argent(c.tvq)} $)`;
}

function courriel(n: string, d: D, c: any, deal0: D | null): Courriel {
  const deal = deal0?.deal_date ? deal0 : (c?.inscription ? { deal_date: c.inscription } : deal0);
  const interac = "virement Interac à facturations@operationscyr.ca (question : Remote, réponse : Closing)";
  switch (n) {
    case "2": return { mode: "envoyer", a: d.courriel, sujet: "RE : Défaut de paiement — ton entente de financement", html: p(
      `Bonjour ${prenom(d)},`,
      `Nous sommes toujours en attente de ta réponse concernant le paiement de ${montant(d)} $ de ton financement qui n'a pas pu être prélevé par Alveo.`,
      `Peux-tu nous revenir le plus rapidement possible, par retour de courriel ?`,
      `L'équipe She Closes`) };
    case "3": return { mode: "envoyer", a: d.courriel, sujet: "Dernier rappel — ton dossier de financement", html: p(
      `Bonjour ${prenom(d)},`,
      `Malgré nos deux derniers courriels, nous n'avons toujours pas de retour de ta part concernant le paiement de ${montant(d)} $ refusé par Alveo.`,
      `Sans nouvelles de ta part d'ici 48 heures, nous devrons retirer tes accès à la formation et entreprendre les démarches pour récupérer les sommes dues pour les services que tu as déjà reçus.`,
      `Si tu as déjà régularisé la situation avec Alveo, ou si tu vis une difficulté, réponds simplement à ce courriel. Nous préférons de loin trouver une solution avec toi.`,
      `L'équipe She Closes`) };
    case "A": return { mode: "alveo", sujet: `Demande de fiche client — ${esc(d.client_name)}`, html: p(
      `Bonjour,`,
      `Pourriez-vous nous faire parvenir la fiche client à jour de ${esc(d.client_name)}${deal?.deal_date ? ` (contrat du ${dateFr(deal.deal_date + "T12:00:00")})` : ""} ?`,
      `Un prélèvement de ${montant(d)} $ ${prevu(d)} a été refusé, et nous faisons le suivi de son dossier. Nous avons besoin du montant total financé, du capital remboursé à ce jour et du solde restant.`,
      `Merci beaucoup,`, `L'équipe She Closes`) };
    case "4": {
      const limite = dateFr(new Date(Date.now() + 10 * JOUR));
      return { mode: "envoyer", a: d.courriel, sujet: "Votre dossier She Closes — solde à régulariser", html:
        p(`Bonjour ${prenom(d)},`, `Voici l'état de votre dossier She Closes et le solde à régulariser.`, `<strong>Votre dossier</strong>`) +
        liste([
          `Inscription : ${deal?.deal_date ? dateFr(deal.deal_date + "T12:00:00") : "—"}, financée par Alveo`,
          `Paiement refusé par Alveo : ${montant(d)} $, ${prevu(d)}`,
          `Courriels de suivi envoyés sans réponse : ${dateFr(d.c1_le)}, ${dateFr(d.c2_le)} et ${dateFr(d.c3_le)}`,
          `Accès à la plateforme et aux services de formation : retirés le ${dateFr(d.acces_retire_le)}`]) +
        p(`<strong>Ce que vous nous devez</strong>`) +
        liste([
          `Valeur totale de la formation : ${argent(c.prix_total_ttc)} $ taxes incluses`,
          `Valeur des services consommés : ${argent(c.consomme_ttc)} $ taxes incluses (détail ci-dessous)`,
          `Montant déjà versé en capital par Alveo : ${argent(c.capital)} $`,
          `<strong>Solde à acquitter : ${argent(c.solde)} $ taxes incluses</strong>`]) +
        p(`Détail des services consommés : ${ventilation(c)}. Alveo nous verse uniquement les montants que vous avez remboursés en capital. C'est pourquoi le capital versé ne couvre pas la totalité des services qui vous ont été fournis.`,
          `<strong>Pour régler votre solde</strong>`,
          `Le solde se paie directement à She Closes, par carte de crédit ou par ${interac}.`,
          `Merci de nous répondre d'ici le ${limite}, soit 10 jours après la réception de ce courriel, pour nous indiquer comment vous comptez régulariser votre solde. Sans retour de votre part dans ce délai, des mesures supplémentaires pourraient être entreprises afin de recouvrer les sommes impayées.`,
          `L'équipe She Closes`) };
    }
    case "5": return { mode: "brouillon", a: d.courriel, sujet: "Mise en demeure — solde impayé pour services de formation", html: p(
      `<strong>MISE EN DEMEURE</strong>`, dateFr(new Date()), `SOUS TOUTES RÉSERVES`, `Par courriel et/ou courrier recommandé`,
      `À : ${esc(d.client_name)}`, `Adresse : [ADRESSE]`,
      `Objet : Mise en demeure — solde impayé pour services de formation`,
      `Madame ${esc(d.client_name)},`,
      `Par la présente, Gestion Rosalie Cyr Inc. vous met formellement en demeure de régulariser votre dossier concernant le contrat signé le ${deal?.deal_date ? dateFr(deal.deal_date + "T12:00:00") : "[date du contrat]"} pour notre programme, financé par l'entremise d'Alveo.`,
      `Le prélèvement de ${montant(d)} $ ${prevu(d)} auprès d'Alveo a été refusé. Depuis, vous n'avez pas régularisé la situation ni répondu à nos courriels des ${dateFr(d.c1_le)}, ${dateFr(d.c2_le)}, ${dateFr(d.c3_le)} et ${dateFr(d.c4_le)}.`,
      `Depuis votre inscription, vous avez bénéficié des accès et services prévus, incluant notamment : plateforme, modules, communauté, coachings et accompagnement. La valeur des services consommés s'élève à ${argent(c.consomme_ttc)} $ taxes incluses (${ventilation(c)}). Alveo nous a versé ${argent(c.capital)} $ en capital, laissant un solde impayé de ${argent(c.solde)} $ taxes incluses.`,
      `Nous vous mettons donc formellement en demeure de payer la somme de ${argent(c.solde)} $ dans un délai de 10 jours suivant la réception de la présente.`,
      `Le paiement devra être effectué selon les modalités suivantes : virement Interac à facturations@operationscyr.ca (question : Remote — réponse : Closing).`,
      `À défaut de recevoir le paiement dans le délai indiqué, Gestion Rosalie Cyr Inc. se réserve le droit d'entreprendre les démarches nécessaires pour recouvrer les sommes dues, incluant notamment la transmission du dossier à une agence de recouvrement, des procédures judiciaires, ainsi que la réclamation de tous frais, intérêts et dommages applicables, sans autre avis ni délai.`,
      `Nous demeurons ouverts à recevoir une proposition sérieuse de règlement avant l'expiration du délai mentionné ci-dessus. Toutefois, à défaut d'un paiement ou d'une entente écrite acceptée par notre équipe, nous considérerons que vous refusez de régulariser votre dossier.`,
      `Veuillez agir en conséquence.`, `Rosalie Cyr<br>Présidente<br>Gestion Rosalie Cyr Inc.`) };
    case "6": return { mode: "brouillon", a: d.courriel, sujet: "Votre demande d'arrêt de formation — les deux options", html:
      p(`Bonjour ${prenom(d)},`,
        `Nous faisons suite à votre demande concernant l'arrêt de votre formation et de vos paiements auprès d'Alveo.`,
        `Nous comprenons que votre situation actuelle ne vous permet plus de poursuivre votre formation comme vous le souhaitiez. Puisque votre inscription a été effectuée par l'entremise d'un financement avec Alveo, nous souhaitons clarifier les deux options qui s'offrent à vous afin de régulariser votre dossier.`,
        `À ce jour, les services que vous avez consommés représentent une valeur de ${argent(c.consomme_ttc)} $ taxes incluses (${ventilation(c)}), sur une valeur totale de formation de ${argent(c.prix_total_ttc)} $ taxes incluses. Du côté d'Alveo, un montant de ${argent(c.capital)} $ nous a été versé en capital jusqu'à maintenant.`,
        `Il est important de préciser qu'Alveo nous verse uniquement les montants effectivement remboursés en capital dans le cadre de votre financement. Nous n'avons donc pas encore été compensés pour la totalité des services déjà fournis dans votre dossier.`,
        `<strong>OPTION 1 — Mettre fin à votre formation et fermer votre dossier</strong>`,
        `Si vous souhaitez définitivement mettre fin à votre formation et ne plus poursuivre vos paiements auprès d'Alveo, nous pouvons fermer votre dossier en tenant compte des services déjà consommés :`) +
      liste([`Valeur totale de la formation : ${argent(c.prix_total_ttc)} $ taxes incluses`,
        `Valeur des services consommés : ${argent(c.consomme_ttc)} $ taxes incluses`,
        `Montant déjà versé en capital par Alveo : ${argent(c.capital)} $`,
        `<strong>Solde restant à nous acquitter : ${argent(c.solde)} $ taxes incluses</strong>`]) +
      p(`Ce montant peut être réglé directement auprès de She Closes, par carte de crédit ou par ${interac}. Une fois le paiement reçu et les démarches complétées avec Alveo, nous procéderons à la fermeture définitive de votre dossier, ce qui comprend le retrait de vos accès à la plateforme et aux services de formation.`,
        `<strong>OPTION 2 — Maintenir votre entente de financement avec Alveo</strong>`,
        `Si vous ne souhaitez pas acquitter directement le solde de ${argent(c.solde)} $, vous devrez poursuivre les modalités de paiement prévues à votre entente de financement initiale avec Alveo, conformément au contrat signé lors de votre inscription.`,
        `Votre entente de financement avec Alveo est distincte de votre inscription auprès de She Closes. Nous ne pouvons donc pas suspendre ou annuler directement vos obligations financières auprès de leur équipe.`,
        `Merci de nous confirmer par retour de courriel l'option que vous souhaitez privilégier, afin que nous puissions vous accompagner dans les prochaines étapes. Nous attendons votre retour dans les plus brefs délais.`,
        `Merci de votre collaboration,`, `L'équipe She Closes`) };
  }
  throw new Error("courriel inconnu " + n);
}

async function envoyer(c: Courriel): Promise<{ ok: boolean; lien?: string; erreur?: string }> {
  try {
    const r = await fetch(ENVOI, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) });
    const t = await r.text();
    if (!r.ok) return { ok: false, erreur: `Make ${r.status} ${t.slice(0, 200)}` };
    // Make répond « Accepted » quand le scénario n'a pas confirmé l'envoi (erreur ou file d'attente) : ce n'est pas un envoi.
    try { const j = JSON.parse(t); return j.ok === true ? { ok: true } : { ok: false, erreur: "réponse Make : " + t.slice(0, 200) }; }
    catch { return { ok: false, erreur: "Make n'a pas confirmé l'envoi (" + t.slice(0, 100) + ")" }; }
  } catch (e) { return { ok: false, erreur: String(e) }; }
}
let enTest = false;
async function slack(texte: string) {
  if (enTest) texte = "[TEST] " + texte.replace(/<@U[0-9A-Z]+>\s*/g, "");
  await fetch(ENVOI, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "slack", texte }) }).catch(() => {});
}
async function evt(id: string, type: string, detail: string) {
  await sb.from("alveo_dossier_evenements").insert({ dossier_id: id, type, detail, source: "make" });
}
async function calcul(id: string) {
  const { data } = await sb.rpc("calcul_alveo", { p_id: id });
  if (data) await sb.from("alveo_dossiers").update({ calcul: data }).eq("id", id);
  return data as any;
}
const lien = (d: D) => `<${PORTAIL}/paiements-sautes?d=${d.id}|Ouvrir le dossier>`;

// Réserve l'étape avant l'envoi (évite un double envoi si deux passages se chevauchent), annule si l'envoi échoue.
async function etape(d: D, col: string, n: string, c: any, deal: D | null, maj: Record<string, unknown>, detail: string) {
  const now = new Date().toISOString();
  const { data: pris } = await sb.from("alveo_dossiers").update({ [col]: now }).eq("id", d.id).is(col, null).select("id");
  if (!pris?.length) return "déjà fait";
  const m = courriel(n, d, c, deal);
  if (d.test) { // Mode test : rien ne part à Alveo, tout va à l'adresse du faux dossier
    if (m.mode === "alveo") { m.mode = "envoyer"; m.a = d.courriel; }
    m.sujet = "[TEST] " + m.sujet;
  }
  if (m.mode === "brouillon") {
    await sb.from("alveo_dossiers").update({ brouillon: { n, a: m.a, sujet: m.sujet, html: m.html, prepare_le: now }, ...maj, derniere_action: now }).eq("id", d.id);
    await evt(d.id, "brouillon", detail);
    d[col] = now;
    return { brouillon: n };
  }
  const r = await envoyer(m);
  if (!r.ok) {
    await sb.from("alveo_dossiers").update({ [col]: null }).eq("id", d.id);
    await slack(`⚠️ Courriel ${n} Alveo non envoyé pour *${d.client_name}* : ${r.erreur}. ${lien(d)}`);
    return "erreur : " + r.erreur;
  }
  await sb.from("alveo_dossiers").update({ ...maj, derniere_action: now }).eq("id", d.id);
  await evt(d.id, n === "5" || n === "6" ? "brouillon" : "courriel", detail + (r.lien ? ` (${r.lien})` : ""));
  d[col] = now;
  return { envoye: n, lien: r.lien };
}

async function traiter(d: D) {
  const t = Date.now(), fait: unknown[] = [];
  const ts = (x: string | null) => (x ? new Date(x).getTime() : null);
  const { data: deal } = d.alveo_deal_id ? await sb.from("alveo_deals").select("deal_date").eq("id", d.alveo_deal_id).maybeSingle() : { data: null };

  // Courriel 6 : demande de résiliation (peu importe l'étape de la séquence)
  if (d.resiliation_le && !d.c6_pret_le && d.courriel) {
    const c = await calcul(d.id);
    if (c && !c.manque.length) {
      const r = await etape(d, "c6_pret_le", "6", c, deal, {}, "Courriel 6 (les deux options) préparé : à relire et envoyer depuis le dossier");
      fait.push(r);
      if (typeof r === "object") await slack(`<@${JACINTHE}> Le courriel des deux options pour *${d.client_name}* est prêt dans le dossier (solde ${argent(c.solde)} $). Relis-le et clique « Envoyer ». ${lien(d)}`);
    }
  }

  if (!["avisee", "relancee", "recouvrement"].includes(d.etape) || !d.courriel || !d.c1_le) return fait;

  if (!d.c2_le && t >= ts(d.c1_le)! + 24 * H)
    fait.push(await etape(d, "c2_le", "2", null, deal, { etape: "relancee" }, "Courriel 2 (relance courte) envoyé automatiquement"));

  if (d.c2_le && !d.c3_le && t >= ts(d.c2_le)! + 48 * H) {
    fait.push(await etape(d, "c3_le", "3", null, deal, {}, "Courriel 3 (dernier rappel) envoyé automatiquement"));
    if (d.c3_le) fait.push(await etape(d, "fiche_demandee_le", "A", null, deal, {}, "Fiche client demandée à Alveo (service2@ et info@alveofinance.com)"));
  }

  if (d.c3_le && !d.c4_le && t >= ts(d.c3_le)! + 72 * H) {
    const c = await calcul(d.id);
    const manque = [...(c?.manque ?? [])];
    if (!d.acces_retire_le) manque.push("accès retirés dans Circle");
    if (!manque.length) {
      fait.push(await etape(d, "c4_le", "4", c, deal, { etape: "recouvrement", montant_du: c.solde }, `Courriel 4 (avis de recouvrement) envoyé : solde de ${argent(c.solde)} $`));
    } else if (!d.alerte_c4_le) {
      await sb.from("alveo_dossiers").update({ alerte_c4_le: new Date().toISOString() }).eq("id", d.id);
      await slack(`<@${JACINTHE}> <@${SAMUEL}> L'avis de recouvrement de *${d.client_name}* devait partir, mais il manque : ${manque.join(", ")}. Il partira tout seul dès que c'est complété. ${lien(d)}`);
      await evt(d.id, "alerte", "Courriel 4 en attente : " + manque.join(", "));
      fait.push({ attente: manque });
    }
  }

  if (d.etape === "recouvrement" && d.c4_le && !d.c5_pret_le && t >= ts(d.c4_le)! + 10 * JOUR) {
    const c = await calcul(d.id);
    const r = await etape(d, "c5_pret_le", "5", c, deal, { etape: "mise_en_demeure" }, "Mise en demeure préparée : à compléter et envoyer depuis le dossier");
    fait.push(r);
    if (typeof r === "object") await slack(`<@${SAMUEL}> <@${ROSALIE}> La mise en demeure de *${d.client_name}* est prête dans le dossier (${argent(c.solde)} $, aucune réponse 10 jours après l'avis de recouvrement). Ajoutez l'adresse du contrat, relisez et cliquez « Envoyer ». ${lien(d)}`);
  }
  return fait;
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  if (u.searchParams.get("key") !== CLE) return rep({ ok: false, erreur: "clé invalide" }, 401);

  const apercu = u.searchParams.get("apercu");
  if (apercu) {
    const { data: d } = await sb.from("alveo_dossiers").select("*").eq("id", apercu).single();
    if (!d) return rep({ ok: false, erreur: "dossier introuvable" }, 404);
    const { data: deal } = d.alveo_deal_id ? await sb.from("alveo_deals").select("deal_date").eq("id", d.alveo_deal_id).maybeSingle() : { data: null };
    const { data: c } = await sb.rpc("calcul_alveo", { p_id: d.id });
    const n = u.searchParams.get("n") ?? "2";
    const x = { ...d, c1_le: d.c1_le ?? d.ouvert_le, c2_le: d.c2_le ?? d.ouvert_le, c3_le: d.c3_le ?? d.ouvert_le, c4_le: d.c4_le ?? d.ouvert_le, acces_retire_le: d.acces_retire_le ?? d.ouvert_le };
    return rep({ ok: true, calcul: c, courriel: courriel(n, x, c, deal) });
  }

  const seul = u.searchParams.get("dossier");
  let q = sb.from("alveo_dossiers").select("*").not("etape", "in", "(regle,ferme)");
  if (seul) q = q.eq("id", seul);
  const { data, error } = await q;
  if (error) return rep({ ok: false, erreur: error.message }, 500);
  const res: Record<string, unknown> = {};
  for (const d of data ?? []) {
    if (String(d.client_name).startsWith("ZZ Test")) continue;
    enTest = !!d.test;
    try { res[d.client_name] = await traiter(d); } catch (e) { res[d.client_name] = "erreur : " + String(e); }
  }
  return rep({ ok: true, dossiers: (data ?? []).length, res });
});

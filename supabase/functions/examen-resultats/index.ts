// Résultats d'examens pratiques (setting / closing) publiés dans le canal des résultats.
// 1. Make envoie ici chaque récap d'examen (ex. « Récap examen 🔥 Tiffany Bilodeau ✅ Julia Fortin ❌ 1 2 4 »).
//    On retrouve chaque élève (demandes d'examen, sinon GHL), on prépare le diplôme PDF (✅) ou la reprise (❌),
//    et on renvoie un message Slack avec les aperçus et un lien « Envoyer ».
// 2. Le lien ?envoyer=<lot>&t=<jeton> programme les courriels pour 3 h plus tard (?annuler=... pour annuler) ;
//    une tâche cron appelle ?run=1 toutes les 5 minutes et les envoie depuis GHL (diplôme en pièce jointe).
// 3. Si un courriel est refusé (désabonnée / DND, fiche introuvable, autre erreur GHL), une alerte est publiée
//    dans #résultat-exam (scénario Make « Alerte examens - courriel bloqué ») avec un lien « Renvoyer »
//    (?renvoyer=<résultat>&t=<jeton du lot>) à cliquer une fois le problème réglé dans GHL.
// Points de reprise setting (numéros après le ❌, 2 à 4 par élève) : 1 But des questions, 2 Creuser, 3 Qualification,
//   4 Lead de l’appel, 5 Langage, 6 Script lu mot pour mot.
// Points de reprise closing (numéros après le ❌) : 1 Intro + frame, 2 Questions qui vendent (creuser),
//   3 Questions qui vendent (solutions), 4 Transition, 5 Oui avant le close, 6 Price drop, 7 Après le price drop,
//   8 Objections. Sans numéro, le courriel closing garde le texte général (ou la colonne examen_resultats.objectif).
// Réussite closing : si la formation n'est pas payée au complet (fonction SQL balance_formation, sauf Alveo / financement),
//   le courriel devient la version « balance » : les Opportunités se débloquent une fois la balance (X $ + taxes) payée.
//   La balance est calculée à la préparation (affichée dans Slack) et recalculée juste avant l'envoi.
// Réussite closing : si examen_resultats.objectif est rempli (ex. la date de la rencontre avec la coach), il s'ajoute au point 2.
// M4 (réussite closing) : la coach écrit « mardi » ou « mercredi » après le ✅ dans le récap. À l'envoi du courriel, le M4 est booké
//   dans le calendrier GHL « Meeting #4 » (Jacinthe) au prochain créneau (mardi 19 h / mercredi 12 h, au moins 12 h plus tard)
//   et la date s'ajoute au point 2 du courriel. Si le booking échoue, le courriel part sans date et une alerte Slack est publiée.
// Réglage : ?setup=modele&type=setting|closing&url=... (fond du certificat), ?setup=police (Open Sans).
// Test : ?apercu=1&nom=...&type=... renvoie un PDF de test en base64 ; ?courriel=1&nom=&type=&decision=&points=&objectif=&balance= renvoie le courriel.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { PDFDocument, rgb } from "npm:pdf-lib@1.17.1";
import fontkit from "npm:@pdf-lib/fontkit@1.1.1";

const CLE = "Er8-tK4mW2qZx7Lp3Vn9Bc6Hd1Fs5Yj0";
const GHL = "https://services.leadconnectorhq.com";
const TOKEN = Deno.env.get("GHL_PIT") ?? "pit-us-d10aefd5-d184-4c04-bd9c-d6cd1f635307";
const LOCATION = "12gIO1TjZqYY0QiI1wEH";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const FONCTION = `${SB_URL}/functions/v1/examen-resultats`;
const BUCKET = "certificats";
const ALERTE = Deno.env.get("EXAMEN_ALERTE_HOOK") || "https://hook.us2.make.com/gci95x09gm1rbfakanvv5skxzyenv9b5";
const FORM_SETTING = "https://docs.google.com/forms/d/e/1FAIpQLSferuO-NHT4exSLAhgTv0VDuRzsYMV0qNQtSyh-R3wTMyRikg/viewform?usp=header";
const LIEN_CLOSING = "https://docs.google.com/forms/d/e/1FAIpQLSdRx1qc2K56WhpNRSwJ-0DI_9Ay8OpuK7GxQ_aUuKDjI1l0Uw/viewform";
// Vidéo du courriel de réussite setting (modifiable par le secret Supabase EXAMEN_VIDEO_CLOSING sans redéployer).
// Miniature optionnelle : seulement si le secret EXAMEN_MINIATURE_VIDEO est défini (sinon, lien texte seul).
const VIDEO_CLOSING = Deno.env.get("EXAMEN_VIDEO_CLOSING") || "https://files.leadconnectorhq.com/file/6afccca2fdf6b54fd7a33e76/prochaines-etapes-pour-ta-certification-closer.mp4";
const MINIATURE_VIDEO = Deno.env.get("EXAMEN_MINIATURE_VIDEO") || "";
const POLICES = [
  "https://cdn.jsdelivr.net/gh/googlefonts/opensans@main/fonts/ttf/OpenSans-Regular.ttf",
  "https://raw.githubusercontent.com/googlefonts/opensans/main/fonts/ttf/OpenSans-Regular.ttf",
  "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/opensans/OpenSans%5Bwdth%2Cwght%5D.ttf",
];

const sb = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const H = { Authorization: `Bearer ${TOKEN}`, Version: "2021-07-28", Accept: "application/json" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const texte = (s: string, status = 200) => new Response(s, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[-'’.]/g, " ").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const titre = (s: string) => s.trim().toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase()).replace(/\s+/g, " ");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Chaque mot du nom écrit dans le récap doit se retrouver (à une lettre près) dans le nom de la demande.
function memeNom(recap: string, demande: string): boolean {
  const r = norm(recap).split(" ").filter(Boolean), d = norm(demande).split(" ").filter(Boolean);
  if (r.length < 2 && d.length >= 2) return false;
  return r.every(w => d.some(x => x === w || (w.length >= 4 && x.length >= 4 && lev(w, x) <= 1)));
}

async function ghl(path: string, init: RequestInit = {}) {
  const r = await fetch(GHL + path, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  const t = await r.text();
  let j: any = null; try { j = JSON.parse(t); } catch (_) { /* */ }
  if (!r.ok) throw new Error(`GHL ${r.status} ${path.split("?")[0]} : ${t.slice(0, 200)}`);
  return j;
}
async function contactsGhl(q: string): Promise<any[]> {
  try { return (await ghl(`/contacts/?${new URLSearchParams({ locationId: LOCATION, query: q, limit: "10" })}`))?.contacts ?? []; }
  catch (_) { return []; }
}

// ---------- Certificat PDF ----------
const lireFichier = async (chemin: string) => {
  const { data, error } = await sb.storage.from(BUCKET).download(chemin);
  if (error || !data) throw new Error(`fichier manquant : ${chemin}`);
  return new Uint8Array(await data.arrayBuffer());
};
async function certificat(nom: string, type: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fond = await pdf.embedPng(await lireFichier(`modeles/${type}.png`));
  const police = await pdf.embedFont(await lireFichier("modeles/OpenSans-Regular.ttf"), { subset: true });
  const W = 842.25, Hh = 595.5;                       // 1123 x 794 px Canva -> points (x 0,75)
  const page = pdf.addPage([W, Hh]);
  page.drawImage(fond, { x: 0, y: 0, width: W, height: Hh });
  // On efface le nom du modèle (zone blanche au-dessus de la ligne) puis on écrit le nouveau
  page.drawRectangle({ x: 118, y: Hh - 434 * 0.75, width: 606, height: 59 * 0.75, color: rgb(1, 1, 1) });
  let taille = 35.2;
  while (police.widthOfTextAtSize(nom, taille) > 585 && taille > 20) taille -= 0.5;
  const largeur = police.widthOfTextAtSize(nom, taille);
  const haut = 377.216 * 0.75;                         // haut de la zone de texte du nom (Canva)
  const ligne = 1.4 * taille, contenu = 1.362 * taille;
  const base = haut + (ligne - contenu) / 2 + 1.069 * taille + (35.2 - taille) * 0.55;
  page.drawText(nom, { x: 562.45 * 0.75 - largeur / 2, y: Hh - base, size: taille, font: police, color: rgb(0, 0, 0) });
  return await pdf.save();
}
async function publierPdf(nom: string, type: string): Promise<string> {
  const octets = await certificat(nom, type);
  const sur = nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const fichier = `diplomes/${crypto.randomUUID()}/Certificat-${type === "closing" ? "Closer" : "Setter"}-${sur}.pdf`;
  const { error } = await sb.storage.from(BUCKET).upload(fichier, octets, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`upload : ${error.message}`);
  return sb.storage.from(BUCKET).getPublicUrl(fichier).data.publicUrl;
}

// ---------- Courriels ----------
const P = (s: string) => `<p style="margin:0 0 16px 0;">${s}</p>`;
const enveloppe = (corps: string) => `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#000000;">${corps}</div>`;
const POINTS: Record<number, [string, string]> = {
  1: ["Comprendre le but des questions", "Tu suis les étapes du script. Ton prochain défi est de savoir ce que chaque question doit te permettre de comprendre pour choisir la prochaine question sur le moment."],
  2: ["Creuser les réponses", "Tu passes parfois à la prochaine question après une première réponse vague. Fais préciser ce que la situation change concrètement dans le quotidien du prospect."],
  3: ["Valider la qualification", "Certains critères restent flous au moment de décider si le prospect avance. Valide les critères un à un et appuie ta décision sur ce que la personne t’a dit."],
  4: ["Garder le lead de l’appel", "Quand le prospect s’éloigne du sujet, tu peux résumer ce qu’il vient de dire et le ramener avec une question courte."],
  5: ["Adapter ton langage", "Reprends les mots du prospect et adapte ta façon de poser tes questions. Si la personne parle en exemples concrets, demande-lui un exemple précis."],
  6: ["Lire le script mot pour mot", "On entend que tu lis certaines questions. Garde tes notes comme repère, puis pose la question avec tes propres mots, comme dans une vraie conversation."],
};
const NOMS_POINTS: Record<number, string> = { 1: "But des questions", 2: "Creuser", 3: "Qualification", 4: "Lead de l’appel", 5: "Langage", 6: "Script lu" };
// Raisons de reprise closing (numéros 1 à 8 après le ❌ dans le récap)
const POINTS_CLOSING: Record<number, [string, string]> = {
  1: ["Ton intro et ton frame ne sont pas encore suffisamment maîtrisés.", "Les premières minutes de l’appel donnent le ton à tout le reste. On sent que ton intro manque encore de clarté ou d’assurance, et que le cadre de l’appel (le déroulement, ton rôle, ce que tu attends du prospect) n’est pas posé assez clairement. Sans un frame solide dès le départ, c’est le prospect qui prend le contrôle plus tard dans l’appel. Pour atteindre le standard, ton intro doit être fluide, confiante, et ton frame posé avec autorité."],
  2: ["Les questions qui vendent pour toi (creuser) ne sont pas encore suffisamment maîtrisées.", "Quand le prospect te répond, tu restes encore trop en surface. On doit sentir que tu vas chercher plus loin que la première réponse : ce qu’il vit vraiment, pourquoi ça le dérange autant, ce que ça lui coûte de rester au même point. C’est ce creusage qui fait monter l’émotion et qui fait en sorte que le prospect se vend à lui-même. Pour atteindre le standard, tes questions doivent l’amener à verbaliser son vrai problème avant de passer à la solution."],
  3: ["Les questions qui vendent pour toi (solutions) ne sont pas encore suffisamment maîtrisées.", "Une fois le problème identifié, le prospect doit lui-même se projeter dans la solution. On sent que cette partie est encore trop rapide ou trop dirigée : il ne décrit pas assez clairement ce qu’il veut, pourquoi c’est important pour lui, ni ce que ça changerait dans sa vie. Pour atteindre le standard, tes questions doivent l’amener à exprimer son désir de changement avec ses propres mots, avant même que tu présentes l’offre."],
  4: ["Ta transition n’est pas encore suffisamment maîtrisée.", "Le passage entre la découverte et la présentation de l’offre est un moment clé. Pour l’instant, il manque de fluidité ou de logique : le prospect ne sent pas encore clairement que ce que tu vas lui présenter répond exactement à ce qu’il vient de te dire. Pour atteindre le standard, ta transition doit relier son problème et son objectif à la solution de façon naturelle, et obtenir son accord pour aller plus loin."],
  5: ["Le oui avant le close n’est pas encore suffisamment maîtrisé.", "Avant de parler d’investissement, tu dois aller chercher un engagement clair du prospect : qu’il se voit dans le programme et qu’il veut avancer. On sent que cette étape est encore escamotée ou pas assez affirmée, ce qui fait que le prix arrive avant que le prospect soit vraiment prêt. Pour atteindre le standard, tu dois obtenir un oui sincère et assumé avant de passer au close."],
  6: ["Ton price drop n’est pas encore suffisamment maîtrisé.", "Le moment où tu annonces l’investissement doit être posé, clair et confiant. On sent encore de l’hésitation, trop d’explications ou un ton qui change au moment de parler du prix, et le prospect le ressent. Pour atteindre le standard, ton price drop doit être annoncé simplement, avec assurance, puis suivi d’un vrai silence pour laisser le prospect réagir."],
  7: ["L’après price drop n’est pas encore suffisamment maîtrisé.", "Ce qui se passe juste après l’annonce du prix fait souvent la différence. Pour l’instant, tu as légèrement perdu le fil de la structure au lieu de guider le prospect vers sa décision. Pour atteindre le standard, tu dois guider le prospect pour savoir comment l’investissement est envisageable pour lui et si un plan de financement est nécessaire, avant de le challenger et de finir le close."],
  8: ["Identifier et surmonter une objection n’est pas encore suffisamment maîtrisé.", "Quand le prospect soulève une hésitation, il faut d’abord comprendre ce qui se cache vraiment derrière : la vraie objection n’est pas toujours celle qu’il nomme en premier. On sent que tu réponds parfois trop vite à l’objection de surface, ou que tu perds ta posture face à elle. Pour atteindre le standard, tu dois isoler la vraie objection, la creuser, puis la traiter avec la bonne méthode tout en gardant le contrôle de l’appel."],
};
const NOMS_POINTS_CLOSING: Record<number, string> = { 1: "Intro + frame", 2: "Questions qui vendent (creuser)", 3: "Questions qui vendent (solutions)", 4: "Transition", 5: "Oui avant le close", 6: "Price drop", 7: "Après le price drop", 8: "Objections" };
const MAX_POINT: Record<string, number> = { setting: 6, closing: 8 };
const OBJECTIF_CLOSING = "L’objectif va être de travailler ton step 1 pour améliorer ta facilité à creuser afin que ce soit plus fluide.";
// Balance de formation : sous ce montant (arrondis), on considère la formation payée
const SEUIL_BALANCE = 5;
// M4 avec Jacinthe après la réussite closing
const CAL_M4 = "csi9WXLrDrOYXHVhgUhA";          // calendrier GHL « Meeting #4 »
const JACINTHE_GHL = "Fu3NwRmfITauTFTUi1I2";
// Clé GHL qui peut créer des rendez-vous : intégration « Claude - Appels setting » (calendars/events.write)
const CAL_AUTH = { Authorization: `Bearer ${Deno.env.get("GHL_CLE_APPELS") ?? TOKEN}`, Version: "2021-04-15" };
const CRENEAUX_M4: Record<string, { jour: number; h: number; label: string }> = {
  mardi: { jour: 2, h: 19, label: "mardi 19 h" },
  mercredi: { jour: 3, h: 12, label: "mercredi 12 h" },
};
const choixM4 = (t: string): string | null =>
  /mercredi|\bmer\b|\b12\s*h/i.test(t) ? "mercredi" : /mardi|\bmar\b|\b19\s*h/i.test(t) ? "mardi" : null;
function decalageToronto(d: Date): string {
  const v = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", timeZoneName: "longOffset" })
    .formatToParts(d).find(p => p.type === "timeZoneName")?.value ?? "GMT-05:00";
  return v.replace("GMT", "") || "+00:00";
}
// Prochain mardi 19 h ou mercredi 12 h (heure de Montréal) à partir de « apres »
function prochainCreneau(choix: string, apres: Date): Date {
  const c = CRENEAUX_M4[choix];
  const jours = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (let i = 0; i < 15; i++) {
    const jour = new Date(apres.getTime() + i * 86400000);
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" })
      .formatToParts(jour).map(x => [x.type, x.value]));
    if (jours.indexOf(p.weekday) !== c.jour) continue;
    const local = `${p.year}-${p.month}-${p.day}T${String(c.h).padStart(2, "0")}:00:00`;
    const t = new Date(local + decalageToronto(new Date(local + "Z")));
    if (t.getTime() >= apres.getTime()) return t;
  }
  throw new Error("aucun créneau M4 trouvé");
}
const dateM4 = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Toronto", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })
  .format(d).replace(/\s*h\s*00$/, " h").replace(/ (\d{1,2}) h (\d{2})$/, " $1 h $2").replace(/ à /, " à ");
// Booke le M4 dans GHL (ou reprend un M4 déjà booké pour cette élève)
async function bookerM4(contactId: string, nom: string, choix: string): Promise<{ id: string; debut: Date }> {
  const { data: existant } = await sb.from("csm_rdv_ghl").select("id, debut").eq("contact_id", contactId).eq("etape", "m4")
    .gt("debut", new Date().toISOString()).not("statut", "in", "(cancelled,invalid,supprime)").order("debut").limit(1);
  if (existant?.length) return { id: existant[0].id, debut: new Date(existant[0].debut) };
  const cal = await ghl(`/calendars/${CAL_M4}`, { headers: CAL_AUTH }).catch(() => null);
  const duree = Number(cal?.calendar?.slotDuration ?? 60) * (cal?.calendar?.slotDurationUnit === "hours" ? 60 : 1) || 60;
  const debut = prochainCreneau(choix, new Date(Date.now() + 12 * 3600000));
  const fin = new Date(debut.getTime() + duree * 60000);
  const j = await ghl(`/calendars/events/appointments`, { method: "POST", headers: { ...CAL_AUTH, "Content-Type": "application/json" },
    body: JSON.stringify({ calendarId: CAL_M4, locationId: LOCATION, contactId, assignedUserId: JACINTHE_GHL,
      startTime: debut.toISOString(), endTime: fin.toISOString(), title: `Digital Closing & ${nom}`,
      appointmentStatus: "confirmed", ignoreFreeSlotValidation: true, toNotify: true }) });
  const id = j?.id ?? j?.event?.id ?? j?.appointment?.id;
  if (!id) throw new Error("GHL n'a pas confirmé le rendez-vous M4");
  return { id, debut };
}
const TAXES = 1.14975; // TPS 5 % + TVQ 9,975 %
const argent = (n: number) => new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" }).format(n);
// Balance avant taxes à réclamer (0 si payé au complet, Alveo / financement, ou paiements introuvables)
async function balanceEleve(nom: string, email: string): Promise<{ balance: number; note: string }> {
  const { data, error } = await sb.rpc("balance_formation", { p_nom: nom, p_email: email });
  if (error || !data) return { balance: 0, note: "paiements non vérifiés (erreur) : courriel standard" };
  if (!data.trouve) return { balance: 0, note: "paiements introuvables dans la plateforme : courriel standard" };
  if (data.financement) return { balance: 0, note: "" };
  const b = Number(data.balance ?? 0);
  return b >= SEUIL_BALANCE ? { balance: b, note: "" } : { balance: 0, note: "" };
}

function courriel(r: any): { sujet: string; html: string } {
  const prenom = esc(String(r.nom ?? "").split(/\s+/)[0] || "");
  if (r.decision === "reussi" && r.type === "setting") return {
    sujet: "Résultat — Examen Pratique Setting (Certification SHECLOSES) | SUCCÈS",
    html: enveloppe([
      P(`Bonjour ${prenom},`),
      P("À la suite de ton examen pratique de setting, nous confirmons officiellement que tu as réussi l’évaluation selon les standards SHECLOSES."),
      P("<strong>Décision : CERTIFIÉE SETTER — SUCCÈS</strong>"),
      P("<strong>Les prochaines étapes</strong>"),
      P("Nous te félicitons pour ton professionnalisme, ta rigueur et ton exécution durant l’évaluation. Cette certification confirme que tu maîtrises la structure attendue pour passer au niveau suivant dans ton parcours."),
      P("Tu peux maintenant passer au module 5 sur le closing. Regarde la vidéo ci-dessous pour savoir par où commencer et quelles étapes suivre pour obtenir la certification de closer."),
      MINIATURE_VIDEO ? `<p style="margin:0 0 8px 0;"><a href="${VIDEO_CLOSING}" target="_blank" style="text-decoration:none;"><img src="${MINIATURE_VIDEO}" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:12px;"></a></p>` : "",
      P(`<a href="${VIDEO_CLOSING}" target="_blank" style="color:#1155cc;font-weight:bold;">▶️ Voir la vidéo : par où commencer en closing</a>`),
      P("Tu trouveras en pièce jointe ta certification de Setter."),
      `<p style="margin:0;">Cordialement,<br>L’équipe She Closes</p>`,
    ].join("")),
  };
  const balance = Number(r.balance_ht ?? 0);
  if (r.decision === "reussi" && balance >= SEUIL_BALANCE) return {
    sujet: "Résultat — Examen Pratique Closing (Certification SHECLOSES) | SUCCÈS",
    html: enveloppe([
      P(`Bonjour ${prenom},`),
      P("À la suite de ton examen pratique de closing, nous confirmons officiellement que tu as réussi l’évaluation selon les standards SHECLOSES."),
      P("<strong>Décision : CERTIFIÉE CLOSER — SUCCÈS</strong>"),
      P("Nous te félicitons pour ton professionnalisme, ta rigueur et ton exécution durant l’évaluation. Cette certification confirme que tu maîtrises la structure attendue pour passer au niveau suivant dans ton parcours."),
      P("<strong>Les prochaines étapes</strong>"),
      P(`<strong>1. L’onglet « Opportunités » se débloquera dès que ta formation sera payée au complet.</strong> Il reste une balance de <strong>${argent(balance)} + taxes</strong> (${argent(balance * TAXES)} taxes incluses) à payer sur ta formation. Dès qu’elle sera réglée, on t’ouvre l’accès à l’onglet « Opportunités » dans l’application Circle. C’est là que tu retrouveras les opportunités des entreprises qui recherchent des closers.`),
      P("Pour régler ta balance, réponds simplement à ce courriel et on te fera parvenir les informations de paiement."),
      P("<strong>2. Une rencontre avec ta coach.</strong> Avec ta coach, vous allez faire le point sur ton parcours et bâtir ton plan de match pour la suite : comment te positionner, quelles opportunités viser et comment te préparer pour tes premières entrevues."
        + (r.m4_debut ? ` Ta rencontre est prévue le <strong>${dateM4(new Date(r.m4_debut))}</strong>.` : "")
        + (r.objectif ? " <strong>" + esc(String(r.objectif)) + "</strong>" : "")),
      P("Tu trouveras en pièce jointe ta certification de Closer."),
      P("Bon succès!"),
      `<p style="margin:0;">Cordialement,<br>L’équipe SHECLOSES</p>`,
    ].join("")),
  };
  if (r.decision === "reussi") return {
    sujet: "Résultat — Examen Pratique Closing (Certification SHECLOSES) | SUCCÈS",
    html: enveloppe([
      P(`Bonjour ${prenom},`),
      P("À la suite de ton examen pratique de closing, nous confirmons officiellement que tu as réussi l’évaluation selon les standards SHECLOSES."),
      P("<strong>Décision : CERTIFIÉE CLOSER — SUCCÈS</strong>"),
      P("Nous te félicitons pour ton professionnalisme, ta rigueur et ton exécution durant l’évaluation. Cette certification confirme que tu maîtrises la structure attendue pour passer au niveau suivant dans ton parcours."),
      P("<strong>Les prochaines étapes</strong>"),
      P("<strong>1. L’onglet « Opportunités » est maintenant débloqué.</strong> Tu y as accès dès aujourd’hui dans l’application Circle. C’est là que tu retrouveras les opportunités des entreprises qui recherchent des closers."),
      P("<strong>2. Une rencontre avec ta coach.</strong> Avec ta coach, vous allez faire le point sur ton parcours et bâtir ton plan de match pour la suite : comment te positionner, quelles opportunités viser et comment te préparer pour tes premières entrevues."
        + (r.m4_debut ? ` Ta rencontre est prévue le <strong>${dateM4(new Date(r.m4_debut))}</strong>.` : "")
        + (r.objectif ? " <strong>" + esc(String(r.objectif)) + "</strong>" : "")),
      P("Tu trouveras en pièce jointe ta certification de Closer."),
      P("Bon succès!"),
      `<p style="margin:0;">Cordialement,<br>L’équipe SHECLOSES</p>`,
    ].join("")),
  };
  if (r.type === "setting") {
    const pts = (r.points ?? []).filter((n: number) => POINTS[n]).map((n: number) => `<p style="margin:0 0 6px 0;"><strong>${POINTS[n][0]}</strong></p>` + P(POINTS[n][1])).join("");
    return {
      sujet: "Résultat — Examen Pratique Setting (Certification SHECLOSES) | REPRISE",
      html: enveloppe([
        P(`Bonjour ${prenom},`),
        P("Merci encore pour ta présence à l’appel d’examen et pour l’énergie que tu as mise dans ta pratique jusqu’à maintenant."),
        P("Après l’analyse de ton examen pratique de setting, la décision est : <strong>reprise requise dans les 7 prochains jours.</strong>"),
        P("Je veux vraiment que tu le voies comme une étape de progression et non comme un échec. Tu es en train d’apprendre une compétence qui demande plus que de connaître un script : elle demande de la compréhension, de la présence, du contrôle et de la précision. Dans ton cas, on voit qu’il y a du potentiel, mais certains points doivent être solidifiés avant qu’on puisse valider la certification."),
        P("<strong>Voici les principaux ajustements à travailler avant ton prochain examen :</strong>"),
        pts,
        P("<strong>En résumé :</strong><br>Tu es sur la bonne voie, mais pour qu’on puisse valider ton examen, on doit sentir plus de compréhension derrière ta structure, plus de profondeur dans ton questionnement et plus de contrôle dans la manière dont tu guides l’appel."),
        P("<strong>Prochaine étape</strong><br>Ton focus cette semaine, c’est d’assister à un appel Zoom d’analyse et de mises en situation, offert aux plages horaires suivantes :"),
        `<ul style="margin:0 0 16px 0;padding-left:28px;"><li>Lundi : 9 h et 11 h</li><li>Mardi : 19 h</li><li>Mercredi : 11 h</li><li>Vendredi : 9 h et 11 h</li><li>Samedi : 10 h</li></ul>`,
        P("Pendant cet appel, on va :"),
        `<ul style="margin:0 0 16px 0;padding-left:28px;"><li>revoir la structure en temps réel</li><li>identifier exactement ce qui te fait perdre des points</li><li>corriger tes réflexes sur des situations concrètes</li><li>te montrer quoi ajuster pour que ton prochain examen soit beaucoup plus solide.</li></ul>`,
        P("Ton seul objectif avant de refaire une demande d’examen : être présente au Zoom, prendre des notes et appliquer les corrections qui te seront données."),
        P("Tu peux retrouver les liens Zoom via l’onglet « Calendrier » dans l’application Circle."),
        P("Après un appel de groupe, tu pourras reprendre ta pratique avec les bons ajustements et soumettre une nouvelle demande d’accès à l’examen avec le lien ci-dessous. Je te recommande de le faire dans un maximum de 7 jours pendant que tout est encore frais et que tes corrections sont claires."),
        P(`<a href="${FORM_SETTING}" style="color:#1155cc;">Faire une nouvelle demande d’accès à l’examen</a>`),
        P("Si tu as une question, tu peux simplement répondre à ce courriel et on va te guider pour la suite."),
        `<p style="margin:0;">Cordialement,<br>L’équipe She Closes</p>`,
      ].join("")),
    };
  }
  // Reprise closing : les raisons numérotées si elles sont là, sinon le texte général (ou l'objectif écrit à la main)
  const ptsClosing = (r.points ?? []).filter((n: number) => POINTS_CLOSING[n]);
  const raisons = ptsClosing.length
    ? P("<strong>Voici les principaux ajustements à travailler avant ton prochain examen :</strong>")
      + ptsClosing.map((n: number) => `<p style="margin:0 0 6px 0;"><strong>${POINTS_CLOSING[n][0]}</strong></p>` + P(POINTS_CLOSING[n][1])).join("")
      + (r.objectif ? P(esc(String(r.objectif))) : "")
    : P(r.objectif ? esc(String(r.objectif)) : OBJECTIF_CLOSING);
  return {
    sujet: "Évaluation SHECLOSES — Closing | Décision : Reprise requise",
    html: enveloppe([
      P(`Bonjour ${prenom},`),
      P("Merci encore pour ta présence à l’appel d’examen et pour l’effort que tu as mis dans ta pratique."),
      P("Après analyse de ton examen pratique de closing, la décision est une <strong>reprise requise dans les 7 prochains jours.</strong>"),
      P("Je veux surtout que tu le prennes comme une bonne nouvelle : ça veut simplement dire qu’il te manque quelques ajustements pour atteindre le standard de façon constante et c’est exactement ce qu’on va venir solidifier ensemble."),
      raisons,
      P("Avant de refaire une demande d’examen je te demande d’être présente au Zoom et de prendre des notes sur tes corrections."),
      P("Tu peux retrouver les liens Zoom via l’onglet « Calendrier » dans l’application Circle."),
      P("Après un appel de groupe, tu pourras reprendre ta pratique avec les bons ajustements et soumettre une nouvelle demande d’accès à l’examen à l’aide de ce lien ci-dessous."),
      P(`<a href="${LIEN_CLOSING}" style="color:#1155cc;">Faire une nouvelle demande d’accès à l’examen</a>`),
      P("Si tu as une question, réponds directement à ce courriel et on te guidera."),
      `<p style="margin:0;">Cordialement,<br>L’équipe SHECLOSES</p>`,
    ].join("")),
  };
}

// ---------- Lecture du récap ----------
type Ligne = { nomRecap: string; decision: "reussi" | "reprise"; points: number[]; typeEntete: string; m4: string | null };
function lireRecap(brut: string): Ligne[] {
  const t = brut.replace(/:white_check_mark:|:heavy_check_mark:|✔️|✔/g, "✅").replace(/:x:|:heavy_multiplication_x:|✖️|✖/g, "❌")
    .replace(/<@[^>]+>/g, "").replace(/\*/g, "");
  let typeCourant = /closing/i.test(t) && !/setting/i.test(t) ? "closing" : /setting/i.test(t) && !/closing/i.test(t) ? "setting" : "";
  const res: Ligne[] = [];
  for (const l of t.split(/\n+/)) {
    if (!/[✅❌]/.test(l)) {
      if (/closing/i.test(l)) typeCourant = "closing"; else if (/setting/i.test(l)) typeCourant = "setting";
      continue;
    }
    const i = l.search(/[✅❌]/);
    let nom = l.slice(0, i).replace(/\(.*?\)/g, "").replace(/^[\s•\-–*·>]+/, "").replace(/[:;,.\s]+$/, "").trim();
    const apres = l.slice(i + 1).replace(/\(.*?\)/g, " ");
    if (!nom) nom = apres.replace(/[✅❌]/g, "").split(/[(:]/)[0].trim();
    if (!nom || nom.split(/\s+/).length > 6 || norm(nom).length < 3) continue;
    const decision = l.includes("✅") && !l.includes("❌") ? "reussi" : "reprise";
    // Numéros 1 à 8 : le type (setting 1-6, closing 1-8) est validé une fois l'élève retrouvée
    const points = decision === "reprise" ? [...new Set((apres.match(/\b[1-8]\b/g) ?? []).map(Number))].sort((a, b) => a - b) : [];
    res.push({ nomRecap: nom, decision, points, typeEntete: typeCourant, m4: decision === "reussi" ? choixM4(l.slice(i + 1)) : null });
  }
  return res;
}

async function trouverEleve(nomRecap: string, typeEntete: string) {
  const depuis = new Date(Date.now() - 150 * 86400000).toISOString();
  const { data } = await sb.from("examen_demandes").select("type, nom, email, demande_le").gte("demande_le", depuis).order("demande_le", { ascending: false });
  let cands = (data ?? []).filter(d => memeNom(nomRecap, d.nom));
  if (typeEntete) { const t = cands.filter(c => c.type === typeEntete); if (t.length) cands = t; }
  const emails = [...new Set(cands.map(c => c.email.toLowerCase()))];
  if (emails.length === 1) { const c = cands[0]; return { nom: titre(c.nom), email: c.email.toLowerCase(), type: typeEntete || c.type, source: "demande" }; }
  if (emails.length > 1) {
    const noms = [...new Set(cands.map(c => norm(c.nom)))];
    if (noms.length === 1) { const c = cands[0]; return { nom: titre(c.nom), email: c.email.toLowerCase(), type: typeEntete || c.type, source: "demande (plus récente)" }; }
    return { probleme: `plusieurs élèves possibles (${[...new Set(cands.map(c => titre(c.nom)))].join(", ")})` };
  }
  // Pas de demande d'examen connue : on cherche la fiche dans GHL
  const contacts = (await contactsGhl(nomRecap)).filter((c: any) => c.email && memeNom(nomRecap, [c.firstName, c.lastName].filter(Boolean).join(" ") || c.contactName || c.name || ""));
  const uniq = [...new Map(contacts.map((c: any) => [String(c.email).toLowerCase(), c])).values()];
  if (uniq.length === 1) {
    const c: any = uniq[0];
    return { nom: titre([c.firstName, c.lastName].filter(Boolean).join(" ") || c.contactName || nomRecap), email: String(c.email).toLowerCase(), type: typeEntete || "setting", source: "ghl" };
  }
  if (uniq.length > 1) return { probleme: "plusieurs fiches GHL possibles" };
  return { probleme: "aucune demande d'examen ni fiche GHL trouvée" };
}

// ---------- Préparation d'un lot ----------
async function preparer(textRecap: string, ts: string, auteur: string) {
  if (!/exam/i.test(textRecap) || /approuv|valuation de|résultats d.examen|courriel d.examen non envoy/i.test(textRecap)) return { ok: true, action: "ignore" };
  const lignes = lireRecap(textRecap);
  if (!lignes.length) return { ok: true, action: "ignore" };
  if (ts) {
    const { data: deja } = await sb.from("examen_lots").select("id").eq("slack_ts", ts).maybeSingle();
    if (deja) return { ok: true, action: "deja_traite" };
  }
  const { data: lot, error } = await sb.from("examen_lots").insert({ slack_ts: ts || null, auteur }).select("id, jeton").single();
  if (error) throw new Error(error.message);
  try {
    return await remplirLot(lot, lignes);
  } catch (e) {
    await sb.from("examen_lots").delete().eq("id", lot.id); // on pourra relancer le même récap
    throw e;
  }
}

async function remplirLot(lot: { id: string; jeton: string }, lignes: Ligne[]) {
  const sortie: string[] = []; let aEnvoyer = 0;
  for (const l of lignes) {
    const e: any = await trouverEleve(l.nomRecap, l.typeEntete);
    const ligne: any = { lot_id: lot.id, nom_recap: l.nomRecap, decision: l.decision, points: l.points.length ? l.points : null };
    if (e.probleme) {
      await sb.from("examen_resultats").insert({ ...ligne, statut: "probleme", probleme: e.probleme });
      sortie.push(`⚠️ ${l.nomRecap} — ${e.probleme} : à faire à la main`);
      continue;
    }
    Object.assign(ligne, { nom: e.nom, email: e.email, type: e.type });
    // Garder seulement les numéros qui existent pour ce type d'examen (setting 1-6, closing 1-8)
    const max = MAX_POINT[e.type] ?? 5;
    const points = l.points.filter(n => n >= 1 && n <= max);
    const ignores = l.points.filter(n => n > max);
    ligne.points = points.length ? points : null;
    if (l.decision === "reussi") {
      const { data: avant } = await sb.from("examen_resultats").select("id").eq("email", e.email).eq("type", e.type).eq("decision", "reussi").in("statut", ["envoye", "programme"]).limit(1);
      if (avant?.length) {
        await sb.from("examen_resultats").insert({ ...ligne, statut: "deja_envoye" });
        sortie.push(`↩️ ${e.nom} — diplôme ${e.type} déjà envoyé, ignorée`);
        continue;
      }
      const url = await publierPdf(e.nom, e.type);
      let infoBalance = "";
      if (e.type === "closing") {
        ligne.m4_choix = l.m4;
        infoBalance += l.m4 ? ` · 📅 _M4 ${CRENEAUX_M4[l.m4].label} (booké à l'envoi)_` : " · ⚠️ _pas de choix M4 (mardi ou mercredi) : à booker à la main_";
        const b = await balanceEleve(e.nom, e.email);
        ligne.balance_ht = b.balance;
        infoBalance += b.balance > 0
          ? ` · 💳 _balance ${argent(b.balance)} + tx : version « Opportunités après paiement »_`
          : b.note ? ` · ⚠️ _${b.note}_` : "";
      }
      await sb.from("examen_resultats").insert({ ...ligne, pdf_url: url });
      sortie.push(`✅ *${e.nom}* — ${e.type} — diplôme · <${url}|aperçu>${e.source === "ghl" ? " _(trouvée dans GHL : vérifie setting/closing)_" : ""}${infoBalance}`);
      aEnvoyer++;
    } else if (e.type === "setting" && !(points.length >= 1)) {
      await sb.from("examen_resultats").insert({ ...ligne, statut: "probleme", probleme: "reprise setting sans points" });
      sortie.push(`⚠️ ${e.nom} — reprise setting sans points (1 à 6) : republie « ${l.nomRecap} ❌ 1 2 4 » dans un nouveau récap d'examen`);
    } else {
      await sb.from("examen_resultats").insert(ligne);
      const noms = e.type === "setting" ? NOMS_POINTS : NOMS_POINTS_CLOSING;
      const pts = points.length ? ` — raisons ${points.map(n => `${n} (${noms[n]})`).join(", ")}`
        : e.type === "closing" ? " — _aucune raison (1 à 8) : le courriel aura le texte général_" : "";
      const nbAvert = e.type === "setting" && (points.length < 2 || points.length > 4) ? ` _(${points.length} point${points.length > 1 ? "s" : ""} : on en choisit normalement 2 à 4)_` : "";
      const avert = nbAvert + (ignores.length ? ` _(numéro${ignores.length > 1 ? "s" : ""} ${ignores.join(", ")} ignoré${ignores.length > 1 ? "s" : ""} : le ${e.type} va de 1 à ${max})_` : "");
      sortie.push(`❌ *${e.nom}* — ${e.type} — reprise${pts}${avert}`);
      aEnvoyer++;
    }
  }
  const lien = `${FONCTION}?envoyer=${lot.id}&t=${lot.jeton}`;
  const msg = [`🎓 *Résultats d'examen prêts* — vérifie les noms avant l'envoi`, ...sortie,
    aEnvoyer ? `👉 <${lien}|Envoyer les ${aEnvoyer} courriel${aEnvoyer > 1 ? "s" : ""}> (ils partiront 3 h après le clic)` : "Rien à envoyer automatiquement."].join("\n\n");
  return { ok: true, action: "pret", lot: lot.id, a_envoyer: aEnvoyer, message_slack: msg };
}

// ---------- Envoi (3 h après le clic) ----------
const DELAI_H = 3;
const heureFr = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Toronto", hour: "numeric", minute: "2-digit" }).format(d).replace(":", " h ");

// Clic sur « Envoyer » : les courriels sont programmés pour partir 3 h plus tard
async function programmer(lotId: string, jeton: string) {
  const { data: lot } = await sb.from("examen_lots").select("id, jeton").eq("id", lotId).maybeSingle();
  if (!lot || lot.jeton !== jeton) return texte("Lien invalide.", 403);
  const quand = new Date(Date.now() + DELAI_H * 3600000);
  const { data: items } = await sb.from("examen_resultats").update({ statut: "programme", envoyer_a: quand.toISOString() })
    .eq("lot_id", lotId).eq("statut", "pret").select("nom, decision, type");
  if (!items?.length) {
    const { data: deja } = await sb.from("examen_resultats").select("envoyer_a").eq("lot_id", lotId).eq("statut", "programme").limit(1);
    if (deja?.length) return texte(`⏰ Ces courriels sont déjà programmés pour ${heureFr(new Date(deja[0].envoyer_a))}. Rien d'autre à faire.`);
    return texte("✅ Ces courriels ont déjà été envoyés. Rien d'autre à faire.");
  }
  await sb.from("examen_lots").update({ statut: "programme" }).eq("id", lotId);
  const annuler = `${FONCTION}?annuler=${lotId}&t=${jeton}`;
  const liste = items.map(r => `• ${r.nom} — ${r.decision === "reussi" ? "diplôme " + r.type : "reprise " + r.type}`).join("\n\n");
  return texte(`⏰ ${items.length} courriel${items.length > 1 ? "s" : ""} programmé${items.length > 1 ? "s" : ""} pour ${heureFr(quand)} (dans ${DELAI_H} h).\n\n${liste}\n\nPour annuler avant l'envoi, ouvre ce lien :\n${annuler}`);
}

async function annulerLot(lotId: string, jeton: string) {
  const { data: lot } = await sb.from("examen_lots").select("id, jeton").eq("id", lotId).maybeSingle();
  if (!lot || lot.jeton !== jeton) return texte("Lien invalide.", 403);
  const { data: items } = await sb.from("examen_resultats").update({ statut: "pret", envoyer_a: null }).eq("lot_id", lotId).eq("statut", "programme").select("id");
  await sb.from("examen_lots").update({ statut: "pret" }).eq("id", lotId);
  return texte(items?.length ? `🛑 Envoi annulé (${items.length} courriel${items.length > 1 ? "s" : ""}). Rien n'est parti. Tu peux recliquer sur « Envoyer » dans Slack plus tard.` : "Rien à annuler : ces courriels sont déjà partis ou n'étaient pas programmés.");
}

async function envoyerUn(r: any) {
  const c = (await contactsGhl(r.email)).find((x: any) => String(x.email ?? "").toLowerCase() === r.email);
  if (!c) throw new Error("fiche GHL introuvable pour ce courriel");
  // Balance recalculée juste avant l'envoi (un paiement a pu entrer depuis la préparation)
  if (r.type === "closing" && r.decision === "reussi") {
    const b = await balanceEleve(r.nom, r.email);
    r.balance_ht = b.balance;
    if (r.id) await sb.from("examen_resultats").update({ balance_ht: b.balance }).eq("id", r.id);
    if (r.m4_choix && CRENEAUX_M4[r.m4_choix]) {
      if (!r.m4_debut) {
        try {
          const m4 = await bookerM4(c.id, r.nom, r.m4_choix);
          r.m4_rdv_id = m4.id; r.m4_debut = m4.debut.toISOString();
          if (r.id) await sb.from("examen_resultats").update({ m4_rdv_id: r.m4_rdv_id, m4_debut: r.m4_debut }).eq("id", r.id);
        } catch (e) {
          console.error("EXAMENS M4 non booké", r.nom, String(e));
          await fetch(ALERTE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
            text: `⚠️ *M4 non booké* — *${r.nom}* (${r.email}) — ${CRENEAUX_M4[r.m4_choix].label}\nRaison : ${String(e).replace(/^Error:\s*/, "").slice(0, 200)}\nLe courriel de réussite part sans date : booke son M4 à la main dans GHL (Meeting #4).` }) }).catch(() => {});
        }
      }
    }
  }
  const { sujet, html } = courriel(r);
  await ghl(`/conversations/messages`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "Email", contactId: c.id, subject: sujet, html, ...(r.pdf_url ? { attachments: [r.pdf_url] } : {}) }) });
}

// ---------- Alerte Slack quand un courriel ne part pas ----------
function raisonLisible(err: string): { raison: string; quoiFaire: string } {
  if (/UNSUBSCRIBED|unsubscribed/i.test(err)) return {
    raison: "elle est désabonnée des courriels dans GHL (DND)",
    quoiFaire: "Ouvre sa fiche dans GHL, retire le DND sur les courriels, puis clique sur « Renvoyer ».",
  };
  if (/DND|do not disturb/i.test(err)) return {
    raison: "le DND est activé sur sa fiche GHL",
    quoiFaire: "Ouvre sa fiche dans GHL, retire le DND, puis clique sur « Renvoyer ».",
  };
  if (/introuvable/i.test(err)) return {
    raison: "aucune fiche GHL n'a ce courriel",
    quoiFaire: "Vérifie son courriel dans GHL (fiche absente ou courriel différent), corrige-le, puis clique sur « Renvoyer ».",
  };
  if (/invalid|bounce|not a valid/i.test(err)) return {
    raison: "son adresse courriel est invalide ou rejetée",
    quoiFaire: "Corrige son courriel dans GHL, puis clique sur « Renvoyer ».",
  };
  return {
    raison: `erreur GHL (${err.replace(/^Error:\s*/, "").slice(0, 160)})`,
    quoiFaire: "Réessaie avec « Renvoyer » ; si ça bloque encore, envoie-lui son résultat à la main.",
  };
}

async function alerter(r: any, err: string) {
  try {
    const { data: lot } = await sb.from("examen_lots").select("jeton").eq("id", r.lot_id).maybeSingle();
    const { raison, quoiFaire } = raisonLisible(err);
    const quoi = r.decision === "reussi" ? `diplôme ${r.type}` : `reprise ${r.type}`;
    const lignes = [
      `⚠️ *Courriel non envoyé* — *${r.nom}* (${r.email}) — ${quoi}`,
      `Raison : ${raison}.`,
      quoiFaire,
    ];
    if (lot?.jeton) lignes.push(`👉 <${FONCTION}?renvoyer=${r.id}&t=${lot.jeton}|Renvoyer le courriel>`);
    await fetch(ALERTE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: lignes.join("\n") }) });
  } catch (e) {
    console.error("EXAMENS alerte Slack échouée", String(e));
  }
}

// Clic sur « Renvoyer » dans l'alerte : on renvoie tout de suite ce courriel-là
async function renvoyer(id: string, jeton: string) {
  const { data: r } = await sb.from("examen_resultats").select("id, lot_id, nom, statut").eq("id", id).maybeSingle();
  if (!r) return texte("Lien invalide.", 403);
  const { data: lot } = await sb.from("examen_lots").select("jeton").eq("id", r.lot_id).maybeSingle();
  if (!lot || lot.jeton !== jeton) return texte("Lien invalide.", 403);
  if (r.statut === "envoye") return texte(`✅ Le courriel de ${r.nom} est déjà parti. Rien d'autre à faire.`);
  if (r.statut !== "erreur") return texte(`Le courriel de ${r.nom} n'est pas en erreur (statut : ${r.statut}). Rien à renvoyer.`);
  await sb.from("examen_resultats").update({ statut: "programme", envoyer_a: new Date().toISOString(), probleme: null }).eq("id", id).eq("statut", "erreur");
  await envoyerDus();
  const { data: apres } = await sb.from("examen_resultats").select("statut, probleme").eq("id", id).maybeSingle();
  if (apres?.statut === "envoye") return texte(`✅ Courriel renvoyé à ${r.nom}. C'est réglé.`);
  const { raison, quoiFaire } = raisonLisible(String(apres?.probleme ?? ""));
  return texte(`❌ Toujours bloqué pour ${r.nom} : ${raison}.\n\n${quoiFaire}\n\nRecharge ce lien quand c'est réglé.`);
}

// Appelé toutes les 5 minutes (cron) : envoie ce qui est arrivé à l'heure
async function envoyerDus() {
  const { data: items } = await sb.from("examen_resultats").select("*").eq("statut", "programme").lte("envoyer_a", new Date().toISOString());
  let ok = 0, ko = 0; const lots = new Set<string>();
  for (const r of items ?? []) {
    const { data: pris } = await sb.from("examen_resultats").update({ statut: "envoye", envoye_le: new Date().toISOString() }).eq("id", r.id).eq("statut", "programme").select("id");
    if (!pris?.length) continue;
    lots.add(r.lot_id);
    try { await envoyerUn(r); ok++; }
    catch (e) {
      await sb.from("examen_resultats").update({ statut: "erreur", probleme: String(e).slice(0, 300), envoye_le: null }).eq("id", r.id);
      console.error("EXAMENS erreur envoi", r.nom, String(e)); ko++;
      await alerter(r, String(e));
    }
  }
  for (const id of lots) {
    const { data: reste } = await sb.from("examen_resultats").select("statut").eq("lot_id", id).in("statut", ["programme", "erreur"]);
    const encore = (reste ?? []).some(x => x.statut === "programme"), erreurs = (reste ?? []).some(x => x.statut === "erreur");
    if (!encore) await sb.from("examen_lots").update({ statut: erreurs ? "partiel" : "envoye", envoye_le: new Date().toISOString() }).eq("id", id);
  }
  if (ok || ko) console.log("EXAMENS envoi programmé", ok, ko);
  return { ok: true, envoyes: ok, erreurs: ko };
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const q = url.searchParams;
  if (q.get("envoyer")) return await programmer(q.get("envoyer")!, q.get("t") ?? "");
  if (q.get("annuler")) return await annulerLot(q.get("annuler")!, q.get("t") ?? "");
  if (q.get("renvoyer")) return await renvoyer(q.get("renvoyer")!, q.get("t") ?? "");
  if (q.get("key") !== CLE) return new Response("Non autorisé", { status: 401 });
  if (q.get("run") === "1") return json(await envoyerDus());
  if (q.get("test_m4") === "1") {
    const cal = await ghl(`/calendars/${CAL_M4}`, { headers: CAL_AUTH }).then(j => ({ ok: true, nom: j?.calendar?.name, duree: j?.calendar?.slotDuration, unite: j?.calendar?.slotDurationUnit })).catch(e => ({ ok: false, erreur: String(e).slice(0, 300) }));
    // Appel vide : 422/400 = permission OK (rien n'est créé), 401/403 = la clé ne peut pas créer de rendez-vous
    const ecriture = await fetch(GHL + "/calendars/events/appointments", { method: "POST", headers: { ...H, ...CAL_AUTH, "Content-Type": "application/json" }, body: "{}" })
      .then(async r => ({ status: r.status, reponse: (await r.text()).slice(0, 300) }));
    const maintenant = new Date(Date.now() + 12 * 3600000);
    return json({ calendrier: cal, ecriture, prochains: { mardi: dateM4(prochainCreneau("mardi", maintenant)), mercredi: dateM4(prochainCreneau("mercredi", maintenant)) } });
  }
  if (q.get("test_alerte") === "1") {
    await fetch(ALERTE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: q.get("texte") ?? "Test" }) });
    return json({ ok: true });
  }

  try {
    if (q.get("setup") === "modele") {
      const r = await fetch(q.get("url")!);
      if (!r.ok) return json({ ok: false, erreur: `téléchargement ${r.status}` });
      const { error } = await sb.storage.from(BUCKET).upload(`modeles/${q.get("type")}.png`, new Uint8Array(await r.arrayBuffer()), { contentType: "image/png", upsert: true });
      return json({ ok: !error, erreur: error?.message });
    }
    if (q.get("setup") === "police") {
      for (const u of POLICES) {
        const r = await fetch(u);
        if (!r.ok) continue;
        const b = new Uint8Array(await r.arrayBuffer());
        const { error } = await sb.storage.from(BUCKET).upload("modeles/OpenSans-Regular.ttf", b, { contentType: "font/ttf", upsert: true });
        return json({ ok: !error, source: u, taille: b.length, erreur: error?.message });
      }
      return json({ ok: false, erreur: "aucune source de police" });
    }
    if (q.get("apercu") === "1") {
      const b = await certificat(q.get("nom") ?? "Angélique Mandeville", q.get("type") ?? "setting");
      let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
      return json({ ok: true, pdf: btoa(s) });
    }
    if (q.get("lire") === "1") return json({ lignes: lireRecap(await req.text()) });
    if (q.get("courriel") === "1") return json(courriel({ nom: q.get("nom") ?? "Marie Test", type: q.get("type") ?? "setting", decision: q.get("decision") ?? "reussi", objectif: q.get("objectif") ?? null, balance_ht: Number(q.get("balance") ?? 0), m4_debut: q.get("m4") ?? null, points: (q.get("points") ?? "").split(",").filter(Boolean).map(Number) }));

    const brut = await req.text();
    let corps = brut;
    try { const j = JSON.parse(brut); if (j && typeof j === "object") corps = String(j.text ?? j.texte ?? ""); } catch (_) { /* texte brut */ }
    const res = await preparer(corps, q.get("ts") ?? "", q.get("user") ?? "");
    console.log("EXAMENS", JSON.stringify({ action: (res as any).action, a_envoyer: (res as any).a_envoyer }));
    return json(res);
  } catch (e) {
    console.error("EXAMENS erreur", String(e));
    return json({ ok: false, message_slack: `❌ Résultats d'examen : erreur (${String(e).slice(0, 200)}). Envoie les courriels à la main pour ce récap.` });
  }
});


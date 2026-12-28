// Synchro des rendez-vous CSM de GHL vers la plateforme (Suivi CSM).
// Clé GHL : secret GHL_CLE_APPELS (intégration privée « Claude - Appels setting », lecture seule :
//   calendars.readonly, calendars/events.readonly, contacts.readonly, users.readonly).
// GET ?key=...                 -> synchro complète : rendez-vous, contacts, liaison aux fiches, application
// GET ?key=...&appliquer=0     -> synchro sans appliquer les changements aux fiches CSM
// Appelée toutes les 30 minutes par pg_cron (tâche « ghl-csm-rdv »).
import { createClient } from "jsr:@supabase/supabase-js@2";

const CLE = "Gc-bq9UAmr5aBeSoYCAbNWKD4RuH5QC2li4";
const LOC = "12gIO1TjZqYY0QiI1wEH";
const GHL = "https://services.leadconnectorhq.com";
const CALENDRIERS: Record<string, string> = {
  "5d72r87tWQmFauMsytCB": "onboarding", // Onboarding
  "gXL9ttUym1Zpu5bIOD9Y": "m2",         // Meeting #2
  "2rvSeSDTnR8HawGPACDf": "m3",         // Meeting #3
  "csi9WXLrDrOYXHVhgUhA": "m4",         // Meeting #4
  "5kF9eU6UDn7QYjBNHLSc": "autre",      // meeting avec Jacinthe
};
const JOUR = 86_400_000;
const PASSE_J = 150;   // fenêtre de synchro : 150 jours en arrière
const FUTUR_J = 120;   // et 120 jours en avant
const CONTACTS_PAR_TOUR = 120;

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const attendre = (ms: number) => new Promise(r => setTimeout(r, ms));

async function ghl(chemin: string, version = "2021-04-15"): Promise<any> {
  const jeton = Deno.env.get("GHL_CLE_APPELS");
  if (!jeton) throw new Error("secret GHL_CLE_APPELS manquant");
  for (let essai = 0; essai < 4; essai++) {
    const r = await fetch(`${GHL}${chemin}`, { headers: { Authorization: `Bearer ${jeton}`, Version: version, Accept: "application/json" } });
    if (r.status === 429) { await attendre(2000 * (essai + 1)); continue; }
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GHL ${r.status} ${chemin.split("?")[0]} : ${(await r.text()).slice(0, 200)}`);
    return await r.json();
  }
  throw new Error("GHL : trop de demandes (429)");
}

async function synchroRendezVous() {
  const maintenant = Date.now();
  const debut = maintenant - PASSE_J * JOUR, fin = maintenant + FUTUR_J * JOUR;
  const resume: Record<string, number> = {};
  for (const [cal, etape] of Object.entries(CALENDRIERS)) {
    const r = await ghl(`/calendars/events?locationId=${LOC}&calendarId=${cal}&startTime=${debut}&endTime=${fin}`);
    const evenements = (r?.events ?? []) as any[];
    const lignes = evenements.filter(e => e.id && e.startTime).map(e => ({
      id: e.id,
      calendar_id: cal,
      etape,
      contact_id: e.contactId ?? null,
      titre: e.title ?? null,
      debut: e.startTime,
      statut: e.deleted ? "supprime" : (e.appointmentStatus ?? e.appoinmentStatus ?? null),
      assigned_user_id: e.assignedUserId ?? null,
      ajoute_le: e.dateAdded ?? null,
      maj_ghl: e.dateUpdated ?? null,
      synchro_le: new Date().toISOString(),
    }));
    for (let i = 0; i < lignes.length; i += 500) {
      const { error } = await sb.from("csm_rdv_ghl").upsert(lignes.slice(i, i + 500), { onConflict: "id" });
      if (error) throw new Error(error.message);
    }
    // Rendez-vous disparus de GHL dans la fenêtre (supprimés) : on les marque « supprime »
    const vus = new Set(lignes.map(l => l.id));
    const existants: string[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await sb.from("csm_rdv_ghl").select("id")
        .eq("calendar_id", cal).neq("statut", "supprime")
        .gte("debut", new Date(debut).toISOString()).lte("debut", new Date(fin).toISOString())
        .order("id").range(de, de + 999);
      if (error) throw new Error(error.message);
      for (const x of data ?? []) existants.push((x as any).id);
      if (!data || data.length < 1000) break;
    }
    const disparus = existants.filter(id => !vus.has(id));
    if (disparus.length) await sb.from("csm_rdv_ghl").update({ statut: "supprime" }).in("id", disparus);
    resume[etape] = lignes.length;
  }
  return resume;
}

async function synchroContacts() {
  // Contacts des rendez-vous qu'on ne connaît pas encore
  // Lecture par pages de 1000 (limite de Supabase)
  const tous: string[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("csm_rdv_ghl").select("contact_id").not("contact_id", "is", null).order("id").range(de, de + 999);
    if (error) throw new Error(error.message);
    for (const x of data ?? []) tous.push((x as any).contact_id);
    if (!data || data.length < 1000) break;
  }
  const ids = [...new Set(tous)];
  const connus = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await sb.from("ghl_contacts_csm").select("contact_id").in("contact_id", ids.slice(i, i + 500));
    for (const x of data ?? []) connus.add((x as any).contact_id);
  }
  const aChercher = ids.filter(id => !connus.has(id)).slice(0, CONTACTS_PAR_TOUR);
  for (const id of aChercher) {
    const r = await ghl(`/contacts/${id}`, "2021-07-28");
    const c = r?.contact ?? {};
    const nom = c.name || [c.firstName, c.lastName].filter(Boolean).join(" ") || null;
    await sb.from("ghl_contacts_csm").upsert({ contact_id: id, nom, email: c.email ?? null, telephone: c.phone ?? null, cherche_le: new Date().toISOString() }, { onConflict: "contact_id" });
    await attendre(120);
  }
  return { nouveaux: aChercher.length, restants: Math.max(0, ids.length - connus.size - aChercher.length) };
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  if (u.searchParams.get("key") !== CLE) return rep({ erreur: "non autorisé" }, 401);
  try {
    const rendezVous = await synchroRendezVous();
    const contacts = await synchroContacts();
    const { data: lies, error: e1 } = await sb.rpc("lier_rdv_ghl_clients");
    if (e1) throw new Error(e1.message);
    let appliques = null;
    if (u.searchParams.get("appliquer") !== "0") {
      const { data, error } = await sb.rpc("appliquer_rdv_ghl");
      if (error) throw new Error(error.message);
      appliques = data;
    }
    return rep({ ok: true, rendezVous, contacts, lies, appliques });
  } catch (e) {
    return rep({ ok: false, erreur: String((e as Error).message ?? e) }, 500);
  }
});

'use server'

// Onglet « Faire » de la recherche : Claude transforme la commande en actions,
// la personne confirme, la plateforme les fait et montre la preuve (avant → après).

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { SCHEMA_GESTION, SCHEMA_ADMIN } from '@/lib/schemaPortail'
import {
  OUTILS, CHAMP_ETAPE, CHAMPS_FICHE, NOM_STATUT, decrire, actionValide,
  type Action, type Plan, type EtapePlan, type ChoixCliente, type Preuve,
} from '@/lib/commandes'
import {
  updateMeetingDone, updateMissed, updateMeeting, updateOnboardingDate, toggleMilestone,
  updateStatus, updateNotes, creerTache, updateTheory, updateCsmId,
} from '@/app/(portal)/csm/actions'

const MODELES = ['claude-sonnet-5-5', 'claude-sonnet-4-6']
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

async function moi() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('full_name, role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])].map(String)
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) throw new Error('Les commandes sont réservées à la gestion.')
  const toutes = roles.includes('admin') || roles.includes('head_csm')
  return { id: user.id, nom: String(p?.full_name ?? ''), toutes, admin: roles.includes('admin') }
}

/** Noms qui ressemblent à celui écrit (fautes de frappe) : le plus proche seul s'il se démarque, sinon les choix. */
async function nomsProches(nom: string): Promise<{ nom: string; score: number }[]> {
  const { data } = await createAdminClient().rpc('recherche_clientes_floue', { q: nom.trim(), nb: 6 })
  const l = ((data ?? []) as { nom: string; score: number }[]).filter(x => x.score >= 0.35)
  if (l.length && l[0].score >= 0.55 && (l.length === 1 || l[0].score - l[1].score >= 0.12)) return [l[0]]
  return l
}

/** Trouve les fiches CSM qui correspondent au nom écrit dans la commande. */
async function trouverClientes(nom: string, userId: string, toutes: boolean): Promise<ChoixCliente[]> {
  const mots = norm(nom).split(' ').filter(m => m.length >= 2)
  if (!mots.length) return []
  const db = createAdminClient()
  let q = db.from('csm_clients').select('id, name, email, enrollment_date, status').ilike('name', `%${mots.sort((a, b) => b.length - a.length)[0]}%`).limit(60)
  if (!toutes) q = q.eq('csm_id', userId)
  const { data } = await q
  let l = (data ?? []).filter(c => { const n = norm(c.name ?? ''); return mots.every(m => n.includes(m)) })
  if (!l.length) {
    // Nom mal écrit : on cherche les noms qui ressemblent
    const proches = await nomsProches(nom)
    if (proches.length) {
      let q2 = db.from('csm_clients').select('id, name, email, enrollment_date, status').in('name', proches.map(p => p.nom))
      if (!toutes) q2 = q2.eq('csm_id', userId)
      const { data: d2 } = await q2
      l = (d2 ?? []).sort((a, b) => proches.findIndex(p => p.nom === a.name) - proches.findIndex(p => p.nom === b.name))
      if (proches.length === 1) l = l.slice(0, 1)
    }
  }
  const exact = l.filter(c => norm(c.name ?? '') === norm(nom))
  return (exact.length === 1 ? exact : l).slice(0, 6).map(c => ({
    id: c.id, nom: c.name, sous: [c.email, c.enrollment_date && `inscrite le ${c.enrollment_date}`, c.status !== 'active' && c.status].filter(Boolean).join(' · '),
  }))
}

type Bloc = { type: string; id?: string; name?: string; input?: Record<string, unknown>; text?: string }
const LECTURE = new Set(['infos_cliente', 'chiffres_periode', 'recurrents_en_retard', 'requete_sql'])

async function appelClaude(apiKey: string, systeme: string, messages: unknown[], choix: 'any' | 'auto') {
  let derniere = ''
  for (const modele of MODELES) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: modele, max_tokens: 2500, system: systeme, tools: OUTILS, tool_choice: { type: choix }, messages }),
    })
    if (res.ok) return (await res.json()) as { content: Bloc[]; stop_reason: string }
    derniere = `${res.status} ${(await res.text()).slice(0, 200)}`
  }
  // Diagnostic sans révéler la clé : son début (format) et sa longueur
  const brute = process.env.ANTHROPIC_API_KEY ?? ''
  const diag = `clé lue : ${brute.slice(0, 13)}… (${brute.length} caractères${brute !== brute.trim() ? ', espaces autour' : ''}${/^["']/.test(brute) ? ', guillemets' : ''}), projet Vercel : ${process.env.VERCEL_URL ?? 'inconnu'}`
  throw new Error(`Je n’ai pas pu comprendre la commande (${derniere}). ${diag}`)
}

/** Lecture seule : la fiche complète d'une cliente (ou la liste des clientes possibles). */
async function infosCliente(nom: string, liens: { nom: string; href: string }[]) {
  const db = createAdminClient()
  const { data: trouvees } = await db.rpc('recherche_clientes', { q: nom.trim(), nb: 6 })
  let l = (trouvees ?? []) as { nom: string; email: string | null; derniere: string | null }[]
  if (!l.length) {
    // Nom mal écrit : on cherche les noms qui ressemblent
    const proches = await nomsProches(nom)
    l = proches.map(p => ({ nom: p.nom, email: null, derniere: null }))
  }
  if (!l.length) return { trouvee: false, message: `Aucune cliente trouvée pour « ${nom} », même en cherchant les noms qui ressemblent.` }
  const exacte = l.filter(c => norm(c.nom) === norm(nom))
  const choisie = exacte.length === 1 ? exacte[0] : l.length === 1 ? l[0] : null
  const corrige = choisie && norm(choisie.nom) !== norm(nom)
  if (!choisie) return { trouvee: false, plusieurs: l.map(c => ({ nom: c.nom, courriel: c.email, derniere_activite: c.derniere })) }
  const [{ data: fiche }, { data: remb }] = await Promise.all([
    db.rpc('fiche_cliente', { n: choisie.nom }),
    db.from('remboursements').select('date_vente, date_remboursement, montant_vente, montant_paye, montant_rembourse, categorie, raison').ilike('client_name', choisie.nom),
  ])
  liens.push({ nom: choisie.nom, href: `/fiche?nom=${encodeURIComponent(choisie.nom)}` })
  return { trouvee: true, nom: choisie.nom, nom_ecrit_corrige: corrige ? `« ${nom} » compris comme « ${choisie.nom} »` : undefined, fiche, remboursements: remb ?? [], note: 'Montants en $ ; remboursements : montant_rembourse taxes incluses.' }
}

/** Lecture seule : les chiffres d'argent d'une période. */
async function chiffresPeriode(debut: string, fin: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) return { erreur: 'Dates invalides' }
  const db = createAdminClient()
  const [{ data: c }, { data: r }] = await Promise.all([
    db.from('cash_entries').select('collected, montant_courant, close_type, notes, client_name').gte('entry_date', debut).lte('entry_date', fin).limit(10000),
    db.from('remboursements').select('montant_rembourse').gte('date_remboursement', debut).lte('date_remboursement', fin),
  ])
  const l = (c ?? []) as Record<string, unknown>[]
  const rec = (e: Record<string, unknown>) => e.close_type === 'recurring' || String(e.notes ?? '').startsWith('Récurrent') || String(e.notes ?? '').startsWith('Versement')
  const alv = (e: Record<string, unknown>) => String(e.client_name ?? '').toLowerCase().startsWith('alveo')
  const somme = (x: Record<string, unknown>[], k = 'collected') => Math.round(x.reduce((s, e) => s + (Number(e[k]) || 0), 0))
  const ok = l.filter(e => e.close_type !== 'refund')
  const ventes = ok.filter(e => !rec(e) && !alv(e)), recs = ok.filter(e => rec(e) && !alv(e)), alveo = ok.filter(alv)
  return {
    periode: { debut, fin }, cash_collecte: somme(ok),
    nouvelles_ventes: { nombre: ventes.length, collecte: somme(ventes), valeur_vendue: somme(ventes, 'montant_courant') },
    versements_recurrents: { nombre: recs.length, montant: somme(recs) },
    depots_alveo: { nombre: alveo.length, montant: somme(alveo) },
    remboursements: { nombre: (r ?? []).length, montant_avant_taxes: Math.round((r ?? []).reduce((s, x) => s + (Number(x.montant_rembourse) || 0), 0) / 1.14975) },
  }
}

/** Lecture seule : les versements récurrents en retard. */
async function recurrentsEnRetard(quand: string) {
  const db = createAdminClient()
  const auj = todayQC()
  const { data } = await db.from('recurring_occurrences')
    .select('id, date_attendue, montant_attendu, recu, montant_recu, recurring_deals!inner(client_name, actif, closer_id, methode_paiement, sans_relance, profiles!recurring_deals_closer_id_fkey(full_name))')
    .eq('recurring_deals.actif', true).order('date_attendue').limit(200)
    .gte('date_attendue', quand === 'en_retard' ? '2000-01-01' : auj)
    .lte('date_attendue', quand === 'semaine' ? new Date(Date.parse(auj) + 7 * 86400000).toISOString().slice(0, 10) : auj)
    .or(quand === 'en_retard' ? 'recu.eq.false' : 'recu.eq.false,recu.eq.true')
  const ids = (data ?? []).map(o => o.id)
  const { data: rel } = ids.length ? await db.from('relances_recurrents').select('occurrence_id, niveau').in('occurrence_id', ids) : { data: [] }
  const lignes = (data ?? []).map(o => {
    const d = o.recurring_deals as unknown as { client_name: string; methode_paiement: string | null; sans_relance: boolean | null; profiles: { full_name: string } | null }
    const r = (rel ?? []).filter(x => x.occurrence_id === o.id)
    return {
      cliente: d.client_name, montant: Number(o.montant_attendu), date_prevue: o.date_attendue, recu: !!o.recu, montant_recu: o.montant_recu,
      jours_de_retard: Math.round((Date.parse(auj) - Date.parse(o.date_attendue)) / 86400000),
      relances_envoyees: r.length, closer: d.profiles?.full_name ?? null, methode: d.methode_paiement, sans_relance: !!d.sans_relance,
    }
  })
  const choisies = quand === 'en_retard' ? lignes.filter(l => !l.recu && l.date_prevue < auj) : lignes
  return { quand, nombre: choisies.length, recus: choisies.filter(l => l.recu).length, total: Math.round(choisies.reduce((s, l) => s + l.montant, 0) * 100) / 100, versements: choisies }
}

/** Lecture seule : une requête SELECT sur les tables permises (rôle de base de données sans droit d'écriture). */
async function requeteSql(sql: string, admin: boolean) {
  const { data, error } = await createAdminClient().rpc(admin ? 'requete_lecture_admin' : 'requete_lecture_gestion', { q: sql })
  if (error) return { erreur: error.message, conseil: 'Corrige la requête (noms de tables et colonnes des instructions) et réessaie.' }
  const lignes = (data ?? []) as unknown[]
  return { lignes: lignes.length, resultat: lignes, tronque: lignes.length >= 300 }
}

const CONVENTIONS = `Règles des données (PostgreSQL) :
- Dates au fuseau de Québec. Montants en dollars canadiens.
- cash_entries : un encaissement par ligne. collected = cash collecté, montant_courant = valeur vendue. Nouvelle vente : close_type null ou 'financement', notes qui ne commencent pas par 'Récurrent' ni 'Versement', client_name qui ne commence pas par 'alveo'. close_type 'recurring' (ou notes 'Récurrent…'/'Versement…') = versement récurrent reçu. client_name commençant par 'alveo' = dépôt Alveo. close_type 'refund' = vente remboursée (collected remis à 0). closed_by / set_by = id dans v_equipe.
- recurring_deals = plans de versements (actif, montant_mensuel, versements_total, closer_id). recurring_occurrences = un versement prévu par ligne (recurring_deal_id, date_attendue, montant_attendu, recu, montant_recu, date_recue). Prévision à collecter = occurrences non reçues (recu = false) des plans actifs dans la période.
- paiements_recus = virements Interac reçus (payeur, montant_ttc, date_recue, statut).
- remboursements : montant_rembourse taxes incluses (diviser par 1.14975 pour avant taxes).
- csm_clients = fiche de chaque élève (enrollment_date, status, onboarding/m2/m3/m4 _date et _done, cert_setter_done, cert_closer_done, opportunity_setter/closer = placée, csm_id).
- closer_entries / setter_entries = statistiques quotidiennes par membre (user_id, entry_date). rdv_closers = RDV à l'agenda des closers.
- objectifs_vente : periode ('jour','semaine','mois','annee'), debut, user_id ; debut 1970-01-01 = objectif standard.
- v_equipe(id, full_name, role, roles, active) pour les noms de l'équipe.
- Nom d'une personne : compare avec norm_nom(colonne) ILIKE '%' || norm_nom('nom') || '%'.
- Agrège dans la requête (sum, count, group by, date_trunc) ; 300 lignes au plus.`

/** Étape 1 : comprendre la commande. Une question reçoit sa réponse tout de suite ; une action est proposée (rien n'est fait). */
async function planifier(texte: string): Promise<Plan> {
  const m = await moi()
  const t = texte.trim().slice(0, 1000)
  if (!t) throw new Error('Écris une commande.')
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('Clé API Anthropic manquante (ANTHROPIC_API_KEY).')

  const systeme = `Tu es l'assistant du portail interne de She Closes (suivi des clientes d'un programme de formation en vente).
Aujourd'hui : ${todayQC()} (Québec). La personne qui écrit : ${m.nom}.
Deux sortes de demandes :
1. Une QUESTION : trouve l'information toi-même avant de répondre. Outils rapides : infos_cliente (tout sur une cliente), chiffres_periode, recurrents_en_retard. Pour tout le reste (prévisions, un mois futur, listes, classements, une table précise), écris une requête avec requete_sql. Tu peux enchaîner plusieurs requêtes. Ne dis jamais qu'un outil ne permet pas de répondre si une requête peut le faire.
2. Une ACTION sur une fiche : un appel d'outil par action, dans l'ordre, en gardant le nom de la cliente tel qu'écrit.
Rencontres : onboarding (M1), M2, M3, M4. « Placée » = accès Opportunités (setter ou closer).
Dates relatives (demain, lundi prochain, ce mois-ci) : convertis en AAAA-MM-JJ.
Si on demande de faire un remboursement, de modifier la paie ou un paiement, d'envoyer un courriel, ou quelque chose qu'aucun outil ne fait, utilise pas_possible.
Pour répondre à une question : en français, tutoiement, court et direct. Commence par la réponse (ex. « Julie Roy a payé 3 450 $ : … »). Détaille les paiements en liste (date, montant, méthode). Montants au format 1 234 $, dates au format 12 déc. 2026. N'invente rien : si l'information n'est pas dans les données, dis-le. Si plusieurs clientes correspondent, nomme-les et demande laquelle. Si le nom écrit a été corrigé (nom_ecrit_corrige), dis-le en une courte phrase au début. Ne montre jamais le SQL.\n\n${CONVENTIONS}\n\nTables disponibles :\n${m.admin ? SCHEMA_GESTION + '\n' + SCHEMA_ADMIN : SCHEMA_GESTION}\nLa personne écrit vite, avec des fautes (ex. « reccurings », « recurent », « paié ») : comprends l'intention sans le faire remarquer.`

  const messages: unknown[] = [{ role: 'user', content: t }]
  const liens: { nom: string; href: string }[] = []
  let rep = await appelClaude(apiKey, systeme, messages, 'any')

  for (let tour = 0; tour < 7; tour++) {
    const appels = rep.content.filter(b => b.type === 'tool_use')
    const refus = appels.find(b => b.name === 'pas_possible')
    if (refus) return { texte: t, etapes: [], impossible: String(refus.input?.raison ?? 'Je ne peux pas faire ça d’ici.') }
    const lectures = appels.filter(b => LECTURE.has(String(b.name)))
    const actions = appels.filter(b => !LECTURE.has(String(b.name)))

    // Des actions à proposer : on s'arrête là (les lectures demandées en même temps sont ignorées)
    if (actions.length) {
      const etapes: EtapePlan[] = []
      for (const [i, b] of actions.entries()) {
        const action = { outil: b.name, ...(b.input ?? {}) } as Record<string, unknown>
        if (action.outil === 'fixer_date_rencontre' && action.date === '') action.date = null
        if (!actionValide(action)) { etapes.push({ cle: `e${i}`, action: action as Action, description: 'Action mal comprise', cliente: null, choix: [], erreur: 'Je n’ai pas compris cette partie de la commande.' }); continue }
        const choix = await trouverClientes(action.cliente, m.id, m.toutes)
        etapes.push({
          cle: `e${i}`, action, cliente: choix.length === 1 ? choix[0] : null, choix: choix.length > 1 ? choix : [],
          description: decrire(action, choix.length === 1 ? choix[0].nom : action.cliente),
          erreur: choix.length === 0 ? `Aucune fiche CSM trouvée pour « ${action.cliente} »${m.toutes ? '' : ' parmi tes clientes'}.` : undefined,
        })
      }
      return { texte: t, etapes }
    }

    // Que des lectures : on les fait et on redonne les résultats à Claude
    if (lectures.length) {
      const resultats = await Promise.all(lectures.map(async b => {
        const x = b.input ?? {}
        const contenu = b.name === 'infos_cliente' ? await infosCliente(String(x.cliente ?? ''), liens)
          : b.name === 'requete_sql' ? await requeteSql(String(x.sql ?? ''), m.admin)
          : b.name === 'recurrents_en_retard' ? await recurrentsEnRetard(String(x.quand ?? 'en_retard'))
          : await chiffresPeriode(String(x.debut ?? ''), String(x.fin ?? ''))
        return { type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(contenu).slice(0, 60000) }
      }))
      messages.push({ role: 'assistant', content: rep.content }, { role: 'user', content: resultats })
      rep = await appelClaude(apiKey, systeme, messages, 'auto')
      continue
    }

    // Une réponse écrite
    const reponse = rep.content.filter(b => b.type === 'text').map(b => b.text).join('').trim()
    if (reponse) {
      await createAdminClient().from('commandes').insert({ user_id: m.id, texte: t, actions: null, resultat: { reponse } })
      return { texte: t, etapes: [], reponse, liens }
    }
    break
  }
  return { texte: t, etapes: [], impossible: 'Je n’ai trouvé aucune action ni réponse pour cette demande.' }
}

/** En production, une erreur lancée arrive masquée au navigateur : on la renvoie comme message lisible. */
export async function planifierCommande(texte: string): Promise<Plan> {
  try { return await planifier(texte) } catch (e) {
    console.error('[commandes]', e)
    return { texte, etapes: [], impossible: `Erreur : ${e instanceof Error ? e.message : String(e)}` }
  }
}

const lisible = (k: string, v: unknown, noms: Map<string, string>) => {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'oui' : 'non'
  if (k === 'status') return NOM_STATUT[v as keyof typeof NOM_STATUT] ?? String(v)
  if (k === 'theory_pct') return `${v} %`
  if (k === 'csm_id') return noms.get(String(v)) ?? 'autre CSM'
  const s = String(v)
  return s.length > 120 ? '…' + s.slice(-117) : s
}

/** Étape 2 : faire les actions confirmées et rapporter la preuve de chacune. */
export async function executerCommande(texte: string, etapes: { cle: string; action: Action; clienteId: string }[]): Promise<Preuve[]> {
  let m: Awaited<ReturnType<typeof moi>>
  try { m = await moi() } catch (e) {
    return etapes.map(x => ({ cle: x.cle, ok: false, description: decrire(x.action, x.action.cliente), changements: [], erreur: e instanceof Error ? e.message : 'Erreur', le: new Date().toISOString() }))
  }
  const db = createAdminClient()
  const { data: profils } = await db.from('profiles').select('id, full_name, roles')
  const noms = new Map((profils ?? []).map(p => [String(p.id), String(p.full_name ?? '?')]))
  const preuves: Preuve[] = []

  for (const e of etapes.slice(0, 10)) {
    const a = e.action
    const le = new Date().toISOString()
    try {
      if (!actionValide(a)) throw new Error('Action invalide')
      let q = db.from('csm_clients').select('*').eq('id', e.clienteId)
      if (!m.toutes) q = q.eq('csm_id', m.id)
      const { data: avant } = await q.maybeSingle()
      if (!avant) throw new Error('Cliente introuvable ou pas dans tes clientes')
      const cliente = { id: avant.id as string, nom: avant.name as string, sous: '' }
      let tache: { titre: string; echeance: string } | null = null

      switch (a.outil) {
        case 'marquer_rencontre': {
          const num = a.rencontre === 'onboarding' ? 'onboarding' as const : Number(a.rencontre.slice(1)) as 2 | 3 | 4
          const numManque = a.rencontre === 'onboarding' ? 1 as const : Number(a.rencontre.slice(1)) as 2 | 3 | 4
          if (a.etat === 'faite') await updateMeetingDone(cliente.id, num, true)
          else if (a.etat === 'manquee') { await updateMissed(cliente.id, numManque, true); if (num === 'onboarding') await updateMeetingDone(cliente.id, num, false) }
          else { await updateMeetingDone(cliente.id, num, false); await updateMissed(cliente.id, numManque, false) }
          break
        }
        case 'fixer_date_rencontre':
          if (a.rencontre === 'onboarding') await updateOnboardingDate(cliente.id, a.date)
          else await updateMeeting(cliente.id, Number(a.rencontre.slice(1)) as 2 | 3 | 4, { date: a.date })
          break
        case 'cocher_etape':
          await toggleMilestone(cliente.id, CHAMP_ETAPE[a.etape] as Parameters<typeof toggleMilestone>[1], a.valeur)
          break
        case 'changer_statut': await updateStatus(cliente.id, a.statut); break
        case 'ajouter_note': {
          const jour = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'America/Toronto' }).format(new Date())
          const ligne = `[${jour} · ${m.nom.split(' ')[0]}] ${a.texte.trim()}`
          await updateNotes(cliente.id, avant.notes ? `${avant.notes}\n${ligne}` : ligne)
          break
        }
        case 'creer_tache':
          await creerTache(cliente.id, a.titre, a.echeance)
          tache = { titre: a.titre.trim(), echeance: a.echeance }
          break
        case 'progression_theorie': await updateTheory(cliente.id, a.pourcentage); break
        case 'assigner_csm': {
          const cible = (profils ?? []).find(p => ((p.roles ?? []) as string[]).some(r => r === 'csm' || r === 'head_csm') && norm(String(p.full_name ?? '')).includes(norm(a.csm)))
          if (!cible) throw new Error(`Aucune CSM trouvée pour « ${a.csm} »`)
          await updateCsmId(cliente.id, String(cible.id))
          break
        }
      }

      // Preuve : la fiche relue après l'action, champ par champ
      const { data: apres } = await db.from('csm_clients').select('*').eq('id', cliente.id).single()
      const changements = Object.keys(CHAMPS_FICHE)
        .filter(k => JSON.stringify(avant[k] ?? null) !== JSON.stringify(apres?.[k] ?? null))
        .map(k => ({ champ: CHAMPS_FICHE[k], avant: lisible(k, avant[k], noms), apres: lisible(k, apres?.[k], noms) }))
      if (tache) {
        const { data: t } = await db.from('csm_tasks').select('title, due_date, created_at').eq('csm_client_id', cliente.id).eq('title', tache.titre).order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (t) changements.push({ champ: 'Nouvelle tâche', avant: '—', apres: `${t.title} · échéance ${t.due_date}` })
      }
      preuves.push({ cle: e.cle, ok: true, description: decrire(a, cliente.nom), cliente, changements, le })
    } catch (x) {
      preuves.push({ cle: e.cle, ok: false, description: decrire(a, a.cliente), changements: [], erreur: x instanceof Error ? x.message : 'Erreur', le })
    }
  }

  await db.from('commandes').insert({ user_id: m.id, texte: texte.slice(0, 1000), actions: etapes, resultat: preuves })
  return preuves
}

'use server'

// Onglet « Faire » de la recherche : Claude transforme la commande en actions,
// la personne confirme, la plateforme les fait et montre la preuve (avant → après).

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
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
  return { id: user.id, nom: String(p?.full_name ?? ''), toutes }
}

/** Trouve les fiches CSM qui correspondent au nom écrit dans la commande. */
async function trouverClientes(nom: string, userId: string, toutes: boolean): Promise<ChoixCliente[]> {
  const mots = norm(nom).split(' ').filter(m => m.length >= 2)
  if (!mots.length) return []
  const db = createAdminClient()
  let q = db.from('csm_clients').select('id, name, email, enrollment_date, status').ilike('name', `%${mots.sort((a, b) => b.length - a.length)[0]}%`).limit(60)
  if (!toutes) q = q.eq('csm_id', userId)
  const { data } = await q
  const l = (data ?? []).filter(c => { const n = norm(c.name ?? ''); return mots.every(m => n.includes(m)) })
  const exact = l.filter(c => norm(c.name ?? '') === norm(nom))
  return (exact.length === 1 ? exact : l).slice(0, 6).map(c => ({
    id: c.id, nom: c.name, sous: [c.email, c.enrollment_date && `inscrite le ${c.enrollment_date}`, c.status !== 'active' && c.status].filter(Boolean).join(' · '),
  }))
}

/** Étape 1 : comprendre la commande et proposer les actions (rien n'est fait). */
export async function planifierCommande(texte: string): Promise<Plan> {
  const m = await moi()
  const t = texte.trim().slice(0, 1000)
  if (!t) throw new Error('Écris une commande.')
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('Clé API Anthropic manquante (ANTHROPIC_API_KEY).')

  const systeme = `Tu es l'assistant du portail interne de She Closes (suivi des clientes d'un programme de formation en vente).
Aujourd'hui : ${todayQC()} (Québec). La personne qui écrit : ${m.nom}.
Transforme la commande en appels d'outils, un par action, dans l'ordre. Garde le nom de la cliente tel qu'écrit.
Rencontres : onboarding (M1), M2, M3, M4. « Placée » = accès Opportunités (setter ou closer).
Dates relatives (demain, lundi prochain) : convertis en AAAA-MM-JJ.
Si la commande demande de l'argent (remboursement, paie, facture, paiement), un courriel ou quelque chose qu'aucun outil ne fait, utilise pas_possible.`

  let json: { content: Array<{ type: string; name?: string; input?: Record<string, unknown> }> } | null = null
  let derniere = ''
  for (const modele of MODELES) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: modele, max_tokens: 1500, system: systeme, tools: OUTILS, tool_choice: { type: 'any' }, messages: [{ role: 'user', content: t }] }),
    })
    if (res.ok) { json = await res.json(); break }
    derniere = `${res.status} ${(await res.text()).slice(0, 200)}`
  }
  if (!json) throw new Error(`Je n’ai pas pu comprendre la commande (${derniere}).`)

  const appels = json.content.filter(b => b.type === 'tool_use')
  const refus = appels.find(b => b.name === 'pas_possible')
  if (refus) return { texte: t, etapes: [], impossible: String(refus.input?.raison ?? 'Je ne peux pas faire ça d’ici.') }

  const etapes: EtapePlan[] = []
  for (const [i, b] of appels.entries()) {
    const action = { outil: b.name, ...(b.input ?? {}) } as unknown
    if (!actionValide(action)) { etapes.push({ cle: `e${i}`, action: action as Action, description: 'Action mal comprise', cliente: null, choix: [], erreur: 'Je n’ai pas compris cette partie de la commande.' }); continue }
    const choix = await trouverClientes(action.cliente, m.id, m.toutes)
    etapes.push({
      cle: `e${i}`, action, cliente: choix.length === 1 ? choix[0] : null, choix: choix.length > 1 ? choix : [],
      description: decrire(action, choix.length === 1 ? choix[0].nom : action.cliente),
      erreur: choix.length === 0 ? `Aucune cliente trouvée pour « ${action.cliente} »${m.toutes ? '' : ' parmi tes clientes'}.` : undefined,
    })
  }
  if (!etapes.length) return { texte: t, etapes: [], impossible: 'Je n’ai trouvé aucune action à faire dans cette commande.' }
  return { texte: t, etapes }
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
  const m = await moi()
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

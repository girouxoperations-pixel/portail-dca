// « Mon plan » : ce qu'une closer ou une setter doit faire aujourd'hui et cette semaine pour atteindre son objectif.
// Tout est calculé à partir de ses vrais chiffres (GHL, Slack, ventes) et de ses taux des 90 derniers jours.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { BlocObjectif, RoleVente } from '@/lib/objectifs'
import type { PlanSemaine } from '@/lib/planSemaine'

type DB = ReturnType<typeof createAdminClient>

const d = (s: string) => new Date(s + 'T00:00:00Z')
const plus = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')
const div = (a: number, b: number) => (b > 0 ? a / b : 0)

export interface Etape { cle: string; label: string; cible: number; reel: number }
export interface Priorite { type: 'rdv' | 'followup' | 'recurrent' | 'noshow' | 'confirmation'; titre: string; detail: string; urgent?: boolean }
export interface JourSemaine { date: string; label: string; cible: number; reel: number; etat: 'passe' | 'aujourdhui' | 'avenir' }

export interface MonPlan {
  role: RoleVente
  heure: number                    // heure actuelle à Toronto (0-23)
  etapes: Etape[]                  // plan du jour, du haut au bas de l'entonnoir
  source: string                   // d'où vient le plan (semaine ou objectif du jour)
  rdvDuJour: { heure: string; prospect: string; statut: string; avec: string }[]
  priorites: Priorite[]
  semaine: JourSemaine[]
  levier: string | null
  engagements: { id: string; semaine: string; liste: { texte: string; fait: boolean }[] } | null
}

type Taux = { appels: number; contacts: number; rdv: number; agenda: number; shows: number; ventes: number }

export async function chargerMonPlan(db: DB, args: {
  membre: { id: string; nom: string; role: RoleVente }
  aujourdhui: string
  blocJour: BlocObjectif
  blocSemaine: BlocObjectif
  plan: PlanSemaine | null
  valeursJour: Record<string, number>
}): Promise<MonPlan> {
  const { membre, aujourdhui, blocJour, blocSemaine, plan, valeursJour } = args
  const closer = membre.role === 'closer'
  const depuis = plus(aujourdhui, -90)
  const heure = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hour: 'numeric', hour12: false }).format(new Date())) % 24
  const dow = d(aujourdhui).getUTCDay()

  const lundi = plus(aujourdhui, -((d(aujourdhui).getUTCDay() + 6) % 7))
  const { data: dernier1a1 } = await db.from('un_a_un').select('id, semaine, engagements').eq('user_id', membre.id).lte('semaine', lundi).order('semaine', { ascending: false }).limit(1).maybeSingle()
  const [{ data: act }, { data: ventes }, { data: rdvs }, { data: profils }, { data: suivis }, { data: occs }] = await Promise.all([
    closer
      ? allRows(db.from('closer_entries').select('user_id, scheduled_calls, show_calls').gte('entry_date', depuis).lt('entry_date', aujourdhui))
      : allRows(db.from('setter_entries').select('user_id, attempts, contacts, rdv_booked, rdv_agenda, showed').gte('entry_date', depuis).lt('entry_date', aujourdhui)),
    allRows(db.from('cash_entries').select('entry_date, closed_by, set_by, close_type, notes').gte('entry_date', depuis).lte('entry_date', aujourdhui).eq('is_refunded', false)),
    db.from('rdv_closers').select('debut, prospect, statut, closer_id, setter_id').eq(closer ? 'closer_id' : 'setter_id', membre.id)
      .gte('debut', new Date(Date.parse(plus(aujourdhui, -3) + 'T05:00:00Z')).toISOString()).order('debut'),
    db.from('profiles').select('id, full_name'),
    closer
      ? db.from('prospect_followups').select('prospect_name, followup_date, done').eq('closer_id', membre.id).eq('done', false).lte('followup_date', aujourdhui).order('followup_date')
      : Promise.resolve({ data: [] as any[] }),
    closer
      ? allRows(db.from('recurring_occurrences').select('date_attendue, montant_attendu, recu, recurring_deals!inner(client_name, closer_id, annule_le, rembourse_le)').lt('date_attendue', aujourdhui).eq('recu', false).gte('date_attendue', plus(aujourdhui, -60)))
      : Promise.resolve({ data: [] as any[] }),
  ])
  const nomDe = new Map(((profils ?? []) as any[]).map(p => [p.id, (p.full_name ?? '').split(' ')[0]]))

  // ── Taux : les siens et ceux de l'équipe (90 jours) ──
  const col = closer ? 'closed_by' : 'set_by'
  const taux = (id: string | null): Taux => {
    const t: Taux = { appels: 0, contacts: 0, rdv: 0, agenda: 0, shows: 0, ventes: 0 }
    for (const e of (act ?? []) as any[]) {
      if (id && e.user_id !== id) continue
      if (closer) { t.agenda += e.scheduled_calls ?? 0; t.shows += e.show_calls ?? 0 }
      else { t.appels += e.attempts ?? 0; t.contacts += e.contacts ?? 0; t.rdv += e.rdv_booked ?? 0; t.agenda += e.rdv_agenda ?? 0; t.shows += e.showed ?? 0 }
    }
    for (const e of (ventes ?? []) as any[]) if (e.entry_date < aujourdhui && !recurrent(e) && (id ? e[col] === id : !!e[col])) t.ventes++
    return t
  }
  const moi = taux(membre.id), equipe = taux(null)

  // ── Ventes à faire par jour : ce qui reste pour la semaine, réparti sur les jours de travail restants ──
  const joursRestants: string[] = []
  for (let j = aujourdhui; j <= blocSemaine.fenetre.fin; j = plus(j, 1)) if (d(j).getUTCDay() !== 0) joursRestants.push(j)
  const ventesSemaine = plan && plan.objectif > 0 && plan.dealsNecessaires !== null ? plan.dealsNecessaires : null
  const ventesJourPlan = ventesSemaine !== null && joursRestants.length ? ventesSemaine / joursRestants.length : null
  const ventesJourObjectif = blocJour.cible.ventes
  const ventesJour = Math.max(ventesJourPlan ?? 0, closer ? ventesJourObjectif : 0)

  // Remonte l'entonnoir avec ses propres taux (ceux de l'équipe s'il n'y a pas assez de données)
  const r = (a: number, b: number, ea: number, eb: number) => (b >= 10 && a > 0 ? a / b : div(ea, eb))
  const etapes: Etape[] = []
  if (closer) {
    const close = r(moi.ventes, moi.shows, equipe.ventes, equipe.shows)
    const show = r(moi.shows, moi.agenda, equipe.shows, equipe.agenda)
    const shows = close ? ventesJour / close : 0
    etapes.push(
      { cle: 'scheduled_calls', label: 'RDV à l’agenda', cible: show ? Math.ceil(shows / show) : 0, reel: valeursJour.scheduled_calls ?? 0 },
      { cle: 'show_calls', label: 'Shows', cible: Math.ceil(shows), reel: valeursJour.show_calls ?? 0 },
      { cle: 'ventes', label: 'Ventes', cible: Math.ceil(ventesJour * 10) / 10, reel: blocJour.reel.ventes },
    )
  } else {
    const parRdv = r(moi.ventes, moi.rdv, equipe.ventes, equipe.rdv)          // ventes par RDV booké
    const booking = r(moi.rdv, moi.contacts, equipe.rdv, equipe.contacts)
    const contact = r(moi.contacts, moi.appels, equipe.contacts, equipe.appels)
    const rdvPlan = parRdv ? ventesJour / parRdv : 0
    const rdv = Math.max(Math.ceil(rdvPlan), blocJour.cible.rdv)
    const contacts = booking ? Math.ceil(rdv / booking) : 0
    if (dow === 1 || dow === 2) etapes.push({ cle: 'confirmations', label: 'Confirmations webi', cible: blocJour.cible.confirmations, reel: valeursJour.confirmations ?? 0 })
    etapes.push(
      { cle: 'attempts', label: 'Appels', cible: contact ? Math.ceil(contacts / contact) : 0, reel: valeursJour.attempts ?? 0 },
      { cle: 'contacts', label: 'Contacts (1 min et +)', cible: contacts, reel: valeursJour.contacts ?? 0 },
      { cle: 'rdv_booked', label: 'RDV bookés', cible: rdv, reel: valeursJour.rdv_booked ?? 0 },
    )
  }
  const source = ventesJourPlan !== null && ventesJourPlan >= (closer ? ventesJourObjectif : 0)
    ? `Pour fermer ta semaine : ${ventesSemaine} vente${(ventesSemaine ?? 0) > 1 ? 's' : ''} sur ${joursRestants.length} jour${joursRestants.length > 1 ? 's' : ''}, selon tes taux des 90 derniers jours.`
    : 'Selon ton objectif du jour.'

  // ── RDV du jour ──
  const debutJour = Date.parse(aujourdhui + 'T05:00:00Z'), finJour = debutJour + 86_400_000
  const hm = (iso: string) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  const rdvDuJour = ((rdvs ?? []) as any[])
    .filter(x => { const t = Date.parse(x.debut); return t >= debutJour && t < finJour && x.statut !== 'cancelled' })
    .map(x => ({ heure: hm(x.debut), prospect: x.prospect ?? 'Prospect', statut: x.statut ?? '', avec: nomDe.get(closer ? x.setter_id : x.closer_id) ?? '' }))

  // ── Priorités ──
  const priorites: Priorite[] = []
  const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d(s))
  if (!closer) {
    const aConfirmer = rdvDuJour.filter(x => x.statut === 'confirmed' || x.statut === 'new' || x.statut === '')
    if (aConfirmer.length) priorites.push({ type: 'confirmation', titre: `Confirmer tes ${aConfirmer.length} RDV d’aujourd’hui`, detail: aConfirmer.map(x => `${x.heure} ${x.prospect}`).join(' · '), urgent: true })
  }
  for (const f of (suivis ?? []) as any[]) {
    priorites.push({ type: 'followup', titre: `Follow-up : ${f.prospect_name}`, detail: f.followup_date < aujourdhui ? `prévu le ${dateC(f.followup_date)} (en retard)` : 'prévu aujourd’hui', urgent: f.followup_date < aujourdhui })
  }
  const noshows = ((rdvs ?? []) as any[]).filter(x => x.statut === 'noshow' && Date.parse(x.debut) < debutJour)
  for (const n of noshows) priorites.push({ type: 'noshow', titre: `Rebooker ${n.prospect ?? 'une prospect'}`, detail: `no-show le ${dateC(new Date(n.debut).toISOString().slice(0, 10))}${!closer && n.closer_id ? ` avec ${nomDe.get(n.closer_id) ?? ''}` : ''}` })
  for (const o of (occs ?? []) as any[]) {
    const rd = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals
    if (!rd || rd.closer_id !== membre.id || rd.annule_le || rd.rembourse_le) continue
    priorites.push({ type: 'recurrent', titre: `Relancer ${rd.client_name}`, detail: `versement de ${Math.round(o.montant_attendu)} $ attendu le ${dateC(o.date_attendue)}`, urgent: o.date_attendue < plus(aujourdhui, -7) })
  }

  // ── La semaine, jour par jour (ventes) ──
  const jours = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
  const semaine: JourSemaine[] = []
  const parJourRestant = ventesSemaine !== null && joursRestants.length ? ventesSemaine / joursRestants.length : null
  for (let j = blocSemaine.fenetre.debut; j <= blocSemaine.fenetre.fin; j = plus(j, 1)) {
    if (d(j).getUTCDay() === 0) continue
    const reel = ((ventes ?? []) as any[]).filter(e => e.entry_date === j && !recurrent(e) && e[col] === membre.id).length
    const etat = j < aujourdhui ? 'passe' : j === aujourdhui ? 'aujourdhui' : 'avenir'
    semaine.push({ date: j, label: `${jours[d(j).getUTCDay()]} ${d(j).getUTCDate()}`, reel, etat, cible: etat === 'passe' ? 0 : parJourRestant ?? ventesJourObjectif })
  }

  // ── Le levier : l'étape de l'entonnoir où elle est le plus loin de l'équipe ──
  let levier: string | null = null
  const pct = (x: number) => `${Math.round(x * 100)} %`
  const candidats = closer
    ? [
        { nom: 'taux de show', a: div(moi.shows, moi.agenda), e: div(equipe.shows, equipe.agenda), n: moi.agenda, conseil: 'confirme chaque RDV la veille et le matin même, avec un rappel personnel' },
        { nom: 'taux de closing', a: div(moi.ventes, moi.shows), e: div(equipe.ventes, equipe.shows), n: moi.shows, conseil: 'réécoute tes derniers appels non closés dans l’analyseur et travaille la conclusion' },
      ]
    : [
        { nom: 'taux de contact', a: div(moi.contacts, moi.appels), e: div(equipe.contacts, equipe.appels), n: moi.appels, conseil: 'appelle les nouveaux leads dans les 5 minutes et varie tes heures d’appel' },
        { nom: 'taux de booking', a: div(moi.rdv, moi.contacts), e: div(equipe.rdv, equipe.contacts), n: moi.contacts, conseil: 'propose toujours deux plages horaires précises au lieu de demander quand elle est disponible' },
        { nom: 'show de tes RDV', a: div(moi.shows, moi.agenda), e: div(equipe.shows, equipe.agenda), n: moi.agenda, conseil: 'envoie un texto de confirmation personnel la veille de chaque RDV' },
      ]
  const pire = candidats.filter(c => c.n >= 20 && c.a > 0 && c.e > 0 && c.a < c.e * 0.85).sort((x, y) => x.a / x.e - y.a / y.e)[0]
  if (pire) {
    const haut = etapes.find(e => e.cle === (closer ? 'scheduled_calls' : 'attempts'))
    const gain = haut && haut.cible ? Math.round(haut.cible * (1 - pire.a / pire.e)) : 0
    levier = `Ton ${pire.nom} est à ${pct(pire.a)}, contre ${pct(pire.e)} pour l’équipe. C’est ton plus gros levier : ${pire.conseil}.${gain > 0 ? ` À ${pct(pire.e)}, il te faudrait environ ${gain} ${closer ? 'RDV' : 'appels'} de moins par jour pour le même résultat.` : ''}`
  } else if (candidats.every(c => c.n >= 20 && c.a >= c.e)) {
    levier = 'Tes taux sont égaux ou meilleurs que ceux de l’équipe à chaque étape. Ton levier, c’est le volume : garde le rythme d’activité de ton plan.'
  }

  const engagements = dernier1a1 && Array.isArray(dernier1a1.engagements) && dernier1a1.engagements.length
    ? { id: dernier1a1.id as string, semaine: dernier1a1.semaine as string, liste: dernier1a1.engagements as { texte: string; fait: boolean }[] }
    : null
  return { role: membre.role, heure, etapes, source, rdvDuJour, priorites, semaine, levier, engagements }
}

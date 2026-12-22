// Mode réunion du matin (admins) : une diapositive pour l'équipe, puis une par fille,
// avec sa semaine et son mois face à ses objectifs et ce qu'il lui faut faire pour les atteindre.
import { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'
import { todayQC } from '@/lib/dates'
import { fenetre, cibleDe, chargerDonnees, reelDe, joursKPI, resumeKPI, type ObjectifRow, type RoleVente } from '@/lib/objectifs'
import { chargerVersements, chargerCashParDeal, planSemaine } from '@/lib/planSemaine'
import ReunionView, { type DiapoMembre, type Taux } from '@/components/dashboard/ReunionView'

const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')

/** Jours de travail restants (lundi à samedi), aujourd'hui inclus, jusqu'à `fin`. */
function joursTravail(de: string, fin: string) {
  let n = 0
  for (let j = de; j <= fin; j = plus(j, 1)) if (new Date(j + 'T00:00:00Z').getUTCDay() !== 0) n++
  return n
}

export default async function Reunion() {
  const db = createAdminClient()
  const aujourdhui = todayQC()
  const fM = fenetre('mois', aujourdhui, aujourdhui)
  const fS = fenetre('semaine', aujourdhui, aujourdhui)
  const fJ = fenetre('jour', aujourdhui, aujourdhui)
  const depuis = plus(aujourdhui, -90)

  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true)
  const membres = (profils ?? [])
    .filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && (r.includes('closer') || r.includes('setter')) })
    .map(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return { id: p.id as string, nom: (p.full_name ?? '?') as string, role: (r.includes('setter') ? 'setter' : 'closer') as RoleVente } })
    .sort((a, b) => a.role.localeCompare(b.role) || a.nom.localeCompare(b.nom))
  const ids = membres.map(m => m.id)

  const debut = fS.debut < fM.debut ? fS.debut : fM.debut
  const fin = fS.fin > fM.fin ? fS.fin : fM.fin
  const [donnees, { data: objRows }, versSemaine, versMois, cpd, { data: sAct }, { data: cAct }, { data: ventes90 }] = await Promise.all([
    chargerDonnees(db, debut, fin, ids),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').in('user_id', ids).lte('debut', fin),
    chargerVersements(db, fS.debut, fS.fin),
    chargerVersements(db, aujourdhui, fM.fin),
    chargerCashParDeal(db, depuis),
    allRows(db.from('setter_entries').select('user_id, attempts, contacts, rdv_booked, showed').gte('entry_date', depuis).in('user_id', ids)),
    allRows(db.from('closer_entries').select('user_id, scheduled_calls, show_calls').gte('entry_date', depuis).in('user_id', ids)),
    allRows(db.from('cash_entries').select('closed_by, set_by, close_type, notes').gte('entry_date', depuis).eq('is_refunded', false)),
  ])
  const rows = (objRows ?? []) as ObjectifRow[]

  // Taux de conversion des 90 derniers jours, par fille
  const tauxDe = (m: { id: string; role: RoleVente }): Taux => {
    const nv = ((ventes90 ?? []) as any[]).filter(e => !recurrent(e) && (m.role === 'closer' ? e.closed_by : e.set_by) === m.id).length
    if (m.role === 'setter') {
      const t = ((sAct ?? []) as any[]).filter(e => e.user_id === m.id).reduce((a, e) => ({
        appels: a.appels + (e.attempts ?? 0), contacts: a.contacts + (e.contacts ?? 0), rdv: a.rdv + (e.rdv_booked ?? 0), shows: a.shows + (e.showed ?? 0),
      }), { appels: 0, contacts: 0, rdv: 0, shows: 0 })
      return { ...t, ventes: nv }
    }
    const t = ((cAct ?? []) as any[]).filter(e => e.user_id === m.id).reduce((a, e) => ({
      rdv: a.rdv + (e.scheduled_calls ?? 0), shows: a.shows + (e.show_calls ?? 0),
    }), { rdv: 0, shows: 0 })
    return { appels: 0, contacts: 0, ...t, ventes: nv }
  }

  const joursSemaine = joursTravail(aujourdhui, fS.fin)
  const joursMois = joursTravail(aujourdhui, fM.fin)

  const diapos: DiapoMembre[] = membres.map(m => {
    const r = rows.filter(x => x.user_id === m.id)
    const bloc = (f: typeof fM) => ({ fenetre: f, ...cibleDe(f, r), reel: reelDe(donnees, f, m, aujourdhui) })
    const moyenne = (m.role === 'closer' ? cpd.closer : cpd.setter).get(m.id) ?? cpd.equipe
    const bS = bloc(fS), bM = bloc(fM), bJ = bloc(fJ)
    const plan = planSemaine(bS, m, versSemaine, moyenne)
    // Mois : objectif − encaissé − versements encore attendus d'ici la fin du mois
    const col = m.role === 'closer' ? 'closer_id' : 'setter_id'
    const aRecevoirMois = versMois.filter(o => o[col] === m.id && !o.recu).reduce((t, o) => t + o.montant_attendu, 0)
    const resteMois = Math.max(0, bM.cible.cash - bM.reel.cash - aRecevoirMois)
    const dow = new Date(aujourdhui + 'T00:00:00Z').getUTCDay()
    const [jr, jc, jm] = m.role === 'closer' ? [bJ.reel.ventes, bJ.cible.ventes, 'deals']
      : dow === 1 || dow === 2 ? [bJ.reel.confirmations, bJ.cible.confirmations, 'confirmations webi'] : [bJ.reel.rdv, bJ.cible.rdv, 'RDV bookés']
    const kpi = resumeKPI(joursKPI(donnees, m, rows, fM.debut, fM.fin, aujourdhui), fM.debut, fM.fin)
    return {
      membre: m, semaine: bS, mois: bM, plan,
      mois_aRecevoir: Math.round(aRecevoirMois), mois_reste: Math.round(resteMois),
      mois_deals: bM.cible.cash && moyenne > 0 ? Math.ceil(resteMois / moyenne) : null,
      jour: { reel: jr, cible: jc, mot: jm }, kpi, taux: tauxDe(m),
    }
  })

  let cashMois = 0, cashSemaine = 0
  for (const e of donnees.cash) {
    if (e.entry_date >= fM.debut && e.entry_date <= fM.fin) cashMois += e.collected ?? 0
    if (e.entry_date >= fS.debut && e.entry_date <= fS.fin) cashSemaine += e.collected ?? 0
  }
  const closers = diapos.filter(d => d.membre.role === 'closer')

  return (
    <ReunionView
      aujourdhui={aujourdhui}
      joursSemaine={joursSemaine}
      joursMois={joursMois}
      fenetreMois={fM}
      fenetreSemaine={fS}
      equipe={{
        cashMois: Math.round(cashMois), objectifMois: closers.reduce((t, d) => t + d.mois.cible.cash, 0),
        cashSemaine: Math.round(cashSemaine), objectifSemaine: closers.reduce((t, d) => t + d.semaine.cible.cash, 0),
      }}
      diapos={diapos}
    />
  )
}

// Tableau de bord du mois (admins) : l'entreprise et chaque membre de l'équipe de vente face à ses objectifs.
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import {
  fenetre, cibleDe, chargerDonnees, reelDe, joursKPI, resumeKPI,
  type ObjectifRow, type RoleVente,
} from '@/lib/objectifs'
import { chargerVersements, chargerCashParDeal, planSemaine } from '@/lib/planSemaine'
import { allRows } from '@/lib/supabase/fetchAll'
import TableauMoisView, { type LigneMembre, type Prevision } from '@/components/dashboard/TableauMoisView'

const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')

export default async function TableauMois({ mois, prenom }: { mois?: string; prenom: string }) {
  const db = createAdminClient()
  const aujourdhui = todayQC()
  const moisCourant = aujourdhui.slice(0, 7)
  const choisi = mois && /^\d{4}-\d{2}$/.test(mois) && mois <= moisCourant ? mois : moisCourant
  const estCourant = choisi === moisCourant
  const fM = fenetre('mois', estCourant ? aujourdhui : `${choisi}-01`, aujourdhui)
  const fS = fenetre('semaine', aujourdhui, aujourdhui)
  const fJ = fenetre('jour', aujourdhui, aujourdhui)

  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true)
  const membres = (profils ?? [])
    .filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && (r.includes('closer') || r.includes('setter')) })
    .map(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return { id: p.id as string, nom: (p.full_name ?? '?') as string, role: (r.includes('setter') ? 'setter' : 'closer') as RoleVente } })
  const ids = membres.map(m => m.id)

  const debut = estCourant && fS.debut < fM.debut ? fS.debut : fM.debut
  const fin = estCourant && fS.fin > fM.fin ? fS.fin : fM.fin
  const [donnees, { data: objRows }, versements, cpd] = await Promise.all([
    chargerDonnees(db, debut, fin, ids),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').in('user_id', ids).lte('debut', fin),
    estCourant ? chargerVersements(db, fS.debut, fS.fin) : Promise.resolve([]),
    estCourant ? chargerCashParDeal(db, plus(aujourdhui, -90)) : Promise.resolve(null),
  ])
  const rows = (objRows ?? []) as ObjectifRow[]

  const lignes: LigneMembre[] = membres.map(m => {
    const r = rows.filter(x => x.user_id === m.id)
    const bloc = (f: typeof fM) => ({ fenetre: f, ...cibleDe(f, r), reel: reelDe(donnees, f, m, aujourdhui) })
    const bm = bloc(fM)
    const jours = joursKPI(donnees, m, rows, fM.debut, fM.fin, aujourdhui)
    const kpi = resumeKPI(jours, fM.debut, fM.fin)
    const projection = estCourant && fM.ecoules > 0 ? (bm.reel.cash / fM.ecoules) * fM.jours : bm.reel.cash
    let plan = null, jour = null
    if (estCourant && cpd) {
      const moyenne = (m.role === 'closer' ? cpd.closer : cpd.setter).get(m.id) ?? cpd.equipe
      plan = planSemaine(bloc(fS), m, versements, moyenne)
      const bj = bloc(fJ)
      const dow = new Date(aujourdhui + 'T00:00:00Z').getUTCDay()
      const [reel, cible, mot] = m.role === 'closer' ? [bj.reel.ventes, bj.cible.ventes, 'deals']
        : dow === 1 || dow === 2 ? [bj.reel.confirmations, bj.cible.confirmations, 'confirm.'] : [bj.reel.rdv, bj.cible.rdv, 'RDV']
      jour = { reel, cible, mot }
    }
    return { membre: m, mois: bm, kpi, projection, plan, jour }
  })

  // Prévision des 7 prochains jours et capacité des closers
  let prevision: Prevision | null = null
  if (estCourant && cpd) {
    const fin7 = plus(aujourdhui, 6)
    const depuis = plus(aujourdhui, -90)
    const closersIds = membres.filter(m => m.role === 'closer').map(m => m.id)
    const [{ data: agenda }, { data: hist }, { data: ventes90 }] = await Promise.all([
      db.from('agenda_closers').select('jour, user_id, rdv').gte('jour', aujourdhui).lte('jour', fin7),
      allRows(db.from('closer_entries').select('user_id, entry_date, scheduled_calls, show_calls').gte('entry_date', depuis).lt('entry_date', aujourdhui).in('user_id', closersIds)),
      allRows(db.from('cash_entries').select('closed_by, close_type, notes').gte('entry_date', depuis).lt('entry_date', aujourdhui).eq('is_refunded', false)),
    ])
    let joursTravail = 0
    for (let j = aujourdhui; j <= fin7; j = plus(j, 1)) if (new Date(j + 'T00:00:00Z').getUTCDay() !== 0) joursTravail++
    const parCloser = membres.filter(m => m.role === 'closer').map(m => {
      const h = ((hist ?? []) as any[]).filter(e => e.user_id === m.id)
      const prevus = h.reduce((t, e) => t + (e.scheduled_calls ?? 0), 0)
      const shows = h.reduce((t, e) => t + (e.show_calls ?? 0), 0)
      const ventes = ((ventes90 ?? []) as any[]).filter(e => e.closed_by === m.id && !recurrent(e)).length
      // Capacité : ce qu'elle a déjà tenu dans ses journées les plus chargées (90e centile des RDV par jour)
      const parJour = h.map(e => e.scheduled_calls ?? 0).filter(x => x > 0).sort((a, b) => a - b)
      const p90 = parJour.length >= 5 ? parJour[Math.min(parJour.length - 1, Math.floor(parJour.length * 0.9))] : 0
      const rdv = ((agenda ?? []) as any[]).filter(a => a.user_id === m.id).reduce((t, a) => t + a.rdv, 0)
      const tShow = prevus ? shows / prevus : 0, tClose = shows ? ventes / shows : 0
      const ventesPrev = rdv * tShow * tClose
      const cpdC = cpd.closer.get(m.id) ?? cpd.equipe
      return { id: m.id, nom: m.nom, rdv, capacite: p90 * joursTravail, ventes: ventesPrev, cash: ventesPrev * cpdC }
    })
    const sommeP = (k: 'rdv' | 'capacite' | 'ventes' | 'cash') => parCloser.reduce((t, c) => t + c[k], 0)
    const closersL = lignes.filter(l => l.membre.role === 'closer')
    const resteSemaine = closersL.reduce((t, l) => t + (l.plan ? l.plan.reste : 0), 0)
    const resteMois = Math.max(0, closersL.reduce((t, l) => t + l.mois.cible.cash, 0) - closersL.reduce((t, l) => t + l.mois.reel.cash, 0))
    prevision = { jours: 7, joursTravail, rdv: sommeP('rdv'), capacite: sommeP('capacite'), ventes: sommeP('ventes'), cash: sommeP('cash'), resteSemaine, resteMois, parCloser }
  }

  // Entreprise : tout le cash du mois (toutes sources) face à la somme des objectifs des closers
  let cash = 0, ventes = 0
  for (const e of donnees.cash) {
    if (e.entry_date < fM.debut || e.entry_date > fM.fin) continue
    cash += e.collected ?? 0
    if (!recurrent(e)) ventes++
  }
  const closers = lignes.filter(l => l.membre.role === 'closer')
  const objectif = closers.reduce((t, l) => t + l.mois.cible.cash, 0)
  const objectifVentes = closers.reduce((t, l) => t + l.mois.cible.ventes, 0)

  return (
    <TableauMoisView
      prenom={prenom}
      mois={choisi}
      moisCourant={moisCourant}
      fenetreMois={fM}
      semaine={estCourant ? { debut: fS.debut, fin: fS.fin } : null}
      entreprise={{ cash: Math.round(cash), ventes, objectif, objectifVentes }}
      lignes={lignes}
      prevision={prevision}
    />
  )
}

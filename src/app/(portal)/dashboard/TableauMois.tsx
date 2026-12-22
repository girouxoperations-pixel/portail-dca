// Tableau de bord du mois (admins) : l'entreprise et chaque membre de l'équipe de vente face à ses objectifs.
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import {
  fenetre, cibleDe, chargerDonnees, reelDe, joursKPI, resumeKPI,
  type ObjectifRow, type RoleVente,
} from '@/lib/objectifs'
import { chargerVersements, chargerCashParDeal, planSemaine } from '@/lib/planSemaine'
import TableauMoisView, { type LigneMembre } from '@/components/dashboard/TableauMoisView'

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
    />
  )
}

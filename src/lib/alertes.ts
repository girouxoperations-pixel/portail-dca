// Alertes : seulement ce qui demande une action, avec un lien qui y mène.
// Chaque alerte a une clé stable (qui change quand la situation change), pour pouvoir la masquer.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { genPeriodes } from '@/lib/payroll'
import { compterARegler } from '@/lib/rapport'
import { chargerRisques, relanceeRecemment, type ClienteRisque } from '@/lib/risque'
import { aTraiter, type Dossier } from '@/lib/alveoDefauts'

type DB = ReturnType<typeof createAdminClient>

export interface Alerte {
  cle: string
  ton: 'rouge' | 'orange' | 'violet' | 'vert'
  titre: string
  detail: string
  lien: string
  action: string
}

const plus = (s: string, n: number) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const SEUIL_BONUS = 3000            // on prévient quand il reste moins de 3 000 $ avant un palier

export async function chargerAlertes(db: DB, userId: string, role: string, aujourdhui: string): Promise<Alerte[]> {
  const gestion = ['admin', 'csm', 'head_csm'].includes(role)
  const vendeuse = role === 'closer' || role === 'setter'
  const mois = aujourdhui.slice(0, 7)
  const a: Alerte[] = []

  const [{ data: profils }, { data: paliers }, { data: masquees }] = await Promise.all([
    db.from('profiles').select('id, full_name, role, roles, active').eq('active', true),
    db.from('paliers_bonus').select('seuil, closer, setter').eq('actif', true).order('seuil'),
    db.from('alertes_masquees').select('cle').eq('user_id', userId),
  ])

  // ── Bonus proche ─────────────────────────────────────────────────
  const vendeuses = ((profils ?? []) as any[]).filter(p => (p.role === 'closer' || p.role === 'setter') && !(p.roles ?? []).includes('admin'))
  const cibles = gestion ? vendeuses : vendeuses.filter(p => p.id === userId)
  if (cibles.length && (gestion || vendeuse)) {
    const { data: cash } = await allRows(db.from('cash_entries').select('collected, closed_by, set_by').gte('entry_date', `${mois}-01`).lte('entry_date', aujourdhui).eq('is_refunded', false))
    for (const p of cibles) {
      const total = ((cash ?? []) as any[]).filter(e => (p.role === 'closer' ? e.closed_by : e.set_by) === p.id).reduce((t, e) => t + Number(e.collected ?? 0), 0)
      const prochain = ((paliers ?? []) as any[]).find(x => Number(x.seuil) > total && (p.role === 'closer' ? x.closer : x.setter))
      if (!prochain) continue
      const reste = Number(prochain.seuil) - total
      if (reste > SEUIL_BONUS) continue
      const montant = Number(p.role === 'closer' ? prochain.closer : prochain.setter)
      const k = Math.round(Number(prochain.seuil) / 1000)
      a.push({
        cle: `bonus-${p.id}-${mois}-${k}`, ton: 'violet',
        titre: gestion ? `${p.full_name.split(' ')[0]} est à ${argent(reste)} du bonus ${k} k` : `Tu es à ${argent(reste)} du bonus ${k} k`,
        detail: `${argent(total)} ce mois-ci · bonus de ${argent(montant)} au palier de ${argent(Number(prochain.seuil))}`,
        lien: gestion ? `/${p.role}?u=${p.id}` : `/${p.role}`, action: gestion ? 'Voir son suivi' : 'Mon plan',
      })
    }
  }
  if (!gestion) return a.filter(x => !(masquees ?? []).some(m => m.cle === x.cle))

  const admin = role === 'admin'
  const [retardsR, closersR, { data: clotures }, { data: snaps }, { count: aAssocier }, paieR, valR, { data: paiesR }] = await Promise.all([
    allRows(db.from('recurring_occurrences').select('montant_attendu, date_attendue, recurring_deals!inner(client_name, annule_le, rembourse_le)').lt('date_attendue', plus(aujourdhui, -7)).gte('date_attendue', plus(aujourdhui, -90)).eq('recu', false)),
    allRows(db.from('closer_entries').select('entry_date, scheduled_calls, show_calls').gte('entry_date', plus(aujourdhui, -17)).lt('entry_date', aujourdhui)),
    db.from('clotures_mois').select('mois'),
    db.from('cash_monthly_snapshots').select('month_key'),
    db.from('paiements_recus').select('id', { count: 'exact', head: true }).in('statut', ['a_associer', 'backend_a_confirmer', 'ghl_ambigu']),
    allRows(db.from('paye_entries').select('period_label, closer_id, setter_id, csm_id, commission, commission_setter').in('period_label', genPeriodes(new Date(aujourdhui + 'T12:00:00Z')).filter(p => p.end < aujourdhui).slice(0, 2).map(p => p.label))),
    allRows(db.from('paie_validations').select('period_label, user_id, valide_le, approuve_le')),
    db.from('paies').select('period_label, statut'),
  ])

  // ── Même versement prévu dans deux plans (risque de compter un paiement 2 fois) ──
  const { data: prevus } = await allRows(db.from('recurring_occurrences')
    .select('recurring_deal_id, date_attendue, montant_attendu, recu, cash_entry_id, recurring_deals!inner(client_name, is_backend, annule_le, rembourse_le)')
    .gte('date_attendue', plus(aujourdhui, -60)))
  const groupes = new Map<string, { nom: string; date: string; plans: Set<string>; actifs: number }>()
  for (const o of (prevus ?? []) as any[]) {
    const d = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals
    if (!d || d.is_backend || d.annule_le || d.rembourse_le) continue
    const nom = String(d.client_name ?? '').trim()
    const k = `${nom.toLowerCase()}|${o.date_attendue}|${Math.round(Number(o.montant_attendu ?? 0))}`
    const g = groupes.get(k) ?? { nom, date: o.date_attendue, plans: new Set<string>(), actifs: 0 }
    g.plans.add(o.recurring_deal_id)
    // compte seulement ce qui peut encore (ou a déjà) créer une ligne de cash
    if (!o.recu || o.cash_entry_id) g.actifs++
    groupes.set(k, g)
  }
  const doubles = [...groupes.values()].filter(g => g.plans.size > 1 && g.actifs > 1)
  if (doubles.length) {
    const jour = (s: string) => { const [, m, j] = s.split('-').map(Number); return `${j} ${MOIS[m - 1]}` }
    a.push({ cle: `plan-double-${doubles.map(g => `${g.nom}-${g.date}`).join('|')}`, ton: 'rouge',
      titre: doubles.length > 1 ? `${doubles.length} clientes ont deux plans pour le même versement` : `${doubles[0].nom} a deux plans pour le même versement`,
      detail: `${doubles.slice(0, 3).map(g => `${g.nom} (${jour(g.date)})`).join(', ')}${doubles.length > 3 ? '…' : ''}. Garde un seul plan pour ne pas compter le paiement 2 fois dans le cash et la paie.`,
      lien: '/recurrents', action: 'Corriger' })
  }

  // ── Récurrents en retard de plus de 7 jours ──────────────────────
  const retards = ((retardsR.data ?? []) as any[]).filter(o => { const d = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals; return d && !d.annule_le && !d.rembourse_le })
  if (retards.length) {
    const total = retards.reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0)
    const noms = [...new Set(retards.map(o => (Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals).client_name as string))]
    a.push({ cle: `retard-${retards.length}-${Math.round(total)}`, ton: 'orange', titre: `${retards.length} récurrent${retards.length > 1 ? 's' : ''} en retard de plus de 7 jours`,
      detail: `${argent(total)} à aller chercher : ${noms.slice(0, 4).join(', ')}${noms.length > 4 ? '…' : ''}`, lien: '/recurrents', action: 'Relancer' })
  }

  // ── Taux de show en baisse (3 derniers jours comparés aux 14 d'avant) ──
  let p3 = 0, s3 = 0, p14 = 0, s14 = 0
  for (const e of (closersR.data ?? []) as any[]) {
    if (e.entry_date >= plus(aujourdhui, -3)) { p3 += e.scheduled_calls ?? 0; s3 += e.show_calls ?? 0 } else { p14 += e.scheduled_calls ?? 0; s14 += e.show_calls ?? 0 }
  }
  if (p3 >= 8 && p14 >= 20) {
    const r3 = s3 / p3, r14 = s14 / p14
    if (r14 - r3 >= 0.10) a.push({ cle: `show-${aujourdhui}`, ton: 'rouge', titre: `Le taux de show baisse : ${Math.round(r3 * 100)} % sur 3 jours`,
      detail: `Contre ${Math.round(r14 * 100)} % les 2 semaines d'avant. À regarder : confirmations des setters, qualité des leads.`, lien: '/closer', action: 'Voir les closers' })
  }

  // ── Mois prêt à clôturer ─────────────────────────────────────────
  const d = new Date(aujourdhui + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1)
  const moisPrec = d.toISOString().slice(0, 7)
  if (admin && Number(aujourdhui.slice(8, 10)) >= 2 && !(clotures ?? []).some(c => c.mois === moisPrec) && !(snaps ?? []).some(s => s.month_key === moisPrec))
    a.push({ cle: `cloture-${moisPrec}`, ton: 'violet', titre: `${MOIS[Number(moisPrec.slice(5, 7)) - 1].replace(/^./, c => c.toUpperCase())} est prêt à être clôturé`,
      detail: 'Compare le cash du portail aux virements reçus et à QuickBooks, puis verrouille le mois.', lien: `/cash?mois=${moisPrec}`, action: 'Clôturer' })

  // ── Paie terminée à vérifier (Jacinthe) ou à approuver (fondatrices) ──
  const payees = new Set(((paiesR ?? []) as any[]).filter(p => p.statut === 'payee').map(p => p.period_label))
  const parPeriode = new Map<string, Set<string>>()
  for (const l of (paieR.data ?? []) as any[]) {
    if (payees.has(l.period_label)) continue
    const s = parPeriode.get(l.period_label) ?? new Set<string>()
    if (l.closer_id && Number(l.commission)) s.add(l.closer_id)
    if (l.setter_id && Number(l.commission_setter)) s.add(l.setter_id)
    parPeriode.set(l.period_label, s)
  }
  for (const [label, personnes] of parPeriode) {
    const vals = ((valR.data ?? []) as any[]).filter(v => v.period_label === label)
    const aVerifier = [...personnes].filter(id => !vals.some(v => v.user_id === id && v.valide_le)).length
    const aApprouver = [...personnes].filter(id => vals.some(v => v.user_id === id && v.valide_le && !v.approuve_le)).length
    if (role === 'head_csm' && aVerifier) a.push({ cle: `paie-verif-${label}-${aVerifier}`, ton: 'orange', titre: `Paie du ${label} : ${aVerifier} relevé${aVerifier > 1 ? 's' : ''} à vérifier`, detail: 'La période est terminée. Les fondatrices approuvent après ta vérification.', lien: `/payes?p=${encodeURIComponent(label)}`, action: 'Vérifier' })
    if (admin && aApprouver) a.push({ cle: `paie-approb-${label}-${aApprouver}`, ton: 'orange', titre: `Paie du ${label} : ${aApprouver} relevé${aApprouver > 1 ? 's' : ''} à approuver`, detail: 'Jacinthe a vérifié ces relevés.', lien: `/payes?p=${encodeURIComponent(label)}`, action: 'Approuver' })
  }

  // ── Paiements reçus à associer ───────────────────────────────────
  // Rapport du jour : éléments pas encore réglés sur les 7 derniers jours (head CSM et admins)
  if (role === 'head_csm' || role === 'admin') {
    const { n, jours } = await compterARegler(db, aujourdhui).catch(() => ({ n: 0, jours: 0 }))
    if (n) a.push({ cle: `rapport-${aujourdhui}-${n}`, ton: 'orange', titre: `Rapport : ${n} chose${n > 1 ? 's' : ''} à régler`, detail: jours > 1 ? `Sur ${jours} jours pas encore vérifiés.` : 'Sur une journée pas encore vérifiée.', lien: '/rapport', action: 'Voir le rapport' })
  }
  if (aAssocier) a.push({ cle: `associer-${aAssocier}`, ton: 'orange', titre: `${aAssocier} paiement${aAssocier > 1 ? 's' : ''} reçu${aAssocier > 1 ? 's' : ''} à associer`, detail: 'Virements pas encore rattachés à une vente ou à un récurrent.', lien: '/depot', action: 'Associer' })

  // Clientes à risque (rouge) pas encore relancées dans les 3 derniers jours — une CSM voit les siennes
  {
    const { clientes } = await chargerRisques(db).catch(() => ({ clientes: [] as ClienteRisque[] }))
    const siennes = clientes.some(c => c.csmId === userId)
    const rouges = clientes.filter(c => c.niveau === 'rouge' && !relanceeRecemment(c) && (role === 'csm' && siennes ? c.csmId === userId : true))
    if (rouges.length) a.push({ cle: `risque-${aujourdhui}-${rouges.length}`, ton: 'rouge',
      titre: `${rouges.length} cliente${rouges.length > 1 ? 's' : ''} à risque à relancer`,
      detail: `${rouges.slice(0, 3).map(c => c.nom).join(', ')}${rouges.length > 3 ? '…' : ''} : ne se connecte plus, accès pas activé ou paiement en retard.`,
      lien: '/a-risque', action: 'Voir la liste' })
  }

  // Paiements Alveo sautés dont la prochaine action est due
  {
    const { data: dos } = await db.from('alveo_dossiers')
      .select('id, client_name, etape, ouvert_le, derniere_action, entente_le').not('etape', 'in', '(regle,ferme)')
    const dus = aTraiter((dos ?? []) as (Dossier & { id: string })[])
    if (dus.length) a.push({ cle: `alveo-${aujourdhui}-${dus.map(x => `${x.d.id.slice(0, 8)}${x.p!.type}`).join('|')}`.slice(0, 190), ton: 'rouge',
      titre: `${dus.length} paiement${dus.length > 1 ? 's' : ''} Alveo sauté${dus.length > 1 ? 's' : ''} à traiter`,
      detail: dus.slice(0, 3).map(x => `${x.d.client_name} : ${x.p!.label.toLowerCase()}`).join(' · ') + (dus.length > 3 ? '…' : ''),
      lien: dus.length === 1 ? `/paiements-sautes?d=${dus[0].d.id}` : '/paiements-sautes', action: 'Traiter' })
  }

  const ordre = { rouge: 0, orange: 1, violet: 2, vert: 3 }
  return a.filter(x => !(masquees ?? []).some(m => m.cle === x.cle)).sort((x, y) => ordre[x.ton] - ordre[y.ton])
}

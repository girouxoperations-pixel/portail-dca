// Chargement de la vue Objectifs (page Objectifs des admins et tableau de bord « Mon suivi » de chaque fille).
import { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'
import { todayQC } from '@/lib/dates'
import {
  fenetre, cibleDe, rowsMembre, chargerDonnees, reelDe, joursKPI, resumeKPI,
  type BlocObjectif, type ObjectifRow, type RoleVente, type Periode,
} from '@/lib/objectifs'
import { chargerVersements, chargerCashParDeal, planSemaine, type PlanSemaine } from '@/lib/planSemaine'
import { calculerTrophees, calculerRecords, moisAtteints, prochaineAction } from '@/lib/trophees'
import type { Membre, ApercuMembre, Ratios, SuiviKPI, Gamification } from '@/components/objectifs/ObjectifsView'

const PERIODES: Periode[] = ['jour', 'semaine', 'mois', 'annee']

function plus(s: string, n: number) {
  const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10)
}

/** Retourne les props d'ObjectifsView, ou null si la personne n'a pas accès (ni admin ni équipe de vente). */
export async function chargerVueObjectifs({ userId, isAdmin, u, d }: { userId: string; isAdmin: boolean; u?: string; d?: string }) {
  const user = { id: userId }
  const params = { u, d }
  const db = createAdminClient()
  const aujourdhui = todayQC()
  const ref = params.d && /^\d{4}-\d{2}-\d{2}$/.test(params.d) ? params.d : aujourdhui

  // Membres de l'équipe de vente (actives, rôle closer ou setter)
  const { data: profils } = await db.from('profiles')
    .select('id, full_name, role, roles, active')
    .eq('active', true)
  const membres: Membre[] = (profils ?? [])
    .filter(p => {
      const r = [p.role, ...((p.roles ?? []) as string[])]
      return !r.includes('admin') && (r.includes('closer') || r.includes('setter'))
    })
    .map(p => {
      const r = [p.role, ...((p.roles ?? []) as string[])]
      return { id: p.id, nom: p.full_name ?? '?', role: (r.includes('setter') ? 'setter' : 'closer') as RoleVente }
    })
    .sort((a, b) => a.role.localeCompare(b.role) || a.nom.localeCompare(b.nom))

  // Membre affichée : la sienne, ou celle choisie par l'admin
  const moiMembre = membres.find(m => m.id === user.id)
  if (!isAdmin && !moiMembre) {
    return null
  }
  const choisie = isAdmin ? (membres.find(m => m.id === params.u) ?? null) : moiMembre!

  // Fenêtres et données (une seule plage qui couvre semaine, mois et année)
  const fenetres = PERIODES.map(p => fenetre(p, ref, aujourdhui))
  const debut = fenetres.reduce((m, f) => (f.debut < m ? f.debut : m), fenetres[0].debut)
  const fin   = fenetres.reduce((m, f) => (f.fin > m ? f.fin : m), fenetres[0].fin)
  const ids = choisie ? [choisie.id] : membres.map(m => m.id)

  const [donnees, { data: objRows }] = await Promise.all([
    chargerDonnees(db, debut, fin, ids),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations, updated_by')
      .in('user_id', ids).lte('debut', fin),
  ])
  const toutes = (objRows ?? []) as ObjectifRow[]
  // Dans Mon suivi, l'objectif de cash du mois est celui qu'elle a choisi elle-même
  const rows = isAdmin ? toutes : rowsMembre(toutes, userId)

  const blocsDe = (m: Membre): BlocObjectif[] => fenetres.map(f => {
    const { cible, derive } = cibleDe(f, rows.filter(r => r.user_id === m.id))
    return { fenetre: f, cible, derive, reel: reelDe(donnees, f, m, aujourdhui) }
  })

  // Jours où l'objectif du jour est atteint (sur l'année de la date affichée)
  const fMois = fenetres.find(f => f.periode === 'mois')!
  const fAn   = fenetres.find(f => f.periode === 'annee')!
  const kpiDe = (m: Membre): SuiviKPI => {
    const jours = joursKPI(donnees, m, rows, fAn.debut, fAn.fin, aujourdhui)
    return { jours, mois: resumeKPI(jours, fMois.debut, fMois.fin), annee: resumeKPI(jours, fAn.debut, fAn.fin), moisDebut: fMois.debut, moisFin: fMois.fin }
  }

  // Objectifs du jour de toute l'équipe (admin, vue d'ensemble)
  const fJour = fenetres.find(f => f.periode === 'jour')!
  const objectifsJour = !choisie && isAdmin
    ? membres.map(m => {
        const r = rows.filter(x => x.user_id === m.id)
        return { id: m.id, nom: m.nom, role: m.role, cible: cibleDe(fJour, r).cible, specifique: r.some(x => x.periode === 'jour' && x.debut === fJour.debut) }
      })
    : []

  // Vue d'ensemble (admin sans membre choisie)
  const apercu: ApercuMembre[] = !choisie
    ? membres.map(m => ({ membre: m, blocs: blocsDe(m), kpi: kpiDe(m) }))
    : []

  // Ratios des 90 derniers jours pour le calculateur
  let ratios: Ratios | null = null
  if (choisie) {
    const depuis = plus(aujourdhui, -90)
    if (choisie.role === 'setter') {
      const { data } = await allRows(db.from('setter_entries')
        .select('attempts, contacts, rdv_booked, showed, deals')
        .eq('user_id', choisie.id).gte('entry_date', depuis))
      const t = (data ?? []).reduce((a, e) => ({
        appels: a.appels + (e.attempts ?? 0), contacts: a.contacts + (e.contacts ?? 0),
        rdv: a.rdv + (e.rdv_booked ?? 0), shows: a.shows + (e.showed ?? 0), deals: a.deals + (e.deals ?? 0),
      }), { appels: 0, contacts: 0, rdv: 0, shows: 0, deals: 0 })
      ratios = { role: 'setter', jours: (data ?? []).length, ...t, pitchs: 0, cashParDeal: 0 }
    } else {
      const [{ data }, { data: ventes }] = await Promise.all([
        allRows(db.from('closer_entries')
          .select('scheduled_calls, show_calls, pitch_calls, closes')
          .eq('user_id', choisie.id).gte('entry_date', depuis)),
        allRows(db.from('cash_entries')
          .select('collected, close_type, notes')
          .eq('closed_by', choisie.id).eq('is_refunded', false).gte('entry_date', depuis)),
      ])
      const t = (data ?? []).reduce((a, e) => ({
        rdv: a.rdv + (e.scheduled_calls ?? 0), shows: a.shows + (e.show_calls ?? 0),
        pitchs: a.pitchs + (e.pitch_calls ?? 0), deals: a.deals + (e.closes ?? 0),
      }), { rdv: 0, shows: 0, pitchs: 0, deals: 0 })
      // Cash moyen collecté à la vente (nouvelles ventes seulement, sans les versements récurrents)
      const nouvelles = (ventes ?? []).filter(v => v.close_type !== 'recurring' && !v.notes?.startsWith('Récurrent') && !v.notes?.startsWith('Versement récurrent'))
      const cashParDeal = nouvelles.length ? nouvelles.reduce((s, v) => s + (v.collected ?? 0), 0) / nouvelles.length : 0
      ratios = { role: 'closer', jours: (data ?? []).length, ...t, appels: 0, contacts: 0, cashParDeal }
    }
  }

  // Gamification + plan d'investissement (membre affichée seulement)
  let jeu: Gamification | null = null
  if (choisie) {
    const blocs = blocsDe(choisie)
    const kpi = kpiDe(choisie)
    const col = choisie.role === 'closer' ? 'closed_by' : 'set_by'
    const [{ data: toutesVentes }, { data: tousRdv }, { data: plan }, { data: investis }] = await Promise.all([
      allRows(db.from('cash_entries').select('entry_date, collected, close_type, notes')
        .eq(col, choisie.id).eq('is_refunded', false)),
      choisie.role === 'setter'
        ? allRows(db.from('setter_entries').select('entry_date, rdv_booked').eq('user_id', choisie.id))
        : Promise.resolve({ data: [] as { entry_date: string; rdv_booked: number | null }[] }),
      db.from('plans_investissement').select('initial, mensuel, annees, debut, taux, hausse, age, objectif').eq('user_id', choisie.id).maybeSingle(),
      db.from('investissements_reels').select('id, date, montant, note').eq('user_id', choisie.id).order('date', { ascending: false }),
    ])
    const annee = Number(ref.slice(0, 4))
    jeu = {
      action: prochaineAction(blocs, choisie.role),
      trophees: calculerTrophees({
        role: choisie.role, jours: kpi.jours, annee,
        cashAnnee: blocs.find(b => b.fenetre.periode === 'annee')?.reel.cash ?? 0,
        ventesMois: blocs.find(b => b.fenetre.periode === 'mois')?.reel.ventes ?? 0,
        moisAtteints: moisAtteints(donnees, choisie, rows.filter(r => r.user_id === choisie.id), annee, aujourdhui),
      }),
      records: calculerRecords({
        role: choisie.role, aujourdhui,
        ventes: (toutesVentes ?? []).map(v => ({
          entry_date: v.entry_date, collected: v.collected,
          recurrent: v.close_type === 'recurring' || !!v.notes?.startsWith('Récurrent') || !!v.notes?.startsWith('Versement récurrent'),
        })),
        rdvParJour: (tousRdv ?? []).map(r => ({ entry_date: r.entry_date, rdv: r.rdv_booked ?? 0 })),
      }),
      plan: plan ? { initial: +plan.initial, mensuel: +plan.mensuel, annees: plan.annees, debut: plan.debut, taux: +(plan.taux ?? 0.1), hausse: +(plan.hausse ?? 0), age: plan.age ?? null, objectif: plan.objectif != null ? +plan.objectif : null } : null,
      investissements: (investis ?? []).map(x => ({ id: x.id, date: x.date, montant: +x.montant, note: x.note })),
      peutModifierPlan: choisie.id === user.id,
      paieMois: blocs.find(b => b.fenetre.periode === 'mois')?.reel.paie ?? 0,
    }
  }

  // Plan de la semaine : récurrents à recevoir et nouvelles ventes nécessaires
  let plan: PlanSemaine | null = null
  if (choisie) {
    const sem = blocsDe(choisie).find(b => b.fenetre.periode === 'semaine')!
    const [vers, cpd] = await Promise.all([
      chargerVersements(db, sem.fenetre.debut, sem.fenetre.fin),
      chargerCashParDeal(db, plus(aujourdhui, -90)),
    ])
    const moyenne = (choisie.role === 'closer' ? cpd.closer : cpd.setter).get(choisie.id) ?? cpd.equipe
    plan = planSemaine(sem, choisie, vers, moyenne)
  }

  return {
    plan, jeu, objectifsJour, isAdmin, membres, choisie,
    blocs: choisie ? blocsDe(choisie) : [],
    kpi: choisie ? kpiDe(choisie) : null,
    apercu, ratios, reference: ref, aujourdhui,
  }
}

// Rapport quotidien (head CSM) : tout ce qui s'est passé côté cash et paie pendant une journée,
// tiré des tables d'argent et du journal des modifications.

import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>

export type Categorie = 'vente' | 'recurrent' | 'alveo' | 'remboursement' | 'paiement' | 'paie' | 'verif' | 'modif'

export interface Evenement {
  cle: string
  le: string | null          // horodatage ISO, null si seulement une date
  cat: Categorie
  titre: string
  detail: string
  montant?: number
  signe?: '+' | '-'
  qui?: string               // personne qui a agi (ou « Automatisation »)
  aVerifier?: string         // raison, si la head CSM devrait regarder
  lien?: string
}

export interface Rapport {
  jour: string
  totaux: {
    cash: number
    ventes: { n: number; vendu: number; collecte: number }
    recurrents: { n: number; montant: number }
    alveo: { n: number; montant: number }
    remboursements: { n: number; montant: number }
    paie: { n: number; montant: number }
    aVerifier: number
  }
  evenements: Evenement[]
  jours: { jour: string; cash: number }[]   // 14 derniers jours, pour la bande du haut
  vu: { par: string; le: string; note: string | null } | null
}

const TZ = 'America/Toronto'
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const num = (v: unknown) => Number(v ?? 0) || 0
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
export const argent = (v: number) => `${Math.round(v * 100) / 100 === Math.round(v) ? Math.round(v).toLocaleString('fr-CA') : v.toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`

/** Début d'une journée de Toronto, en UTC. */
function debutJour(jour: string) {
  const midi = new Date(jour + 'T12:00:00Z')
  const off = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
    .formatToParts(midi).find(p => p.type === 'timeZoneName')?.value ?? 'GMT-5'
  const h = Number(off.replace('GMT', '') || 0)
  return new Date(Date.parse(jour + 'T00:00:00Z') - h * 3600000).toISOString()
}

const recurrent = (e: Row) =>
  e.close_type === 'recurring' || str(e.notes).startsWith('Récurrent') || str(e.notes).startsWith('Versement')
const alveo = (e: Row) => str(e.client_name).toLowerCase().startsWith('alveo')

const STATUT_PAIEMENT: Record<string, string> = {
  nouvelle_vente: 'nouvelle vente', vente: 'vente', recurrent: 'versement récurrent', recurrent_partiel: 'versement récurrent partiel',
  backend: 'back end', backend_a_confirmer: 'back end à confirmer', a_associer: 'à associer à une cliente',
  ghl_ambigu: 'plusieurs clientes possibles dans GHL', ancienne_eleve: 'ancienne élève',
}
const PAIEMENT_A_VERIFIER = new Set(['a_associer', 'ghl_ambigu', 'backend_a_confirmer', 'recurrent_partiel'])

const CHAMPS: Record<string, string> = {
  montant_courant: 'montant vendu', collected: 'montant collecté', a_collecter: 'à collecter', client_name: 'nom de la cliente',
  entry_date: 'date', closed_by: 'closer', set_by: 'setter', closer_id: 'closer', setter_id: 'setter', csm_id: 'CSM',
  methode: 'méthode', close_type: 'type de vente', source_type: 'source', is_refunded: 'remboursée', refunded_at: 'date de remboursement',
  notes: 'notes', commission: 'commission closer', commission_setter: 'commission setter', montant: 'montant', statut: 'statut',
  period_label: 'période de paie', montant_mensuel: 'montant mensuel', versements_total: 'nombre de versements', actif: 'actif',
  date_debut: 'date de début', methode_paiement: 'méthode de paiement', montant_attendu: 'montant attendu', montant_recu: 'montant reçu',
  recu: 'reçu', date_recue: 'date reçue', date_attendue: 'date attendue', amount: 'montant', paid: 'versée', type: 'type',
  description: 'description', capital_paye: 'capital payé', balance_due: 'solde dû', contenu_consomme: 'contenu consommé',
  montant_ttc: 'montant', payeur: 'payeur', cash_entry_id: 'vente associée', occurrence_id: 'versement associé',
  deal_date: 'date du deal', commission_closer: 'commission closer', fonds_collectes: 'fonds reçus', en_collection: 'en collection',
  sans_relance: 'sans relance', client_email: 'courriel', onboarding_date: 'date d’onboarding',
}
// Champs techniques qu'on ne montre pas (mises à jour automatiques sans intérêt pour le suivi).
const IGNORES = new Set(['created_at', 'updated_at', 'alerte_envoyee', 'facture_envoyee', 'qbo_invoice_id', 'email_facture', 'depot_jeton',
  'depot_facture', 'month', 'year', 'mois', 'annee', 'closer_noted', 'ghl_opportunity_id', 'paid_at', 'paid_by', 'cle', 'compte', 'source'])
const ARGENT = new Set(['montant_courant', 'collected', 'a_collecter', 'commission', 'commission_setter', 'montant', 'montant_mensuel',
  'montant_attendu', 'montant_recu', 'amount', 'capital_paye', 'balance_due', 'contenu_consomme', 'montant_ttc', 'commission_closer'])
const PERSONNES = new Set(['closed_by', 'set_by', 'closer_id', 'setter_id', 'csm_id'])
const TABLES: Record<string, string> = {
  cash_entries: 'vente', paye_entries: 'ligne de paie', recurring_deals: 'plan récurrent', recurring_occurrences: 'versement récurrent',
  alveo_deals: 'deal Alveo', alveo_payments: 'commission Alveo', alveo_creances: 'créance Alveo', csm_commissions: 'commission CSM',
  paiements_recus: 'paiement reçu',
}

export async function chargerRapport(db: DB, jour: string): Promise<Rapport> {
  const S = debutJour(jour), E = debutJour(plus(jour, 1))
  const debut14 = plus(jour, -13)

  const [profils, cash, cashCrees, cash14, paiements, depots, recCrees, recAnnules, recRemb, relances, alveoDeals, alveoPay,
    payes, valides, membres, approuves, paies, csmCrees, csmPayees, bonus, signCrees, signRegles, clotures, journal, vu] = await Promise.all([
    db.from('profiles').select('id, full_name'),
    db.from('cash_entries').select('*').eq('entry_date', jour),
    db.from('cash_entries').select('*').gte('created_at', S).lt('created_at', E).neq('entry_date', jour),
    db.from('cash_entries').select('entry_date, collected, close_type, notes').gte('entry_date', debut14).lte('entry_date', jour).limit(5000),
    db.from('paiements_recus').select('*').eq('date_recue', jour),
    db.from('paiements_recus').select('*').gte('depot_confirme_le', S).lt('depot_confirme_le', E),
    db.from('recurring_deals').select('*').gte('created_at', S).lt('created_at', E),
    db.from('recurring_deals').select('*').gte('annule_le', S).lt('annule_le', E),
    db.from('recurring_deals').select('*').eq('rembourse_le', jour),
    db.from('relances_recurrents').select('*').gte('envoyee_le', S).lt('envoyee_le', E),
    db.from('alveo_deals').select('*').gte('created_at', S).lt('created_at', E),
    db.from('alveo_payments').select('*, alveo_deals(client_name, closer_name, setter_name)').gte('paid_at', S).lt('paid_at', E),
    db.from('paye_entries').select('*').gte('created_at', S).lt('created_at', E),
    db.from('paie_validations').select('*').gte('valide_le', S).lt('valide_le', E),
    db.from('paie_validations').select('*').gte('membre_le', S).lt('membre_le', E),
    db.from('paie_validations').select('*').gte('approuve_le', S).lt('approuve_le', E),
    db.from('paies').select('*').gte('confirme_le', S).lt('confirme_le', E),
    db.from('csm_commissions').select('*').gte('created_at', S).lt('created_at', E),
    db.from('csm_commissions').select('*').gte('paid_at', S).lt('paid_at', E),
    db.from('bonus_mensuels').select('*').gte('cree_le', S).lt('cree_le', E),
    db.from('signalements_ventes').select('*, cash_entries(client_name, collected)').gte('created_at', S).lt('created_at', E),
    db.from('signalements_ventes').select('*, cash_entries(client_name)').gte('regle_le', S).lt('regle_le', E),
    db.from('clotures_mois').select('*').gte('cloture_le', S).lt('cloture_le', E),
    db.from('journal_activite').select('*').gte('le', S).lt('le', E).in('operation', ['UPDATE', 'DELETE']).order('le').limit(2000),
    db.from('rapports_vus').select('*').eq('jour', jour).maybeSingle(),
  ])

  const noms = new Map<string, string>((profils.data ?? []).map(p => [p.id as string, (p.full_name ?? '?') as string]))
  const nom = (id: unknown) => (id ? noms.get(String(id)) ?? 'quelqu’un' : '')
  const prenom = (id: unknown) => nom(id).split(' ')[0]
  const rows = (r: { data: unknown }) => (r.data ?? []) as Row[]
  const ev: Evenement[] = []

  // ── Ventes, récurrents, Alveo et remboursements (par date de la transaction) ─────────────
  const ligneVente = (e: Row, enRetard: boolean) => {
    const parGhl = !!e.ghl_opportunity_id
    const gens = [e.closed_by && `closer ${prenom(e.closed_by)}`, e.set_by && `setter ${prenom(e.set_by)}`].filter(Boolean).join(' · ')
    const qui = parGhl || !e.created_by ? 'Automatisation' : nom(e.created_by)
    const base = { le: str(e.created_at) || null, qui, lien: e.client_name ? `/fiche?nom=${encodeURIComponent(str(e.client_name))}` : undefined }
    const retard = enRetard ? ` · datée du ${e.entry_date}` : ''
    const client = str(e.client_name) || 'Cliente sans nom'
    if (e.close_type === 'refund') {
      ev.push({ ...base, cle: `ce-${e.id}`, cat: 'remboursement', titre: `Remboursement — ${client}`, detail: `${str(e.notes) || 'Remboursement'}${retard}`, montant: Math.abs(num(e.collected)), signe: '-' })
    } else if (alveo(e)) {
      ev.push({ ...base, cle: `ce-${e.id}`, cat: 'alveo', titre: `Dépôt Alveo — ${client}`, detail: `${str(e.notes)}${retard}`.replace(/^ · /, ''), montant: num(e.collected), signe: '+' })
    } else if (recurrent(e)) {
      ev.push({ ...base, cle: `ce-${e.id}`, cat: 'recurrent', titre: `Versement récurrent — ${client}`, detail: [str(e.notes), e.methode, gens].filter(Boolean).join(' · ') + retard, montant: num(e.collected), signe: '+' })
    } else {
      const fin = e.close_type === 'financement' ? ' · financée par Alveo' : ''
      ev.push({
        ...base, cle: `ce-${e.id}`, cat: 'vente', titre: `Vente — ${client}`,
        detail: [`${argent(num(e.montant_courant))} vendu`, `${argent(num(e.collected))} collecté`, e.methode, gens, parGhl ? 'entrée automatiquement depuis GHL' : `entrée par ${qui}`].filter(Boolean).join(' · ') + fin + retard,
        montant: num(e.collected), signe: '+',
        aVerifier: enRetard ? 'Vente ajoutée pour une autre date' : !e.closed_by ? 'Aucune closer associée' : undefined,
      })
    }
  }
  rows(cash).forEach(e => ligneVente(e, false))
  rows(cashCrees).forEach(e => ligneVente(e, true))

  // ── Paiements Interac reçus et dépôts confirmés ─────────────────────────
  for (const p of rows(paiements)) {
    const st = str(p.statut)
    ev.push({
      cle: `pr-${p.id}`, le: str(p.created_at) || null, cat: 'paiement', titre: `Paiement reçu — ${str(p.payeur) || 'payeur inconnu'}`,
      detail: [STATUT_PAIEMENT[st] ?? st, p.source, p.compte].filter(Boolean).join(' · '), montant: num(p.montant_ttc), signe: '+', qui: 'Automatisation',
      aVerifier: PAIEMENT_A_VERIFIER.has(st) ? `Paiement ${STATUT_PAIEMENT[st]}` : undefined,
    })
  }
  for (const p of rows(depots)) {
    ev.push({ cle: `dep-${p.id}`, le: str(p.depot_confirme_le), cat: 'paiement', titre: `Dépôt confirmé — ${str(p.payeur)}`, detail: 'Dépôt bancaire confirmé', montant: num(p.montant_ttc), qui: nom(p.depot_confirme_par) || 'Automatisation' })
  }

  // ── Plans récurrents ────────────────────────────────────────────────
  for (const r of rows(recCrees)) {
    ev.push({ cle: `rd-${r.id}`, le: str(r.created_at), cat: 'recurrent', titre: `Nouveau plan récurrent — ${str(r.client_name)}`, detail: `${argent(num(r.montant_mensuel))} par mois${r.versements_total ? ` × ${r.versements_total} versements` : ''}${r.methode_paiement ? ` · ${r.methode_paiement}` : ''}`, qui: nom(r.created_by) || 'Automatisation', lien: `/recurrents/${r.id}` })
  }
  for (const r of rows(recAnnules)) {
    ev.push({ cle: `ra-${r.id}`, le: str(r.annule_le), cat: 'recurrent', titre: `Plan récurrent annulé — ${str(r.client_name)}`, detail: str(r.raison_annulation) || 'Sans raison indiquée', montant: num(r.montant_mensuel), aVerifier: 'Versements futurs arrêtés', lien: `/recurrents/${r.id}` })
  }
  for (const r of rows(recRemb)) {
    ev.push({ cle: `rr-${r.id}`, le: null, cat: 'remboursement', titre: `Plan récurrent remboursé — ${str(r.client_name)}`, detail: str(r.raison_remboursement) || 'Sans raison indiquée', montant: num(r.montant_rembourse), signe: '-', lien: `/recurrents/${r.id}` })
  }
  for (const r of rows(relances)) {
    ev.push({ cle: `rl-${r.id}`, le: str(r.envoyee_le), cat: 'recurrent', titre: `Relance ${r.niveau} envoyée — ${str(r.client_name)}`, detail: `Versement en retard du ${str(r.date_attendue)}`, montant: num(r.montant_du), qui: 'Automatisation' })
  }

  // ── Alveo ──────────────────────────────────────────────────────────
  for (const a of rows(alveoDeals)) {
    ev.push({ cle: `ad-${a.id}`, le: str(a.created_at), cat: 'alveo', titre: `Deal Alveo ajouté — ${str(a.client_name)}`, detail: [`${argent(num(a.montant))} financé`, a.closer_name && `closer ${a.closer_name}`, a.setter_name && `setter ${a.setter_name}`].filter(Boolean).join(' · '), montant: num(a.montant), qui: nom(a.created_by) })
  }

  // ── Paie ───────────────────────────────────────────────────────────
  for (const p of rows(payes)) {
    const parts = [
      p.closer_id && num(p.commission) ? `${prenom(p.closer_id)} ${argent(num(p.commission))}` : '',
      p.setter_id && num(p.commission_setter) ? `${prenom(p.setter_id)} ${argent(num(p.commission_setter))}` : '',
    ].filter(Boolean)
    const total = num(p.commission) + num(p.commission_setter)
    ev.push({
      cle: `pe-${p.id}`, le: str(p.created_at), cat: 'paie', titre: `Ajouté à la paie — ${str(p.client_name) || 'sans cliente'}`,
      detail: `${parts.join(' · ') || 'aucune commission'} · période ${str(p.period_label)} · ${str(p.statut)}`, montant: total,
      qui: nom(p.created_by) || 'Automatisation', aVerifier: total === 0 ? 'Ligne de paie à 0 $' : undefined,
    })
  }
  for (const v of rows(valides)) ev.push({ cle: `pv-${v.period_label}-${v.user_id}`, le: str(v.valide_le), cat: 'paie', titre: `Paie de ${nom(v.user_id)} validée`, detail: `Période ${str(v.period_label)}`, montant: num(v.total_valide), qui: nom(v.valide_par) })
  for (const v of rows(membres)) {
    const conteste = str(v.membre_statut) === 'probleme'
    ev.push({ cle: `pm-${v.period_label}-${v.user_id}`, le: str(v.membre_le), cat: 'paie', titre: `${nom(v.user_id)} ${conteste ? 'signale un problème dans' : 'a confirmé'} sa paie`, detail: [`Période ${str(v.period_label)}`, str(v.membre_commentaire)].filter(Boolean).join(' · '), montant: num(v.membre_total), qui: nom(v.user_id), aVerifier: conteste ? 'Problème de paie signalé' : undefined })
  }
  for (const v of rows(approuves)) ev.push({ cle: `pa-${v.period_label}-${v.user_id}`, le: str(v.approuve_le), cat: 'paie', titre: `Paie de ${nom(v.user_id)} approuvée`, detail: `Période ${str(v.period_label)}`, montant: num(v.total_approuve), qui: nom(v.approuve_par) })
  for (const p of rows(paies)) ev.push({ cle: `pp-${p.period_label}`, le: str(p.confirme_le), cat: 'paie', titre: `Paie envoyée — ${str(p.period_label)}`, detail: 'Période marquée payée', montant: num(p.total), signe: '-', qui: nom(p.confirme_par) })
  for (const a of rows(alveoPay)) {
    const d = (a.alveo_deals ?? {}) as Row
    ev.push({ cle: `ap-${a.id}`, le: str(a.paid_at), cat: 'paie', titre: `Commission Alveo versée — ${str(d.client_name)}`, detail: `${a.person_role === 'setter' ? `setter ${str(d.setter_name)}` : `closer ${str(d.closer_name)}`} · mois ${a.mois}`, montant: num(a.amount), signe: '-', qui: nom(a.paid_by) })
  }
  for (const c of rows(csmCrees)) ev.push({ cle: `cc-${c.id}`, le: str(c.created_at), cat: 'paie', titre: `Commission CSM ajoutée — ${str(c.client_name)}`, detail: [`${nom(c.csm_id)}`, str(c.type).replace('_', ' '), str(c.description)].filter(Boolean).join(' · '), montant: num(c.amount) })
  for (const c of rows(csmPayees)) ev.push({ cle: `cp-${c.id}`, le: str(c.paid_at), cat: 'paie', titre: `Commission CSM versée — ${str(c.client_name)}`, detail: nom(c.csm_id), montant: num(c.amount), signe: '-' })
  for (const b of rows(bonus)) ev.push({ cle: `bm-${b.user_id}-${b.mois}`, le: str(b.cree_le), cat: 'paie', titre: `Bonus mensuel — ${nom(b.user_id)}`, detail: `Mois ${str(b.mois)} · palier de ${argent(num(b.seuil))}`, montant: num(b.montant) })

  // ── À vérifier : signalements et clôtures ───────────────────────────
  for (const s of rows(signCrees)) {
    const ce = (s.cash_entries ?? {}) as Row
    ev.push({ cle: `sg-${s.id}`, le: str(s.created_at), cat: 'verif', titre: `${nom(s.user_id)} signale ${ce.client_name ? `la vente de ${str(ce.client_name)}` : 'une vente manquante'}`, detail: str(s.message), qui: nom(s.user_id), aVerifier: s.regle_le ? undefined : 'Signalement à régler', lien: '/cash' })
  }
  for (const s of rows(signRegles)) {
    const ce = (s.cash_entries ?? {}) as Row
    ev.push({ cle: `sr-${s.id}`, le: str(s.regle_le), cat: 'verif', titre: `Signalement réglé${ce.client_name ? ` — ${str(ce.client_name)}` : ''}`, detail: str(s.message), qui: nom(s.regle_par) })
  }
  for (const c of rows(clotures)) ev.push({ cle: `cl-${c.mois}`, le: str(c.cloture_le), cat: 'verif', titre: `Mois ${str(c.mois)} clôturé`, detail: `Cash du portail ${argent(num(c.cash_portail))} · dépôts banque ${argent(num(c.depots_banque))}${c.note ? ` · ${str(c.note)}` : ''}`, qui: nom(c.cloture_par) })

  // ── Modifications et suppressions (journal) ─────────────────────────
  const modifs = rows(journal).filter(j => TABLES[str(j.table_nom)])
  // Nom de la cliente de chaque ligne modifiée, pour une phrase lisible
  const ids: Record<string, string[]> = {}
  for (const j of modifs) if (j.operation === 'UPDATE') (ids[str(j.table_nom)] ??= []).push(str(j.ligne_id))
  const clients = new Map<string, string>()
  await Promise.all(Object.entries(ids).map(async ([t, liste]) => {
    const uniq = [...new Set(liste)].slice(0, 300)
    const sel = t === 'recurring_occurrences' ? 'id, recurring_deals(client_name)' : t === 'alveo_payments' ? 'id, alveo_deals(client_name)' : t === 'paiements_recus' ? 'id, payeur' : 'id, client_name'
    const { data } = await db.from(t).select(sel).in('id', uniq)
    for (const r of (data ?? []) as unknown as Row[]) {
      const lie = (r.recurring_deals ?? r.alveo_deals) as Row | undefined
      clients.set(`${t}:${r.id}`, str(lie?.client_name ?? r.client_name ?? r.payeur))
    }
  }))
  const valeur = (k: string, v: unknown) => {
    if (v === null || v === undefined || v === '') return 'vide'
    if (ARGENT.has(k)) return argent(num(v))
    if (PERSONNES.has(k)) return nom(v)
    if (typeof v === 'boolean') return v ? 'oui' : 'non'
    if (k === 'statut') return STATUT_PAIEMENT[str(v)] ?? str(v)
    if (k.endsWith('_id')) return 'associée'
    const s = str(v)
    return s.length > 60 ? s.slice(0, 57) + '…' : s
  }
  for (const j of modifs) {
    const t = str(j.table_nom)
    const qui = j.acteur ? nom(j.acteur) : 'Automatisation'
    if (j.operation === 'DELETE') {
      const a = (j.avant ?? {}) as Row
      const m = num(a.collected ?? a.commission ?? a.montant ?? a.amount ?? a.montant_ttc ?? a.montant_mensuel) + num(a.commission_setter)
      ev.push({ cle: `j-${j.id}`, le: str(j.le), cat: 'modif', titre: `Supprimé : ${TABLES[t]} — ${str(a.client_name ?? a.payeur) || 'sans nom'}`, detail: [str(a.period_label) && `période ${str(a.period_label)}`, str(a.entry_date) && `datée du ${str(a.entry_date)}`, str(a.notes)].filter(Boolean).join(' · ') || 'Ligne supprimée', montant: m || undefined, qui, aVerifier: j.acteur ? undefined : 'Suppression automatique' })
      continue
    }
    const champs = ((j.champs ?? []) as string[]).filter(c => !IGNORES.has(c))
    if (!champs.length) continue
    if (t === 'recurring_deals' && champs.every(c => ['actif', 'annule_le', 'raison_annulation', 'rembourse_le', 'montant_rembourse', 'raison_remboursement'].includes(c))) continue
    if ((t === 'csm_commissions' || t === 'alveo_payments') && champs.every(c => c === 'paid')) continue
    const av = (j.avant ?? {}) as Row, ap = (j.apres ?? {}) as Row
    const changements = champs.map(c => `${CHAMPS[c] ?? c.replace(/_/g, ' ')} : ${valeur(c, av[c])} → ${valeur(c, ap[c])}`)
    const argentTouche = champs.some(c => ARGENT.has(c))
    ev.push({
      cle: `j-${j.id}`, le: str(j.le), cat: 'modif', titre: `Modifié : ${TABLES[t]} — ${clients.get(`${t}:${j.ligne_id}`) || 'ligne'}`,
      detail: changements.join(' · '), qui, aVerifier: argentTouche && j.acteur ? 'Montant modifié à la main' : undefined,
    })
  }

  ev.sort((a, b) => (b.le ?? '').localeCompare(a.le ?? ''))

  // ── Totaux ─────────────────────────────────────────────────────────
  const somme = (cat: Categorie, f?: (e: Evenement) => boolean) => {
    const l = ev.filter(e => e.cat === cat && (!f || f(e)))
    return { n: l.length, montant: l.reduce((s, e) => s + (e.montant ?? 0), 0) }
  }
  const ventesDuJour = rows(cash).filter(e => e.close_type !== 'refund' && !alveo(e) && !recurrent(e))
  const rec = rows(cash).filter(e => e.close_type !== 'refund' && !alveo(e) && recurrent(e))
  const alv = rows(cash).filter(e => e.close_type !== 'refund' && alveo(e))
  const remb = somme('remboursement', e => !e.detail.includes('datée du'))
  const paie = somme('paie', e => e.cle.startsWith('pe-') || e.cle.startsWith('cc-') || e.cle.startsWith('bm-'))
  const cashJour = [...ventesDuJour, ...rec, ...alv].reduce((s, e) => s + num(e.collected), 0)

  const parJour = new Map<string, number>()
  for (let i = 0; i < 14; i++) parJour.set(plus(debut14, i), 0)
  for (const e of rows(cash14)) if (e.close_type !== 'refund') parJour.set(str(e.entry_date), (parJour.get(str(e.entry_date)) ?? 0) + num(e.collected))

  const v = vu.data as Row | null
  return {
    jour,
    totaux: {
      cash: cashJour,
      ventes: { n: ventesDuJour.length, vendu: ventesDuJour.reduce((s, e) => s + num(e.montant_courant), 0), collecte: ventesDuJour.reduce((s, e) => s + num(e.collected), 0) },
      recurrents: { n: rec.length, montant: rec.reduce((s, e) => s + num(e.collected), 0) },
      alveo: { n: alv.length, montant: alv.reduce((s, e) => s + num(e.collected), 0) },
      remboursements: remb,
      paie,
      aVerifier: ev.filter(e => e.aVerifier).length,
    },
    evenements: ev,
    jours: [...parJour.entries()].map(([jour, cash]) => ({ jour, cash })),
    vu: v ? { par: nom(v.vu_par), le: str(v.vu_le), note: (v.note as string | null) ?? null } : null,
  }
}

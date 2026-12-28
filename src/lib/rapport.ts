// Rapport du jour (head CSM) : ce qui s'est passé côté cash et paie, et surtout ce qui est à régler.
// Charge une fenêtre de plusieurs jours d'un coup, pour voir les journées pas encore vérifiées.

import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>

export type Categorie = 'vente' | 'recurrent' | 'alveo' | 'remboursement' | 'paiement' | 'paie' | 'verif' | 'modif'
export type ActionRegler = 'ok' | 'commission' | 'signalement'

export interface Evenement {
  cle: string
  jour: string               // journée (Toronto) où l'événement est classé
  le: string | null          // horodatage ISO, null si seulement une date
  cat: Categorie
  nom: string                // cliente ou sujet, court
  motCle: string             // un ou deux mots : « Vente », « Paie envoyée »…
  detail: string             // affiché quand on ouvre la ligne
  paie?: string              // commissions liées, sur la même ligne que la vente
  montant?: number
  signe?: '+' | '-'
  qui?: string
  lien?: string
  aRegler?: { raison: string; action: ActionRegler; id?: string; lien?: string; libelleLien?: string; bouton?: string }
  regle?: { par: string; le: string }
}

export interface Totaux {
  cash: number
  ventes: { n: number; vendu: number; collecte: number }
  recurrents: { n: number; montant: number }
  alveo: { n: number; montant: number }
  remboursements: { n: number; montant: number }
  paie: { n: number; montant: number }
}

export interface Rapport {
  debut: string
  fin: string
  aujourdhui: string
  jours: string[]
  evenements: Evenement[]
  totaux: Record<string, Totaux>
  habituel: Record<string, number | null>   // cash moyen du même jour de semaine, 8 semaines avant
}

const TZ = 'America/Toronto'
export const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const num = (v: unknown) => Number(v ?? 0) || 0
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
export const argent = (v: number) => (Math.round(v) === Math.round(v * 100) / 100
  ? `${Math.round(v).toLocaleString('fr-CA')} $`
  : `${v.toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`)

/** Début d'une journée de Toronto, en UTC. */
function debutJour(jour: string) {
  const off = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
    .formatToParts(new Date(jour + 'T12:00:00Z')).find(p => p.type === 'timeZoneName')?.value ?? 'GMT-5'
  return new Date(Date.parse(jour + 'T00:00:00Z') - Number(off.replace('GMT', '') || 0) * 3600000).toISOString()
}
const jourDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

const recurrent = (e: Row) => e.close_type === 'recurring' || str(e.notes).startsWith('Récurrent') || str(e.notes).startsWith('Versement')
const alveo = (e: Row) => str(e.client_name).toLowerCase().startsWith('alveo')

const STATUT_PAIEMENT: Record<string, string> = {
  nouvelle_vente: 'nouvelle vente', vente: 'vente', recurrent: 'versement récurrent', recurrent_partiel: 'versement récurrent partiel',
  backend: 'back end', backend_a_confirmer: 'back end à confirmer', a_associer: 'à associer à une cliente',
  ghl_ambigu: 'plusieurs clientes possibles dans GHL', ancienne_eleve: 'ancienne élève',
}
const PAIEMENT_A_REGLER: Record<string, string> = {
  a_associer: 'Paiement à associer', ghl_ambigu: 'Cliente à confirmer', backend_a_confirmer: 'Back end à confirmer', recurrent_partiel: 'Versement partiel',
}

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
  sans_relance: 'sans relance', client_email: 'courriel', onboarding_date: 'date d’onboarding', depot_statut: 'dépôt',
}
const IGNORES = new Set(['created_at', 'updated_at', 'alerte_envoyee', 'facture_envoyee', 'qbo_invoice_id', 'email_facture', 'depot_jeton',
  'depot_facture', 'depot_confirme_le', 'depot_confirme_par', 'month', 'year', 'mois', 'annee', 'closer_noted', 'ghl_opportunity_id',
  'paid_at', 'paid_by', 'cle', 'compte', 'source', 'paye_entry_id'])
const ARGENT = new Set(['montant_courant', 'collected', 'a_collecter', 'commission', 'commission_setter', 'montant', 'montant_mensuel',
  'montant_attendu', 'montant_recu', 'amount', 'capital_paye', 'balance_due', 'contenu_consomme', 'montant_ttc', 'commission_closer'])
const PERSONNES = new Set(['closed_by', 'set_by', 'closer_id', 'setter_id', 'csm_id'])
const TABLES: Record<string, string> = {
  cash_entries: 'vente', paye_entries: 'ligne de paie', recurring_deals: 'plan récurrent', recurring_occurrences: 'versement récurrent',
  alveo_deals: 'deal Alveo', alveo_payments: 'commission Alveo', alveo_creances: 'créance Alveo', csm_commissions: 'commission CSM',
  paiements_recus: 'paiement reçu',
}
const NOM_TABLE: Record<string, string> = {
  cash_entries: 'Vente', paye_entries: 'Ligne de paie', recurring_deals: 'Plan récurrent', recurring_occurrences: 'Versement récurrent',
  alveo_deals: 'Deal Alveo', alveo_payments: 'Commission Alveo', alveo_creances: 'Créance Alveo', csm_commissions: 'Commission CSM',
  paiements_recus: 'Paiement reçu',
}

export async function chargerRapport(db: DB, debut: string, fin: string, aujourdhui: string): Promise<Rapport> {
  const S = debutJour(debut), E = debutJour(plus(fin, 1))
  const jours: string[] = []
  for (let j = debut; j <= fin; j = plus(j, 1)) jours.push(j)
  const debutHist = plus(debut, -56)

  const [profils, cash, cashCrees, hist, paiements, depots, recCrees, recAnnules, recRemb, relances, alveoDeals, alveoPay,
    payes, valides, membres, approuves, paies, csmCrees, csmPayees, bonus, signCrees, clotures, journal, regles] = await Promise.all([
    db.from('profiles').select('id, full_name'),
    db.from('cash_entries').select('*').gte('entry_date', debut).lte('entry_date', fin).limit(5000),
    db.from('cash_entries').select('id, entry_date, created_at, client_name, collected, created_by, ghl_opportunity_id').gte('created_at', S).lt('created_at', E),
    db.from('cash_entries').select('entry_date, collected, close_type').gte('entry_date', debutHist).lt('entry_date', debut).limit(10000),
    db.from('paiements_recus').select('*').gte('date_recue', debut).lte('date_recue', fin),
    db.from('paiements_recus').select('*').gte('depot_confirme_le', S).lt('depot_confirme_le', E),
    db.from('recurring_deals').select('*').gte('created_at', S).lt('created_at', E),
    db.from('recurring_deals').select('*').gte('annule_le', S).lt('annule_le', E),
    db.from('recurring_deals').select('*').gte('rembourse_le', debut).lte('rembourse_le', fin),
    db.from('relances_recurrents').select('*').gte('envoyee_le', S).lt('envoyee_le', E),
    db.from('alveo_deals').select('*').gte('created_at', S).lt('created_at', E),
    db.from('alveo_payments').select('*, alveo_deals(client_name, closer_name, setter_name)').gte('paid_at', S).lt('paid_at', E),
    db.from('paye_entries').select('*').gte('created_at', S).lt('created_at', E).limit(5000),
    db.from('paie_validations').select('*').gte('valide_le', S).lt('valide_le', E),
    db.from('paie_validations').select('*').gte('membre_le', S).lt('membre_le', E),
    db.from('paie_validations').select('*').gte('approuve_le', S).lt('approuve_le', E),
    db.from('paies').select('*').gte('confirme_le', S).lt('confirme_le', E),
    db.from('csm_commissions').select('*').gte('created_at', S).lt('created_at', E),
    db.from('csm_commissions').select('*').gte('paid_at', S).lt('paid_at', E),
    db.from('bonus_mensuels').select('*').gte('cree_le', S).lt('cree_le', E),
    db.from('signalements_ventes').select('*, cash_entries(client_name)').gte('created_at', S).lt('created_at', E),
    db.from('clotures_mois').select('*').gte('cloture_le', S).lt('cloture_le', E),
    db.from('journal_activite').select('*').in('operation', ['UPDATE', 'DELETE']).gte('le', S).lt('le', E).order('le').limit(3000),
    db.from('rapport_regles').select('*').gte('jour', debut).lte('jour', fin),
  ])

  const noms = new Map<string, string>((profils.data ?? []).map(p => [p.id as string, (p.full_name ?? '?') as string]))
  const nom = (id: unknown) => (id ? noms.get(String(id)) ?? 'quelqu’un' : '')
  const prenom = (id: unknown) => nom(id).split(' ')[0]
  const rows = (r: { data: unknown }) => (r.data ?? []) as Row[]
  const ev: Evenement[] = []
  const add = (e: Omit<Evenement, 'jour'> & { jour?: string }) => ev.push({ ...e, jour: e.jour || (e.le ? jourDe(e.le) : fin) })

  // Commissions de chaque vente du rapport (même si la ligne de paie a été créée un autre jour)
  const cashRows = rows(cash)
  const liees: Row[] = []
  for (let i = 0; i < cashRows.length; i += 200) {
    const { data } = await db.from('paye_entries').select('*').in('cash_entry_id', cashRows.slice(i, i + 200).map(e => e.id as string))
    liees.push(...((data ?? []) as Row[]))
  }
  const paieDe = new Map<string, Row[]>()
  for (const p of liees) { const k = str(p.cash_entry_id); paieDe.set(k, [...(paieDe.get(k) ?? []), p]) }
  const textePaie = (l: Row[]) => {
    const parts: string[] = []
    for (const p of l) {
      if (p.closer_id && num(p.commission)) parts.push(`${prenom(p.closer_id)} ${argent(num(p.commission))}`)
      if (p.setter_id && num(p.commission_setter)) parts.push(`${prenom(p.setter_id)} ${argent(num(p.commission_setter))}`)
    }
    return parts.length ? `${parts.join(', ')} en paie` : ''
  }

  // ── Ventes, récurrents, Alveo, remboursements (par date de transaction) ──
  for (const e of cashRows) {
    const client = str(e.client_name) || 'Cliente sans nom'
    const ghl = !!e.ghl_opportunity_id
    const qui = ghl || !e.created_by ? 'Automatisation' : nom(e.created_by)
    const gens = [e.closed_by && `closer ${prenom(e.closed_by)}`, e.set_by && `setter ${prenom(e.set_by)}`].filter(Boolean).join(' · ')
    const lp = paieDe.get(str(e.id)) ?? []
    const base = { cle: `ce-${e.id}`, jour: str(e.entry_date), le: str(e.created_at) || null, nom: client, qui, paie: textePaie(lp) || undefined, lien: `/fiche?nom=${encodeURIComponent(client)}` }
    if (e.close_type === 'refund') {
      add({ ...base, cat: 'remboursement', motCle: 'Remboursement', detail: str(e.notes) || 'Remboursement', montant: Math.abs(num(e.collected)), signe: '-' })
    } else if (alveo(e)) {
      add({ ...base, cat: 'alveo', motCle: 'Dépôt Alveo', detail: str(e.notes) || 'Dépôt Alveo', montant: num(e.collected), signe: '+' })
    } else if (recurrent(e)) {
      add({ ...base, cat: 'recurrent', motCle: 'Récurrent', detail: [str(e.notes), e.methode, gens].filter(Boolean).join(' · '), montant: num(e.collected), signe: '+' })
    } else {
      const financee = e.close_type === 'financement'
      const sansPaie = !financee && lp.length === 0
      const zero = !financee && lp.length > 0 && lp.every(p => num(p.commission) + num(p.commission_setter) === 0)
      add({
        ...base, cat: 'vente', motCle: financee ? 'Vente Alveo' : ghl ? 'Vente · GHL' : 'Vente',
        detail: [`${argent(num(e.montant_courant))} vendu`, `${argent(num(e.collected))} collecté`, e.methode, gens, ghl ? 'entrée par GHL' : `entrée par ${qui}`].filter(Boolean).join(' · '),
        montant: num(e.collected), signe: '+',
        aRegler: !e.closed_by ? { raison: 'Aucune closer associée', action: 'ok', bouton: 'Réglé', lien: base.lien, libelleLien: 'Ouvrir la fiche' }
          : sansPaie ? { raison: 'Aucune commission en paie', action: 'commission', id: str(e.id) }
          : zero ? { raison: 'Commission à 0 $', action: 'ok', bouton: 'Réglé', lien: '/payes', libelleLien: 'Ouvrir la paie' } : undefined,
      })
    }
  }
  // Ventes saisies un jour pour une autre date
  for (const e of rows(cashCrees)) {
    const cree = jourDe(str(e.created_at))
    if (str(e.entry_date) === cree) continue
    add({
      cle: `cr-${e.id}`, le: str(e.created_at), cat: 'verif', nom: str(e.client_name) || 'Cliente sans nom', motCle: 'Saisie en retard',
      detail: `Ajoutée le ${cree} pour la date du ${str(e.entry_date)} · ${argent(num(e.collected))}`,
      qui: e.ghl_opportunity_id || !e.created_by ? 'Automatisation' : nom(e.created_by),
      aRegler: { raison: `Vente datée du ${str(e.entry_date)}`, action: 'ok' },
    })
  }

  // ── Paiements Interac et dépôts ──
  for (const p of rows(paiements)) {
    const st = str(p.statut)
    add({
      cle: `pr-${p.id}`, jour: str(p.date_recue), le: str(p.created_at) || null, cat: 'paiement', nom: str(p.payeur) || 'Payeur inconnu', motCle: 'Interac reçu',
      detail: [STATUT_PAIEMENT[st] ?? st, p.compte].filter(Boolean).join(' · '), montant: num(p.montant_ttc), signe: '+', qui: 'Automatisation',
      aRegler: PAIEMENT_A_REGLER[st] ? { raison: PAIEMENT_A_REGLER[st], action: 'ok', bouton: 'Réglé', lien: `/fiche?nom=${encodeURIComponent(str(p.payeur))}`, libelleLien: 'Chercher la cliente' } : undefined,
    })
  }
  for (const p of rows(depots)) add({ cle: `dep-${p.id}`, le: str(p.depot_confirme_le), cat: 'paiement', nom: str(p.payeur), motCle: 'Dépôt confirmé', detail: 'Dépôt bancaire confirmé', montant: num(p.montant_ttc), qui: nom(p.depot_confirme_par) || 'Automatisation' })

  // ── Plans récurrents ──
  for (const r of rows(recCrees)) add({ cle: `rd-${r.id}`, le: str(r.created_at), cat: 'recurrent', nom: str(r.client_name), motCle: 'Nouveau plan', detail: `${argent(num(r.montant_mensuel))} par mois${r.versements_total ? ` × ${r.versements_total} versements` : ''}${r.methode_paiement ? ` · ${r.methode_paiement}` : ''}`, qui: nom(r.created_by) || 'Automatisation', lien: `/recurrents/${r.id}` })
  for (const r of rows(recAnnules)) add({ cle: `ra-${r.id}`, le: str(r.annule_le), cat: 'recurrent', nom: str(r.client_name), motCle: 'Plan annulé', detail: str(r.raison_annulation) || 'Sans raison indiquée', montant: num(r.montant_mensuel), lien: `/recurrents/${r.id}`, aRegler: { raison: 'Plan récurrent annulé', action: 'ok', lien: `/recurrents/${r.id}`, libelleLien: 'Ouvrir le plan' } })
  for (const r of rows(recRemb)) add({ cle: `rr-${r.id}`, jour: str(r.rembourse_le), le: null, cat: 'remboursement', nom: str(r.client_name), motCle: 'Plan remboursé', detail: str(r.raison_remboursement) || 'Sans raison indiquée', montant: num(r.montant_rembourse), signe: '-', lien: `/recurrents/${r.id}` })
  for (const r of rows(relances)) add({ cle: `rl-${r.id}`, le: str(r.envoyee_le), cat: 'recurrent', nom: str(r.client_name), motCle: `Relance ${r.niveau}`, detail: `Versement attendu le ${str(r.date_attendue)}`, montant: num(r.montant_du), qui: 'Automatisation' })

  // ── Alveo ──
  for (const a of rows(alveoDeals)) add({ cle: `ad-${a.id}`, le: str(a.created_at), cat: 'alveo', nom: str(a.client_name), motCle: 'Deal Alveo', detail: [`${argent(num(a.montant))} financé`, a.closer_name && `closer ${a.closer_name}`, a.setter_name && `setter ${a.setter_name}`].filter(Boolean).join(' · '), montant: num(a.montant), qui: nom(a.created_by) })

  // ── Paie (les commissions d'une vente du rapport sont déjà sur la ligne de la vente) ──
  const ventesDuRapport = new Set(cashRows.map(e => str(e.id)))
  for (const p of rows(payes)) {
    if (p.cash_entry_id && ventesDuRapport.has(str(p.cash_entry_id))) continue
    const total = num(p.commission) + num(p.commission_setter)
    add({
      cle: `pe-${p.id}`, le: str(p.created_at), cat: 'paie', nom: str(p.client_name) || 'Ligne de paie', motCle: 'Ajouté à la paie',
      detail: `${textePaie([p]) || 'aucune commission'} · période ${str(p.period_label)} · ${str(p.statut)}`, montant: total, qui: nom(p.created_by) || 'Automatisation',
      aRegler: total === 0 ? { raison: 'Ligne de paie à 0 $', action: 'ok', bouton: 'Réglé', lien: '/payes', libelleLien: 'Ouvrir la paie' } : undefined,
    })
  }
  for (const v of rows(valides)) add({ cle: `pv-${v.period_label}-${v.user_id}`, le: str(v.valide_le), cat: 'paie', nom: nom(v.user_id), motCle: 'Paie validée', detail: `Période ${str(v.period_label)}`, montant: num(v.total_valide), qui: nom(v.valide_par) })
  for (const v of rows(membres)) {
    const probleme = str(v.membre_statut) === 'probleme'
    add({
      cle: `pm-${v.period_label}-${v.user_id}`, le: str(v.membre_le), cat: 'paie', nom: nom(v.user_id), motCle: probleme ? 'Problème de paie' : 'Paie confirmée',
      detail: [`Période ${str(v.period_label)}`, str(v.membre_commentaire)].filter(Boolean).join(' · '), montant: num(v.membre_total), qui: nom(v.user_id),
      aRegler: probleme ? { raison: 'Problème de paie signalé', action: 'ok', bouton: 'Réglé', lien: '/payes', libelleLien: 'Ouvrir la paie' } : undefined,
    })
  }
  for (const v of rows(approuves)) add({ cle: `pa-${v.period_label}-${v.user_id}`, le: str(v.approuve_le), cat: 'paie', nom: nom(v.user_id), motCle: 'Paie approuvée', detail: `Période ${str(v.period_label)}`, montant: num(v.total_approuve), qui: nom(v.approuve_par) })
  for (const p of rows(paies)) add({ cle: `pp-${p.period_label}`, le: str(p.confirme_le), cat: 'paie', nom: str(p.period_label), motCle: 'Paie envoyée', detail: 'Période marquée payée', montant: num(p.total), signe: '-', qui: nom(p.confirme_par) })
  for (const a of rows(alveoPay)) {
    const d = (a.alveo_deals ?? {}) as Row
    add({ cle: `ap-${a.id}`, le: str(a.paid_at), cat: 'paie', nom: str(d.client_name), motCle: 'Commission Alveo versée', detail: `${a.person_role === 'setter' ? `setter ${str(d.setter_name)}` : `closer ${str(d.closer_name)}`} · mois ${a.mois}`, montant: num(a.amount), signe: '-', qui: nom(a.paid_by) })
  }
  for (const c of rows(csmCrees)) add({ cle: `cc-${c.id}`, le: str(c.created_at), cat: 'paie', nom: str(c.client_name), motCle: 'Commission CSM', detail: [nom(c.csm_id), str(c.type).replace('_', ' '), str(c.description)].filter(Boolean).join(' · '), montant: num(c.amount) })
  for (const c of rows(csmPayees)) add({ cle: `cp-${c.id}`, le: str(c.paid_at), cat: 'paie', nom: str(c.client_name), motCle: 'Commission CSM versée', detail: nom(c.csm_id), montant: num(c.amount), signe: '-' })
  for (const b of rows(bonus)) add({ cle: `bm-${b.user_id}-${b.mois}`, le: str(b.cree_le), cat: 'paie', nom: nom(b.user_id), motCle: 'Bonus mensuel', detail: `Mois ${str(b.mois)} · palier de ${argent(num(b.seuil))}`, montant: num(b.montant) })

  // ── Signalements et clôtures ──
  for (const s of rows(signCrees)) {
    const ce = (s.cash_entries ?? {}) as Row
    add({
      cle: `sg-${s.id}`, le: str(s.created_at), cat: 'verif', nom: nom(s.user_id), motCle: ce.client_name ? `Signale ${str(ce.client_name)}` : 'Vente manquante',
      detail: str(s.message), qui: nom(s.user_id), lien: '/cash',
      aRegler: { raison: 'Signalement', action: 'signalement', id: str(s.id) },
      regle: s.regle_le ? { par: nom(s.regle_par), le: str(s.regle_le) } : undefined,
    })
  }
  for (const c of rows(clotures)) add({ cle: `cl-${c.mois}`, le: str(c.cloture_le), cat: 'verif', nom: `Mois ${str(c.mois)}`, motCle: 'Mois clôturé', detail: `Cash du portail ${argent(num(c.cash_portail))} · dépôts banque ${argent(num(c.depots_banque))}${c.note ? ` · ${str(c.note)}` : ''}`, qui: nom(c.cloture_par) })

  // ── Modifications et suppressions (journal) ──
  const modifs = rows(journal).filter(j => TABLES[str(j.table_nom)])
  const ids: Record<string, string[]> = {}
  for (const j of modifs) if (j.operation === 'UPDATE') (ids[str(j.table_nom)] ??= []).push(str(j.ligne_id))
  const clients = new Map<string, string>()
  await Promise.all(Object.entries(ids).map(async ([t, liste]) => {
    const sel = t === 'recurring_occurrences' ? 'id, recurring_deals(client_name)' : t === 'alveo_payments' ? 'id, alveo_deals(client_name)' : t === 'paiements_recus' ? 'id, payeur' : 'id, client_name'
    const { data } = await db.from(t).select(sel).in('id', [...new Set(liste)].slice(0, 300))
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
      add({
        cle: `j-${j.id}`, le: str(j.le), cat: 'modif', nom: str(a.client_name ?? a.payeur) || NOM_TABLE[t], motCle: `${NOM_TABLE[t]} supprimée`,
        detail: [str(a.period_label) && `période ${str(a.period_label)}`, str(a.entry_date) && `datée du ${str(a.entry_date)}`, str(a.notes)].filter(Boolean).join(' · ') || 'Ligne supprimée',
        montant: m || undefined, qui, aRegler: m ? { raison: j.acteur ? 'Suppression' : 'Suppression automatique', action: 'ok' } : undefined,
      })
      continue
    }
    const champs = ((j.champs ?? []) as string[]).filter(c => !IGNORES.has(c))
    if (!champs.length) continue
    if (t === 'recurring_deals' && champs.every(c => ['actif', 'annule_le', 'raison_annulation', 'rembourse_le', 'montant_rembourse', 'raison_remboursement'].includes(c))) continue
    if ((t === 'csm_commissions' || t === 'alveo_payments') && champs.every(c => c === 'paid')) continue
    if (t === 'paiements_recus' && champs.every(c => c === 'depot_statut')) continue
    const av = (j.avant ?? {}) as Row, ap = (j.apres ?? {}) as Row
    const argentTouche = champs.some(c => ARGENT.has(c))
    add({
      cle: `j-${j.id}`, le: str(j.le), cat: 'modif', nom: clients.get(`${t}:${j.ligne_id}`) || NOM_TABLE[t], motCle: `${NOM_TABLE[t]} modifiée`,
      detail: champs.map(c => `${CHAMPS[c] ?? c.replace(/_/g, ' ')} : ${valeur(c, av[c])} → ${valeur(c, ap[c])}`).join(' · '), qui,
      aRegler: argentTouche && j.acteur ? { raison: 'Montant modifié à la main', action: 'ok' } : undefined,
    })
  }

  // Éléments déjà réglés par la head CSM
  const faits = new Map(rows(regles).map(r => [str(r.cle), { par: nom(r.regle_par), le: str(r.regle_le) }]))
  for (const e of ev) if (e.aRegler && !e.regle && faits.has(e.cle)) e.regle = faits.get(e.cle)

  ev.sort((a, b) => (b.le ?? b.jour).localeCompare(a.le ?? a.jour))

  // ── Totaux par jour ──
  const toutesPayes = [...liees, ...rows(payes)].filter((p, i, l) => l.findIndex(x => x.id === p.id) === i)
  const totaux: Record<string, Totaux> = {}
  for (const j of jours) {
    const c = cashRows.filter(e => str(e.entry_date) === j && e.close_type !== 'refund')
    const v = c.filter(e => !alveo(e) && !recurrent(e)), r = c.filter(e => !alveo(e) && recurrent(e)), a = c.filter(alveo)
    const remb = ev.filter(e => e.jour === j && e.cat === 'remboursement')
    const paieJ = toutesPayes.filter(p => jourDe(str(p.created_at)) === j)
    const autres = ev.filter(e => e.jour === j && (e.cle.startsWith('cc-') || e.cle.startsWith('bm-')))
    totaux[j] = {
      cash: c.reduce((s, e) => s + num(e.collected), 0),
      ventes: { n: v.length, vendu: v.reduce((s, e) => s + num(e.montant_courant), 0), collecte: v.reduce((s, e) => s + num(e.collected), 0) },
      recurrents: { n: r.length, montant: r.reduce((s, e) => s + num(e.collected), 0) },
      alveo: { n: a.length, montant: a.reduce((s, e) => s + num(e.collected), 0) },
      remboursements: { n: remb.length, montant: remb.reduce((s, e) => s + (e.montant ?? 0), 0) },
      paie: { n: paieJ.length + autres.length, montant: paieJ.reduce((s, p) => s + num(p.commission) + num(p.commission_setter), 0) + autres.reduce((s, e) => s + (e.montant ?? 0), 0) },
    }
  }

  // Cash habituel : moyenne du même jour de semaine sur les 8 semaines précédentes
  const parDate = new Map<string, number>()
  for (const e of [...rows(hist), ...cashRows]) if (e.close_type !== 'refund') parDate.set(str(e.entry_date), (parDate.get(str(e.entry_date)) ?? 0) + num(e.collected))
  const habituel: Record<string, number | null> = {}
  for (const j of jours) {
    const vals = Array.from({ length: 8 }, (_, w) => parDate.get(plus(j, -7 * (w + 1))) ?? 0)
    habituel[j] = vals.some(x => x > 0) ? vals.reduce((s, x) => s + x, 0) / vals.length : null
  }

  return { debut, fin, aujourdhui, jours, evenements: ev, totaux, habituel }
}

/** Éléments à régler sur les 7 jours passés (pour l'alerte de la cloche). */
// Gardé 5 minutes : la cloche se recharge à chaque page.
let cache: { cle: string; t: number; v: { n: number; jours: number } } | null = null
export async function compterARegler(db: DB, aujourdhui: string) {
  if (cache && cache.cle === aujourdhui && Date.now() - cache.t < 5 * 60 * 1000) return cache.v
  const r = await chargerRapport(db, plus(aujourdhui, -7), plus(aujourdhui, -1), aujourdhui)
  const ouverts = r.evenements.filter(e => e.aRegler && !e.regle)
  const v = { n: ouverts.length, jours: new Set(ouverts.map(e => e.jour)).size }
  cache = { cle: aujourdhui, t: Date.now(), v }
  return v
}
/** Vide le compte gardé en mémoire (après qu'un élément est réglé). */
export function oublierCompte() { cache = null }

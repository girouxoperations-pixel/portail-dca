'use client'

import { useMemo, useState, useTransition } from 'react'
import { AlertTriangle, ChevronRight, Clock, Mail, Phone, Handshake, CheckCircle2, Lock, Gavel, Archive, StickyNote, RotateCcw, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { actionDossierAlveo } from '@/app/(portal)/alveo/actions'

// ── Types ─────────────────────────────────────────────────────────────

export type Evenement = {
  id: string
  dossier_id: string
  type: string
  montant: number | null
  detail: string | null
  source: string
  par: string | null
  cree_le: string
}

export type Dossier = {
  id: string
  client_name: string
  alveo_deal_id: string | null
  courriel: string | null
  etape: 'avisee' | 'relancee' | 'entente' | 'regle' | 'suspendu' | 'collection' | 'ferme'
  montant_du: number
  nb_defauts: number
  solde_alveo: number | null
  entente_le: string | null
  ouvert_le: string
  derniere_action: string
  ferme_le: string | null
  note: string | null
  evenements: Evenement[]
}

type Profile = { id: string; full_name: string | null }

// ── Règles ────────────────────────────────────────────────────────────

const JOUR = 86_400_000
const RELANCE_J = 3      // relancer 3 jours après l'avis sans réponse
const SUSPENSION_J = 7   // suggérer la suspension après 7 jours sans règlement
const COLLECTION_J = 30  // suggérer la collection après 30 jours

const ETAPES: { cle: Dossier['etape']; label: string }[] = [
  { cle: 'avisee',     label: 'Élève avisée' },
  { cle: 'relancee',   label: 'Relancée' },
  { cle: 'entente',    label: 'Entente' },
  { cle: 'regle',      label: 'Réglé' },
]
const ETAPE_LABEL: Record<Dossier['etape'], string> = {
  avisee: 'Élève avisée', relancee: 'Relancée', entente: 'Entente confirmée', regle: 'Réglé',
  suspendu: 'Accès suspendu', collection: 'En collection', ferme: 'Fermé',
}
const ETAPE_COULEUR: Record<Dossier['etape'], string> = {
  avisee: 'bg-amber-50 text-amber-700', relancee: 'bg-orange-50 text-orange-700', entente: 'bg-sky-50 text-sky-700',
  regle: 'bg-emerald-50 text-emerald-700', suspendu: 'bg-red-50 text-red-700', collection: 'bg-red-100 text-red-800',
  ferme: 'bg-gray-100 text-gray-500',
}
const EVT: Record<string, { label: string; icone: typeof Mail; couleur: string }> = {
  defaut:     { label: 'Prélèvement refusé',   icone: AlertTriangle, couleur: 'text-red-500' },
  courriel:   { label: 'Avis envoyé',          icone: Mail,          couleur: 'text-violet-500' },
  relance:    { label: 'Relance',              icone: Phone,         couleur: 'text-orange-500' },
  entente:    { label: 'Entente confirmée',    icone: Handshake,     couleur: 'text-sky-500' },
  regle:      { label: 'Réglé avec Alveo',     icone: CheckCircle2,  couleur: 'text-emerald-500' },
  suspendu:   { label: 'Accès suspendu',       icone: Lock,          couleur: 'text-red-500' },
  collection: { label: 'Envoyé en collection', icone: Gavel,         couleur: 'text-red-700' },
  ferme:      { label: 'Dossier fermé',        icone: Archive,       couleur: 'text-gray-500' },
  reouvert:   { label: 'Dossier rouvert',      icone: RotateCcw,     couleur: 'text-amber-500' },
  note:       { label: 'Note',                 icone: StickyNote,    couleur: 'text-gray-400' },
}

const ouvert = (d: Dossier) => d.etape !== 'regle' && d.etape !== 'ferme'
const jours = (depuis: string, maintenant: number) => Math.floor((maintenant - new Date(depuis).getTime()) / JOUR)
const dollar = (n: number) => `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
const dateCourte = (s: string) => new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })
const dateHeure = (s: string) => new Date(s).toLocaleString('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

type Prochaine = { action: string; type: string; echeance: number; label: string }

/** La prochaine chose à faire sur un dossier, et quand. */
function prochaineAction(d: Dossier, maintenant: number): Prochaine | null {
  const ouvertLe = new Date(d.ouvert_le).getTime()
  const dernier = new Date(d.derniere_action).getTime()
  switch (d.etape) {
    case 'avisee':
      return { type: 'relance', label: 'Relancer', action: "Relancer l'élève (pas de réponse à l'avis)", echeance: dernier + RELANCE_J * JOUR }
    case 'relancee':
      return maintenant >= ouvertLe + SUSPENSION_J * JOUR
        ? { type: 'suspendu', label: 'Suspendre', action: "Suspendre l'accès : aucun règlement après 7 jours", echeance: ouvertLe + SUSPENSION_J * JOUR }
        : { type: 'entente', label: 'Entente', action: 'Obtenir une date de régularisation', echeance: ouvertLe + SUSPENSION_J * JOUR }
    case 'entente': {
      const due = d.entente_le ? new Date(d.entente_le + 'T23:59:00').getTime() : dernier + RELANCE_J * JOUR
      return { type: 'regle', label: 'Réglé', action: 'Confirmer avec Alveo que le paiement est passé', echeance: due }
    }
    case 'suspendu':
      return maintenant >= ouvertLe + COLLECTION_J * JOUR
        ? { type: 'collection', label: 'Collection', action: 'Envoyer en collection : 30 jours sans règlement', echeance: ouvertLe + COLLECTION_J * JOUR }
        : { type: 'regle', label: 'Réglé', action: 'Attendre la régularisation (accès suspendu)', echeance: ouvertLe + COLLECTION_J * JOUR }
    case 'collection':
      return { type: 'ferme', label: 'Fermer', action: 'Fermer le dossier quand la collection est terminée', echeance: Infinity }
    default:
      return null
  }
}

// ── Composant ─────────────────────────────────────────────────────────

export default function DefautsSection({ dossiers, membres }: { dossiers: Dossier[]; membres: Profile[] }) {
  const [filtre, setFiltre] = useState<'ouverts' | 'a_faire' | 'regles' | 'tous'>('ouverts')
  const [choisi, setChoisi] = useState<string | null>(null)
  const maintenant = useMemo(() => Date.now(), [dossiers]) // eslint-disable-line react-hooks/exhaustive-deps

  const noms = useMemo(() => new Map(membres.map(m => [m.id, m.full_name ?? 'Équipe'])), [membres])

  const lignes = useMemo(() => dossiers.map(d => {
    const p = prochaineAction(d, maintenant)
    const retard = p && Number.isFinite(p.echeance) ? Math.floor((maintenant - p.echeance) / JOUR) : null
    return { d, p, retard, aFaire: retard !== null && retard >= 0 }
  }), [dossiers, maintenant])

  const stats = useMemo(() => {
    const ouverts = dossiers.filter(ouvert)
    const mois = new Date().toISOString().slice(0, 7)
    const reglesMois = dossiers.filter(d => d.etape === 'regle' && d.ferme_le?.slice(0, 7) === mois)
    const termines = dossiers.filter(d => !ouvert(d) || d.etape === 'collection')
    const regles = termines.filter(d => d.etape === 'regle').length
    return {
      ouverts: ouverts.length,
      aFaire: lignes.filter(l => l.aFaire).length,
      montant: ouverts.reduce((t, d) => t + Number(d.montant_du), 0),
      reglesMois: reglesMois.length,
      taux: termines.length ? Math.round((regles / termines.length) * 100) : null,
    }
  }, [dossiers, lignes])

  const visibles = lignes
    .filter(l => filtre === 'tous' ? true
      : filtre === 'ouverts' ? ouvert(l.d)
      : filtre === 'a_faire' ? l.aFaire
      : l.d.etape === 'regle')
    .sort((a, b) => {
      // Ouverts d'abord, puis le plus en retard, puis l'échéance la plus proche
      if (ouvert(a.d) !== ouvert(b.d)) return ouvert(a.d) ? -1 : 1
      const ea = a.p?.echeance ?? Infinity, eb = b.p?.echeance ?? Infinity
      if (ea !== eb) return ea - eb
      return b.d.ouvert_le.localeCompare(a.d.ouvert_le)
    })

  const dossierChoisi = dossiers.find(d => d.id === choisi) ?? null

  return (
    <div className="space-y-5">
      {/* Chiffres */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Chiffre label="Dossiers ouverts" valeur={String(stats.ouverts)} sous={stats.aFaire ? `${stats.aFaire} à traiter aujourd'hui` : 'Rien en retard'} alerte={stats.aFaire > 0} />
        <Chiffre label="Montant en défaut" valeur={dollar(stats.montant)} sous="prélèvements refusés non réglés" alerte={stats.montant > 0} />
        <Chiffre label="Réglés ce mois" valeur={String(stats.reglesMois)} sous="confirmés avec Alveo" />
        <Chiffre label="Taux de récupération" valeur={stats.taux === null ? '—' : `${stats.taux} %`} sous="dossiers réglés ÷ dossiers terminés" />
      </div>

      {/* Filtres */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex rounded-full bg-gray-100 p-0.5">
          {([['ouverts', 'Ouverts'], ['a_faire', `À traiter${stats.aFaire ? ` (${stats.aFaire})` : ''}`], ['regles', 'Réglés'], ['tous', 'Tous']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFiltre(k)}
              className={cn('px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors',
                filtre === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900')}>
              {l}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-400 flex items-center gap-1.5">
          <Zap size={12} /> Les dossiers s&apos;ouvrent tout seuls quand Alveo signale un prélèvement refusé.
        </p>
      </div>

      <div className={cn('grid gap-4', dossierChoisi ? 'lg:grid-cols-[1fr_420px]' : '')}>
        {/* Liste */}
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
          {visibles.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <CheckCircle2 className="mx-auto text-emerald-400 mb-2" size={28} />
              <p className="text-sm text-gray-500">{filtre === 'a_faire' ? 'Rien à traiter aujourd\u2019hui.' : 'Aucun dossier ici.'}</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-50">
              {visibles.map(({ d, p, retard }) => (
                <li key={d.id}>
                  <button onClick={() => setChoisi(choisi === d.id ? null : d.id)}
                    className={cn('w-full text-left px-5 py-4 flex items-center gap-4 transition-colors',
                      choisi === d.id ? 'bg-violet-50/60' : 'hover:bg-gray-50/60')}>
                    <span className={cn('w-2 h-2 rounded-full shrink-0',
                      !ouvert(d) ? 'bg-gray-200' : retard !== null && retard >= 0 ? 'bg-red-500' : 'bg-amber-400')} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-gray-900 truncate">{d.client_name}</span>
                        <span className={cn('text-[11px] font-medium px-2 py-0.5 rounded-full', ETAPE_COULEUR[d.etape])}>{ETAPE_LABEL[d.etape]}</span>
                        {d.nb_defauts > 1 && <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-600">{d.nb_defauts} refus</span>}
                        {!d.alveo_deal_id && <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500" title="Nom introuvable dans le Tracker Alveo">deal non lié</span>}
                      </div>
                      <p className="text-xs text-gray-500 mt-1 truncate">
                        {p ? p.action : d.ferme_le ? `Terminé le ${dateCourte(d.ferme_le)}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold tabular-nums text-gray-900">{dollar(Number(d.montant_du))}</p>
                      <p className={cn('text-[11px] mt-0.5', retard !== null && retard > 0 ? 'text-red-600 font-medium' : 'text-gray-400')}>
                        {!ouvert(d) ? `${jours(d.ouvert_le, maintenant)} j au total`
                          : retard === null ? `jour ${jours(d.ouvert_le, maintenant)}`
                          : retard > 0 ? `en retard de ${retard} j`
                          : retard === 0 ? "aujourd'hui"
                          : `dans ${-retard} j`}
                      </p>
                    </div>
                    <ChevronRight size={16} className={cn('text-gray-300 shrink-0 transition-transform', choisi === d.id && 'rotate-90')} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Détail */}
        {dossierChoisi && (
          <Detail key={dossierChoisi.id} d={dossierChoisi} p={prochaineAction(dossierChoisi, maintenant)} noms={noms} maintenant={maintenant} onFermer={() => setChoisi(null)} />
        )}
      </div>
    </div>
  )
}

function Chiffre({ label, valeur, sous, alerte }: { label: string; valeur: string; sous: string; alerte?: boolean }) {
  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={cn('text-[22px] font-semibold tracking-tight mt-1 tabular-nums', alerte ? 'text-red-600' : 'text-gray-900')}>{valeur}</p>
      <p className="text-[11px] text-gray-400 mt-0.5">{sous}</p>
    </div>
  )
}

function Detail({ d, p, noms, maintenant, onFermer }: { d: Dossier; p: Prochaine | null; noms: Map<string, string>; maintenant: number; onFermer: () => void }) {
  const [pending, start] = useTransition()
  const [mode, setMode] = useState<string | null>(null)
  const [texte, setTexte] = useState('')
  const [date, setDate] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)

  const etapeIdx = d.etape === 'suspendu' || d.etape === 'collection' ? -1 : ETAPES.findIndex(e => e.cle === d.etape)

  function faire(type: string) {
    if (type === 'entente' && !date) { setErreur('Indique la date promise.'); return }
    setErreur(null)
    start(async () => {
      try {
        await actionDossierAlveo(d.id, type, texte, type === 'entente' ? date : null)
        setMode(null); setTexte(''); setDate('')
      } catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  const actions: { type: string; label: string; icone: typeof Mail }[] = ouvert(d) ? [
    { type: 'relance',    label: 'Relancée',        icone: Phone },
    { type: 'entente',    label: 'Entente',         icone: Handshake },
    { type: 'regle',      label: 'Réglé',           icone: CheckCircle2 },
    { type: 'suspendu',   label: 'Suspendre accès', icone: Lock },
    { type: 'collection', label: 'Collection',      icone: Gavel },
    { type: 'ferme',      label: 'Fermer',          icone: Archive },
    { type: 'note',       label: 'Note',            icone: StickyNote },
  ].filter(a => a.type !== d.etape.replace('relancee', 'relance')) : [
    { type: 'reouvert', label: 'Rouvrir', icone: RotateCcw },
    { type: 'note',     label: 'Note',    icone: StickyNote },
  ]

  return (
    <aside className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5 h-fit lg:sticky lg:top-4 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold text-gray-900 truncate">{d.client_name}</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Ouvert le {dateCourte(d.ouvert_le)} · jour {jours(d.ouvert_le, maintenant)}
            {d.courriel && <> · {d.courriel}</>}
          </p>
        </div>
        <button onClick={onFermer} className="text-xs text-gray-400 hover:text-gray-700">Fermer</button>
      </div>

      {/* Progression */}
      {etapeIdx >= 0 ? (
        <div className="flex items-center gap-1.5">
          {ETAPES.map((e, i) => (
            <div key={e.cle} className="flex-1">
              <div className={cn('h-1.5 rounded-full', i <= etapeIdx ? (d.etape === 'regle' ? 'bg-emerald-500' : 'bg-violet-500') : 'bg-gray-100')} />
              <p className={cn('text-[10px] mt-1', i === etapeIdx ? 'text-gray-900 font-medium' : 'text-gray-400')}>{e.label}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className={cn('rounded-xl px-3 py-2 text-xs font-medium', ETAPE_COULEUR[d.etape])}>{ETAPE_LABEL[d.etape]}</div>
      )}

      {/* Montants */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <Mini label="En défaut" valeur={dollar(Number(d.montant_du))} />
        <Mini label="Refus" valeur={String(d.nb_defauts)} />
        <Mini label="Solde Alveo" valeur={d.solde_alveo === null ? '—' : dollar(Number(d.solde_alveo))} />
      </div>
      {d.entente_le && d.etape === 'entente' && (
        <p className="text-xs text-sky-700 bg-sky-50 rounded-xl px-3 py-2">Régularisation promise pour le {dateCourte(d.entente_le)}</p>
      )}

      {/* Prochaine action */}
      {p && (
        <div className="rounded-xl border border-violet-100 bg-violet-50/50 p-3">
          <p className="text-[11px] font-medium text-violet-600 uppercase tracking-wide flex items-center gap-1"><Clock size={11} /> Prochaine étape</p>
          <p className="text-sm text-gray-900 mt-1">{p.action}</p>
          <button disabled={pending} onClick={() => setMode(p.type)}
            className="mt-2.5 w-full py-2 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold disabled:opacity-50">
            {p.label}
          </button>
        </div>
      )}

      {/* Autres actions */}
      <div className="flex flex-wrap gap-1.5">
        {actions.map(a => (
          <button key={a.type} disabled={pending} onClick={() => setMode(mode === a.type ? null : a.type)}
            className={cn('flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors',
              mode === a.type ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50')}>
            <a.icone size={12} /> {a.label}
          </button>
        ))}
      </div>

      {mode && (
        <div className="space-y-2">
          {mode === 'entente' && (
            <label className="block text-xs text-gray-500">Date promise
              <input type="date" value={date} onChange={e => setDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-[12px] border border-black/[0.1] text-sm" />
            </label>
          )}
          <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={2}
            placeholder={mode === 'note' ? 'Note…' : 'Détail (optionnel) : appel, texto, réponse de l\u2019élève…'}
            className="w-full px-3 py-2 rounded-[12px] border border-black/[0.1] text-sm resize-none focus:outline-none focus:ring-2 focus:ring-violet-400" />
          {mode === 'collection' && <p className="text-[11px] text-gray-500">Le deal sera aussi marqué « en collection » dans le Tracker.</p>}
          {erreur && <p className="text-xs text-red-600">{erreur}</p>}
          <div className="flex gap-2">
            <button onClick={() => { setMode(null); setErreur(null) }} className="flex-1 py-1.5 rounded-full border border-gray-200 text-xs text-gray-600">Annuler</button>
            <button disabled={pending || (mode === 'note' && !texte.trim())} onClick={() => faire(mode)}
              className="flex-1 py-1.5 rounded-full bg-gray-900 text-white text-xs font-semibold disabled:opacity-40">
              {pending ? '…' : `Confirmer : ${EVT[mode]?.label ?? mode}`}
            </button>
          </div>
        </div>
      )}

      {/* Chronologie */}
      <div>
        <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wide mb-2">Historique</p>
        <ol className="relative border-l border-gray-100 ml-2 space-y-3">
          {[...d.evenements].reverse().map(e => {
            const m = EVT[e.type] ?? EVT.note
            return (
              <li key={e.id} className="ml-4">
                <span className="absolute -left-[7px] mt-0.5 bg-white"><m.icone size={13} className={m.couleur} /></span>
                <p className="text-xs text-gray-900">
                  <span className="font-medium">{m.label}</span>
                  {e.montant !== null && <span className="tabular-nums"> · {dollar(Number(e.montant))}</span>}
                </p>
                {e.detail && <p className="text-[11px] text-gray-500 mt-0.5 break-words">{e.detail}</p>}
                <p className="text-[10px] text-gray-400 mt-0.5">
                  {dateHeure(e.cree_le)} · {e.source === 'make' ? 'automatique' : (e.par && noms.get(e.par)) || 'Équipe'}
                </p>
              </li>
            )
          })}
        </ol>
      </div>
    </aside>
  )
}

function Mini({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-2 py-2">
      <p className="text-[10px] text-gray-400">{label}</p>
      <p className="text-xs font-semibold text-gray-900 tabular-nums mt-0.5">{valeur}</p>
    </div>
  )
}

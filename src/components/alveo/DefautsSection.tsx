'use client'

import { useMemo, useState, useTransition } from 'react'
import { MessageCircleReply, FileText, Send, Calculator, Percent, Wallet, BellRing, AlertTriangle, ChevronRight, Clock, Mail, Phone, Handshake, CheckCircle2, Lock, Gavel, Archive, StickyNote, RotateCcw, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { actionDossierAlveo, envoyerBrouillonAlveo } from '@/app/(portal)/alveo/actions'
import { type Dossier, type Prochaine, ETAPE_LABEL, ouvert, jours, prochaineAction, prochainAuto, tachesRecouvrement, JOUR, H } from '@/lib/alveoDefauts'

export type { Dossier } from '@/lib/alveoDefauts'

// ── Types ─────────────────────────────────────────────────────────────

type Profile = { id: string; full_name: string | null }

// ── Règles ────────────────────────────────────────────────────────────

const ETAPES: { cle: Dossier['etape']; label: string }[] = [
  { cle: 'avisee',          label: 'Avisée' },
  { cle: 'relancee',        label: 'Relancée' },
  { cle: 'recouvrement',    label: 'Recouvrement' },
  { cle: 'mise_en_demeure', label: 'Mise en demeure' },
  { cle: 'regle',           label: 'Réglé' },
]
const ETAPE_COULEUR: Record<Dossier['etape'], string> = {
  avisee: 'bg-amber-50 text-amber-700', relancee: 'bg-orange-50 text-orange-700', discussion: 'bg-violet-50 text-violet-700', entente: 'bg-sky-50 text-sky-700',
  recouvrement: 'bg-red-50 text-red-700', mise_en_demeure: 'bg-red-100 text-red-800',
  regle: 'bg-emerald-50 text-emerald-700', suspendu: 'bg-red-50 text-red-700', collection: 'bg-red-100 text-red-800',
  ferme: 'bg-gray-100 text-gray-500',
}
const EVT: Record<string, { label: string; icone: typeof Mail; couleur: string }> = {
  defaut:     { label: 'Prélèvement refusé',   icone: AlertTriangle, couleur: 'text-red-500' },
  courriel:   { label: 'Courriel envoyé',      icone: Mail,          couleur: 'text-violet-500' },
  fiche:      { label: 'Fiche Alveo',          icone: FileText,      couleur: 'text-sky-500' },
  capital:    { label: 'Capital confirmé',     icone: Wallet,        couleur: 'text-emerald-600' },
  pourcentage:{ label: '% de formation',       icone: Percent,       couleur: 'text-sky-600' },
  acces_retire:{ label: 'Accès retirés',       icone: Lock,          couleur: 'text-red-500' },
  recouvrement:{ label: 'Avis de recouvrement', icone: Send,         couleur: 'text-red-600' },
  mise_en_demeure:{ label: 'Mise en demeure envoyée', icone: Gavel,  couleur: 'text-red-700' },
  resiliation:{ label: 'Elle veut résilier',   icone: RotateCcw,     couleur: 'text-amber-600' },
  brouillon:  { label: 'Brouillon préparé',    icone: FileText,      couleur: 'text-violet-500' },
  alerte:     { label: 'Alerte',               icone: BellRing,      couleur: 'text-amber-500' },
  md_envoyee: { label: 'Mise en demeure envoyée', icone: Gavel,      couleur: 'text-red-700' },
  c6_envoye:  { label: 'Courriel des deux options envoyé', icone: Send, couleur: 'text-violet-600' },
  relance:    { label: 'Relance',              icone: Phone,         couleur: 'text-orange-500' },
  repondu:    { label: 'Elle a répondu',       icone: MessageCircleReply, couleur: 'text-violet-600' },
  entente:    { label: 'Entente confirmée',    icone: Handshake,     couleur: 'text-sky-500' },
  regle:      { label: 'Réglé avec Alveo',     icone: CheckCircle2,  couleur: 'text-emerald-500' },
  suspendu:   { label: 'Accès suspendu',       icone: Lock,          couleur: 'text-red-500' },
  collection: { label: 'Envoyé en collection', icone: Gavel,         couleur: 'text-red-700' },
  ferme:      { label: 'Dossier fermé',        icone: Archive,       couleur: 'text-gray-500' },
  reouvert:   { label: 'Dossier rouvert',      icone: RotateCcw,     couleur: 'text-amber-500' },
  note:       { label: 'Note',                 icone: StickyNote,    couleur: 'text-gray-400' },
}

const dollar = (n: number) => `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
const dateCourte = (s: string) => new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })
const dateHeure = (s: string) => new Date(s).toLocaleString('fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// ── Composant ─────────────────────────────────────────────────────────

export default function DefautsSection({ dossiers, membres, initial = null, initialAction = null }: { dossiers: Dossier[]; membres: Profile[]; initial?: string | null; initialAction?: string | null }) {
  const [filtre, setFiltre] = useState<'ouverts' | 'a_faire' | 'regles' | 'tous'>(dossiers.find(d => d.id === initial && !ouvert(d)) ? 'tous' : 'ouverts')
  const [choisi, setChoisi] = useState<string | null>(initial)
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
                        {d.test && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-900 text-white">TEST</span>}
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
          <Detail key={dossierChoisi.id} modeInitial={dossierChoisi.id === initial ? initialAction : null} d={dossierChoisi} p={prochaineAction(dossierChoisi, maintenant)} noms={noms} maintenant={maintenant} onFermer={() => setChoisi(null)} />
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

function Detail({ d, p, noms, maintenant, onFermer, modeInitial = null }: { d: Dossier; p: Prochaine | null; noms: Map<string, string>; maintenant: number; onFermer: () => void; modeInitial?: string | null }) {
  const [pending, start] = useTransition()
  const [mode, setMode] = useState<string | null>(modeInitial)
  const enSequence = ['avisee', 'relancee', 'recouvrement', 'mise_en_demeure'].includes(d.etape)
  const [texte, setTexte] = useState('')
  const [date, setDate] = useState('')
  const [nombre, setNombre] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)

  function ouvrir(type: string | null) {
    setMode(type); setErreur(null)
    if (type === 'capital') setNombre(d.capital_alveo != null ? String(d.capital_alveo) : '')
    if (type === 'pourcentage') setNombre(d.pct_formation != null ? String(d.pct_formation) : '')
  }

  const etapeIdx = ETAPES.findIndex(e => e.cle === d.etape)

  function faire(type: string) {
    if (type === 'entente' && !date) { setErreur('Indique la date promise.'); return }
    const v = nombre.trim() === '' ? null : Number(nombre.replace(',', '.').replace(/\s/g, ''))
    if ((type === 'capital' || type === 'pourcentage') && (v === null || !Number.isFinite(v))) { setErreur(type === 'capital' ? 'Indique le capital versé par Alveo.' : 'Indique le % complété.'); return }
    setErreur(null)
    start(async () => {
      try {
        await actionDossierAlveo(d.id, type, texte, type === 'entente' ? date : null, v)
        setMode(null); setTexte(''); setDate(''); setNombre('')
      } catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  const actions: { type: string; label: string; icone: typeof Mail }[] = ouvert(d) ? [
    { type: 'repondu',    label: 'Elle a répondu',  icone: MessageCircleReply },
    { type: 'resiliation', label: 'Elle veut résilier', icone: RotateCcw },
    { type: 'capital',    label: 'Capital',         icone: Wallet },
    { type: 'pourcentage', label: '% formation',    icone: Percent },
    { type: 'acces_retire', label: 'Accès retirés', icone: Lock },
    { type: 'relance',    label: 'Relancée',        icone: Phone },
    { type: 'entente',    label: 'Entente',         icone: Handshake },
    { type: 'regle',      label: 'Réglé',           icone: CheckCircle2 },
    { type: 'suspendu',   label: 'Suspendre accès', icone: Lock },
    { type: 'collection', label: 'Collection',      icone: Gavel },
    { type: 'ferme',      label: 'Fermer',          icone: Archive },
    { type: 'note',       label: 'Note',            icone: StickyNote },
  ].filter(a => a.type !== d.etape.replace('relancee', 'relance').replace('discussion', 'repondu'))
   .filter(a => !(a.type === 'acces_retire' && d.acces_retire_le) && !(a.type === 'resiliation' && d.resiliation_le) && !(a.type === 'relance' && enSequence)) : [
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
          {!['auto', 'md_envoyee', 'c6_envoye'].includes(p.type) && (
            <button disabled={pending} onClick={() => ouvrir(p.type)}
              className="mt-2.5 w-full py-2 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold disabled:opacity-50">
              {p.label}
            </button>
          )}
        </div>
      )}

      {/* Courriel préparé à relire et envoyer */}
      {d.brouillon && !(d.brouillon as any).envoye_le && <Brouillon d={d} />}

      {/* Séquence de courriels */}
      {(enSequence || d.c1_le) && <Sequence d={d} />}

      {/* Recouvrement : ce qu'il faut pour l'avis, et le calcul */}
      {(d.c3_le || d.resiliation_le || d.calcul?.capital != null) && <Recouvrement d={d} maintenant={maintenant} onAction={ouvrir} />}

      {/* Autres actions */}
      <div className="flex flex-wrap gap-1.5">
        {actions.map(a => (
          <button key={a.type} disabled={pending} onClick={() => ouvrir(mode === a.type ? null : a.type)}
            className={cn('flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors',
              mode === a.type ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50')}>
            <a.icone size={12} /> {a.label}
          </button>
        ))}
      </div>

      {mode && (
        <div className="space-y-2">
          {(mode === 'capital' || mode === 'pourcentage') && (
            <label className="block text-xs text-gray-500">
              {mode === 'capital' ? 'Capital versé par Alveo ($, taxes incluses)' : '% de formation complété dans Circle'}
              <input inputMode="decimal" value={nombre} onChange={e => setNombre(e.target.value)}
                placeholder={mode === 'capital' ? 'ex. 1694,76' : 'ex. 61'}
                className="mt-1 w-full px-3 py-2 rounded-[12px] border border-black/[0.1] text-sm tabular-nums" />
              {mode === 'capital' && d.capital_source === 'fiche' && !d.capital_confirme_le && (
                <span className="block mt-1 text-[11px] text-sky-700">Lu sur la fiche Alveo : montant total − montant qui restait avant le paiement sauté.</span>
              )}
            </label>
          )}
          {mode === 'entente' && (
            <label className="block text-xs text-gray-500">Date promise
              <input type="date" value={date} onChange={e => setDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-[12px] border border-black/[0.1] text-sm" />
            </label>
          )}
          <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={2}
            placeholder={mode === 'note' ? 'Note…' : mode === 'repondu' ? 'Ce qu\u2019elle a dit (Circle, courriel, texto)…' : 'Détail (optionnel) : appel, texto, réponse de l\u2019élève…'}
            className="w-full px-3 py-2 rounded-[12px] border border-black/[0.1] text-sm resize-none focus:outline-none focus:ring-2 focus:ring-violet-400" />
          {mode === 'resiliation' && <p className="text-[11px] text-gray-500">Les courriels automatiques s&apos;arrêtent. Le courriel des deux options est préparé en brouillon dans info@ dès que le capital et le % sont connus.</p>}
          {mode === 'acces_retire' && <p className="text-[11px] text-gray-500">À confirmer une fois l&apos;accès retiré dans Circle : l&apos;avis de recouvrement l&apos;indique à l&apos;élève.</p>}
          {mode === 'repondu' && <p className="text-[11px] text-gray-500">Les courriels automatiques s&apos;arrêtent pour ce dossier.</p>}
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

function Brouillon({ d }: { d: Dossier }) {
  const b = d.brouillon!
  const [adresse, setAdresse] = useState('')
  const [pending, start] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const a = b.a || d.courriel
  function envoyer() {
    if (b.n === '5' && !adresse.trim()) { setErreur("Ajoute l'adresse postale du contrat."); return }
    if (!confirm(`Envoyer « ${b.sujet} » à ${a} ?`)) return
    setErreur(null)
    start(async () => {
      try { await envoyerBrouillonAlveo(d.id, adresse) } catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
      <p className="text-[11px] font-medium text-amber-700 uppercase tracking-wide flex items-center gap-1"><FileText size={11} /> {b.n === '5' ? 'Mise en demeure prête' : 'Courriel des deux options prêt'}</p>
      <p className="text-xs text-gray-700"><span className="text-gray-400">À :</span> {a} · <span className="text-gray-400">Objet :</span> {b.sujet}</p>
      <div className="max-h-64 overflow-y-auto rounded-lg bg-white border border-gray-100 p-3 text-xs text-gray-800 leading-relaxed [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:mb-2"
        dangerouslySetInnerHTML={{ __html: b.n === '5' ? b.html.replace('[ADRESSE]', adresse.trim() ? adresse.replace(/</g, '&lt;') : '<mark>[adresse à compléter]</mark>') : b.html }} />
      {b.n === '5' && (
        <input value={adresse} onChange={e => setAdresse(e.target.value)} placeholder="Adresse postale du contrat"
          className="w-full px-3 py-2 rounded-[12px] border border-black/[0.1] text-sm bg-white" />
      )}
      {erreur && <p className="text-xs text-red-600">{erreur}</p>}
      <button onClick={envoyer} disabled={pending}
        className="w-full py-2 rounded-full bg-gray-900 hover:bg-gray-700 text-white text-sm font-semibold disabled:opacity-50">
        {pending ? 'Envoi…' : `Envoyer à ${a}`}
      </button>
      <p className="text-[10px] text-gray-400">Part de info@shecloses.ca, avec info@shecloses.ca en copie cachée.</p>
    </div>
  )
}

function Sequence({ d }: { d: Dossier }) {
  const auto = prochainAuto(d)
  const lignes: { n: string; label: string; le: string | null; prevu?: number }[] = [
    { n: '1', label: 'Avis de défaut', le: d.c1_le ?? null },
    { n: '2', label: 'Relance courte', le: d.c2_le ?? null },
    { n: '3', label: 'Dernier rappel', le: d.c3_le ?? null },
    { n: 'A', label: 'Fiche demandée à Alveo', le: d.fiche_demandee_le ?? null },
    { n: '4', label: 'Avis de recouvrement', le: d.c4_le ?? null },
    { n: '5', label: 'Mise en demeure', le: d.md_envoyee_le ?? null },
  ]
  if (d.resiliation_le) lignes.push({ n: '6', label: 'Les deux options', le: d.c6_envoye_le ?? null })
  return (
    <div>
      <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wide mb-2">Courriels</p>
      {!d.c1_le && <p className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mb-2">Courriel introuvable dans GHL : aucun courriel automatique ne part pour ce dossier.</p>}
      <ul className="space-y-1">
        {lignes.map(l => {
          const prochain = auto && (auto.n === l.n || (l.n === 'A' && auto.n === '3'))
          return (
            <li key={l.n} className="flex items-center gap-2 text-xs">
              <span className={cn('w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0',
                l.le ? 'bg-violet-600 text-white' : prochain ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-400')}>{l.n}</span>
              <span className={cn('flex-1', l.le ? 'text-gray-900' : 'text-gray-400')}>{l.label}</span>
              <span className="text-[11px] text-gray-400 tabular-nums">
                {l.le ? dateCourte(l.le) : prochain ? `prévu ${dateCourte(new Date(auto!.le).toISOString())}` : ''}
              </span>
            </li>
          )
        })}
      </ul>
      {(d.etape === 'discussion' || d.etape === 'entente') && <p className="text-[11px] text-gray-500 mt-2">Séquence arrêtée : l&apos;élève a répondu.</p>}
    </div>
  )
}

function Recouvrement({ d, maintenant, onAction }: { d: Dossier; maintenant: number; onAction: (t: string) => void }) {
  const c = d.calcul
  const taches = tachesRecouvrement(d)
  const ok = (v: boolean) => v ? <CheckCircle2 size={13} className="text-emerald-500 shrink-0" /> : <Clock size={13} className="text-amber-500 shrink-0" />
  const lignes = [
    { fait: !!d.capital_confirme_le, type: 'capital', texte: d.capital_confirme_le ? `Capital Alveo : ${dollar(Number(d.capital_alveo))}` : d.capital_alveo != null ? `Capital lu sur la fiche : ${dollar(Number(d.capital_alveo))} (à confirmer)` : d.fiche_demandee_le ? 'Capital : en attente de la fiche Alveo' : 'Capital : fiche pas encore demandée' },
    { fait: d.pct_formation != null, type: 'pourcentage', texte: d.pct_formation != null ? `Formation complétée : ${d.pct_formation} %${d.pct_source === 'circle' ? ' (lu dans Circle)' : ''}` : '% de formation : lu automatiquement dans Circle' },
    { fait: !!d.acces_retire_le, type: 'acces_retire', texte: d.acces_retire_le ? `Accès retirés le ${dateCourte(d.acces_retire_le)}` : 'Accès Circle : à retirer avant l\u2019avis' },
  ]
  return (
    <div className="rounded-xl border border-gray-100 p-3 space-y-3">
      <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wide flex items-center gap-1"><Calculator size={11} /> Recouvrement</p>
      <ul className="space-y-1.5">
        {lignes.map(l => (
          <li key={l.type} className="flex items-center gap-2 text-xs">
            {ok(l.fait)}
            <span className="flex-1 text-gray-700">{l.texte}</span>
            {!l.fait && taches.some(t => t.type === l.type && t.echeance <= maintenant) && (
              <button onClick={() => onAction(l.type)} className="text-[11px] font-medium text-violet-600 hover:text-violet-800">Faire</button>
            )}
          </li>
        ))}
      </ul>
      {c && (
        <div>
          <table className="w-full text-[11px]">
            <tbody className="divide-y divide-gray-50">
              {c.services.map(x => (
                <tr key={x.service}>
                  <td className="py-1 text-gray-600">{x.service}<span className="text-gray-400"> · {x.detail}</span></td>
                  <td className="py-1 text-right tabular-nums text-gray-900">{dollar(Number(x.consomme))}</td>
                </tr>
              ))}
              <tr><td className="py-1 text-gray-500">Consommé avant taxes</td><td className="py-1 text-right tabular-nums">{dollar(Number(c.consomme_ht))}</td></tr>
              <tr><td className="py-1 text-gray-500">TPS + TVQ</td><td className="py-1 text-right tabular-nums">{dollar(Number(c.tps) + Number(c.tvq))}</td></tr>
              <tr><td className="py-1 text-gray-700 font-medium">Consommé taxes incluses</td><td className="py-1 text-right tabular-nums font-medium">{dollar(Number(c.consomme_ttc))}</td></tr>
              {c.capital != null && <tr><td className="py-1 text-gray-500">Capital versé par Alveo</td><td className="py-1 text-right tabular-nums">− {dollar(Number(c.capital))}</td></tr>}
              {c.solde != null && <tr><td className="py-1 text-gray-900 font-semibold">Solde dû</td><td className="py-1 text-right tabular-nums font-semibold text-red-600">{dollar(Number(c.solde))}</td></tr>}
            </tbody>
          </table>
          <p className="text-[10px] text-gray-400 mt-1">Grille {c.grille === 5000 ? '5 000' : '4 000'} $ (formation à {dollar(Number(c.prix_total_ttc))} taxes incluses) · même méthode que les remboursements.</p>
        </div>
      )}
    </div>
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

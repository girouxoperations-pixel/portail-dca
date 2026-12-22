'use client'

import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { ArrowUpRight, ArrowDownRight, Minus, AlertTriangle, Flame } from 'lucide-react'
import { cn } from '@/lib/utils'
import { taux, type SanteDep, type LigneDep, type Chiffres, type Statut } from '@/lib/santeDepartement'

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const nombre = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 }).format(n)
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`)
const prenom = (n: string) => n.split(' ')[0]
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'

const STATUTS: Record<Statut, { label: string; classe: string; point: string }> = {
  feu:        { label: 'En feu',       classe: 'bg-[#34c759]/12 text-[#248a3d]', point: 'bg-[#34c759]' },
  cible:      { label: 'Sur la cible', classe: 'bg-gray-100 text-gray-700',       point: 'bg-gray-400' },
  surveiller: { label: 'À surveiller', classe: 'bg-[#ff9500]/12 text-[#b25000]',  point: 'bg-[#ff9500]' },
  alerte:     { label: 'Alerte',       classe: 'bg-[#ff3b30]/10 text-[#c93400]',  point: 'bg-[#ff3b30]' },
}

function Delta({ a, p, bas, ratio }: { a: number | null; p: number | null; bas?: boolean; ratio?: boolean }) {
  if (a === null || p === null || p === 0) return <span className="text-[12px] text-gray-400">—</span>
  const e = ratio ? a - p : (a - p) / Math.abs(p)
  const bon = bas ? e <= 0 : e >= 0
  const Icone = Math.abs(e) < 0.005 ? Minus : e > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-[12px] font-medium tabular-nums', Math.abs(e) < 0.005 ? 'text-gray-500' : bon ? 'text-[#248a3d]' : 'text-[#c93400]')}>
      <Icone size={13} />{e > 0 ? '+' : ''}{ratio ? `${Math.round(e * 100)} pts` : `${Math.round(e * 100)} %`}
    </span>
  )
}

function Tuile({ titre, valeur, a, p, bas, ratio, sous }: { titre: string; valeur: string; a: number | null; p: number | null; bas?: boolean; ratio?: boolean; sous?: string }) {
  return (
    <div className={cn(carte, 'p-5')}>
      <p className="text-[12.5px] font-medium text-gray-500">{titre}</p>
      <p className="mt-1.5 text-[30px] leading-none font-semibold tracking-tight tabular-nums text-gray-900">{valeur}</p>
      <div className="mt-2 flex items-center gap-2"><Delta a={a} p={p} bas={bas} ratio={ratio} /><span className="text-[11.5px] text-gray-400">vs période préc.</span></div>
      {sous && <p className="mt-1 text-[11.5px] text-gray-500">{sous}</p>}
    </div>
  )
}

function Courbe({ v }: { v: number[] }) {
  const max = Math.max(1, ...v)
  return (
    <div className="flex h-7 w-24 items-end gap-[2px]">
      {v.map((x, i) => <div key={i} className={cn('flex-1 rounded-[2px]', i === v.length - 1 ? 'bg-gray-900' : 'bg-gray-300')} style={{ height: `${Math.max(4, (x / max) * 100)}%` }} />)}
    </div>
  )
}

function RythmeBarre({ l }: { l: LigneDep }) {
  if (l.rythme === null) return <span className="text-[12px] text-gray-400">Pas d&apos;objectif</span>
  const w = Math.min(100, l.rythme * 66.7)  // 100 % du rythme = 2/3 de la barre
  return (
    <div className="w-36">
      <div className="relative h-1.5 rounded-full bg-black/[0.06]">
        <div className={cn('absolute inset-y-0 left-0 rounded-full', l.rythme >= 1 ? 'bg-[#34c759]' : l.rythme >= 0.85 ? 'bg-[#ffcc00]' : 'bg-[#ff3b30]')} style={{ width: `${w}%` }} />
        <div className="absolute -top-1 -bottom-1 w-[2px] rounded bg-gray-900/60" style={{ left: 'calc(66.7% - 1px)' }} />
      </div>
      <p className="mt-1 text-[11.5px] tabular-nums text-gray-500">{Math.round(l.rythme * 100)} % du rythme</p>
    </div>
  )
}

export default function SanteDepartementView({ s, aujourdhui }: { s: SanteDep; aujourdhui: string }) {
  const router = useRouter(); const pathname = usePathname(); const sp = useSearchParams()
  const closer = s.role === 'closer'
  const a = s.equipe.actuel, p = s.equipe.precedent
  const ta = taux(s.role, a), tp = taux(s.role, p)
  const nb = (st: Statut) => s.lignes.filter(l => l.statut === st)
  const aSurveiller = s.lignes.filter(l => l.statut === 'alerte' || l.statut === 'surveiller')
  const performent = [...s.lignes].filter(l => l.statut === 'feu' || l.statut === 'cible').sort((x, y) => (y.rythme ?? 0) - (x.rythme ?? 0)).slice(0, 4)
  const maxSem = Math.max(1, ...s.semaines.map(w => w.volume))
  const setPeriode = (v: string) => { const q = new URLSearchParams(sp.toString()); q.set('p', v); router.push(`${pathname}?${q}`) }
  const parJour = (c: Chiffres) => (c.joursActifs ? (closer ? c.prevus : c.appels) / c.joursActifs : 0)
  const attenduEquipe = s.equipe.objectif * (s.joursEcoules / Math.max(1, s.joursTotal))
  const dateC = (x: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(x + 'T00:00:00Z'))

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[28px] font-semibold tracking-[-0.02em] text-gray-900">Département {closer ? 'Closers' : 'Setters'}</h2>
          <p className="text-[13px] text-gray-500">{s.equipe.effectif} {closer ? 'closers' : 'setters'} · {s.joursEcoules} jour{s.joursEcoules > 1 ? 's' : ''} travaillé{s.joursEcoules > 1 ? 's' : ''} sur {s.joursTotal} · du {dateC(s.debut)} au {dateC(aujourdhui)}</p>
        </div>
        <div className="flex rounded-full bg-gray-100 p-1">
          {(['semaine', 'mois'] as const).map(v => (
            <button key={v} onClick={() => setPeriode(v)} className={cn('rounded-full px-4 py-1.5 text-[13px] font-medium', s.periode === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
              {v === 'semaine' ? 'Cette semaine' : 'Ce mois-ci'}
            </button>
          ))}
        </div>
      </div>

      {/* Résultat du département */}
      <section className={cn(carte, 'p-6 sm:p-8')}>
        <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-8 items-center">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">{closer ? 'Cash encaissé par le département' : 'Cash des ventes settées'}</p>
            <div className="mt-1 flex items-baseline gap-3 flex-wrap">
              <span className="text-[48px] leading-none font-semibold tracking-[-0.03em] tabular-nums text-gray-900">{argent(a.cash)}</span>
              {s.equipe.objectif > 0 && <span className="text-[18px] text-gray-400 tabular-nums">/ {argent(s.equipe.objectif)}</span>}
              <Delta a={a.cash} p={p.cash} />
            </div>
            {s.equipe.objectif > 0 ? (
              <>
                <div className="relative mt-5 h-3 rounded-full bg-black/[0.06]">
                  <div className={cn('absolute inset-y-0 left-0 rounded-full', a.cash >= attenduEquipe ? 'bg-[#34c759]' : 'bg-violet-600')} style={{ width: `${Math.min(100, (a.cash / s.equipe.objectif) * 100)}%` }} />
                  <div className="absolute -top-1 -bottom-1 w-[2px] rounded bg-gray-900/70" style={{ left: `calc(${Math.min(100, (attenduEquipe / s.equipe.objectif) * 100)}% - 1px)` }} />
                </div>
                <p className={cn('mt-2 text-[13px] font-medium', a.cash >= attenduEquipe ? 'text-[#248a3d]' : 'text-[#c93400]')}>
                  {a.cash >= attenduEquipe ? `En avance de ${argent(a.cash - attenduEquipe)}` : `En retard de ${argent(attenduEquipe - a.cash)}`}{' '}sur le rythme de l&apos;objectif
                </p>
              </>
            ) : <p className="mt-3 text-[13px] text-gray-400">Aucun objectif de cash fixé pour cette période (page Objectifs).</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['feu', 'cible', 'surveiller', 'alerte'] as Statut[]).map(st => (
              <div key={st} className="rounded-[16px] bg-gray-50 px-4 py-3">
                <div className="flex items-center gap-2"><span className={cn('h-2.5 w-2.5 rounded-full', STATUTS[st].point)} /><span className="text-[12.5px] text-gray-500">{STATUTS[st].label}</span></div>
                <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-gray-900">{nb(st).length}</p>
                <p className="mt-1 truncate text-[11.5px] text-gray-500">{nb(st).map(l => prenom(l.nom)).join(', ') || '—'}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Indicateurs clés */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {closer ? <>
          <Tuile titre="Ventes" valeur={String(a.ventes)} a={a.ventes} p={p.ventes} />
          <Tuile titre="RDV prévus" valeur={String(a.prevus)} a={a.prevus} p={p.prevus} sous={`${nombre(a.prevus / Math.max(1, s.equipe.effectif) / Math.max(1, s.joursEcoules))} par closer par jour`} />
          <Tuile titre="Taux de show" valeur={pct(ta.show)} a={ta.show} p={tp.show} ratio />
          <Tuile titre="Taux de pitch" valeur={pct(ta.pitch)} a={ta.pitch} p={tp.pitch} ratio sous="pitchs ÷ shows" />
          <Tuile titre="Taux de closing" valeur={pct(ta.close)} a={ta.close} p={tp.close} ratio sous="ventes ÷ shows" />
          <Tuile titre="Cash par vente" valeur={a.ventes ? argent(a.cash / a.ventes) : '—'} a={a.ventes ? a.cash / a.ventes : null} p={p.ventes ? p.cash / p.ventes : null} />
          <Tuile titre="Cash encaissé à la vente" valeur={pct(ta.avance)} a={ta.avance} p={tp.avance} ratio sous="part du contrat payée le jour même" />
          <Tuile titre="Remboursements (90 jours)" valeur={pct(s.equipe.qualite.tauxRemb)} a={null} p={null} sous={`${s.equipe.qualite.rembourses90} sur ${s.equipe.qualite.ventes90} ventes · versements en retard : ${pct(s.equipe.qualite.tauxDefaut)}`} />
        </> : <>
          <Tuile titre="Appels" valeur={nombre(a.appels)} a={a.appels} p={p.appels} sous={`${nombre(a.appels / Math.max(1, s.equipe.effectif) / Math.max(1, s.joursEcoules))} par setter par jour`} />
          <Tuile titre="Taux de contact" valeur={pct(ta.contact)} a={ta.contact} p={tp.contact} ratio sous="contacts ÷ appels" />
          <Tuile titre="RDV bookés" valeur={String(a.rdv)} a={a.rdv} p={p.rdv} />
          <Tuile titre="Taux de booking" valeur={pct(ta.booking)} a={ta.booking} p={tp.booking} ratio sous="RDV ÷ contacts" />
          <Tuile titre="Confirmations webi" valeur={String(a.confirmations)} a={a.confirmations} p={p.confirmations} />
          <Tuile titre="Ventes settées" valeur={String(a.ventes)} a={a.ventes} p={p.ventes} sous={a.rdv ? `${pct(a.ventes / a.rdv)} des RDV` : undefined} />
          <Tuile titre="Show de leurs RDV" valeur={pct(ta.show)} a={ta.show} p={tp.show} ratio sous={`${a.showsSet} présentes sur ${a.agendaSet} RDV à l'agenda`} />
          <Tuile titre="Remboursements (90 jours)" valeur={pct(s.equipe.qualite.tauxRemb)} a={null} p={null} sous={`${s.equipe.qualite.rembourses90} des ${s.equipe.qualite.ventes90} ventes settées`} />
        </>}
      </div>

      {/* À surveiller / Qui performe */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={cn(carte, 'p-6')}>
          <h3 className="flex items-center gap-2 text-[17px] font-semibold text-gray-900"><AlertTriangle size={17} className="text-[#ff9500]" /> À surveiller</h3>
          {aSurveiller.length === 0 ? <p className="mt-3 text-[13px] text-gray-500">Personne. Tout le département roule. ✨</p> : (
            <ul className="mt-3 divide-y divide-black/[0.05]">
              {aSurveiller.map(l => (
                <li key={l.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`?u=${l.id}`} className="font-semibold text-gray-900 hover:text-violet-700">{l.nom}</Link>
                    <span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-medium', STATUTS[l.statut].classe)}>{STATUTS[l.statut].label}</span>
                  </div>
                  <ul className="mt-1 space-y-0.5">
                    {l.signaux.map((sg, k) => <li key={k} className={cn('text-[13px]', sg.grave ? 'text-[#c93400]' : 'text-gray-600')}>• {sg.texte}</li>)}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={cn(carte, 'p-6')}>
          <h3 className="flex items-center gap-2 text-[17px] font-semibold text-gray-900"><Flame size={17} className="text-[#FF2D55]" /> Qui performe</h3>
          {performent.length === 0 ? <p className="mt-3 text-[13px] text-gray-500">Pas encore assez de données pour cette période.</p> : (
            <ul className="mt-3 divide-y divide-black/[0.05]">
              {performent.map(l => {
                const t = taux(s.role, l.actuel)
                return (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <Link href={`?u=${l.id}`} className="font-semibold text-gray-900 hover:text-violet-700">{l.nom}</Link>
                      <p className="text-[12.5px] text-gray-500">
                        {closer ? `${l.actuel.ventes} ventes · closing ${pct(t.close)} · show ${pct(t.show)}` : `${l.actuel.rdv} RDV · booking ${pct(t.booking)} · ${l.actuel.ventes} ventes`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[17px] font-semibold tabular-nums text-gray-900">{argent(l.actuel.cash)}</p>
                      {l.rythme !== null && <p className="text-[12px] font-medium tabular-nums text-[#248a3d]">{Math.round(l.rythme * 100)} % du rythme</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Tendance 8 semaines */}
      <section className={cn(carte, 'p-6 sm:p-8')}>
        <h3 className="text-[17px] font-semibold text-gray-900">Tendance sur 8 semaines</h3>
        <p className="text-[13px] text-gray-500">{closer ? 'Cash encaissé par le département' : 'RDV bookés par le département'} chaque semaine{closer ? ', avec le nombre de ventes' : ''}.</p>
        <div className="mt-6 flex h-44 items-end gap-3">
          {s.semaines.map((w, k) => (
            <div key={w.debut} className="flex flex-1 flex-col items-center gap-1.5">
              <span className="text-[11.5px] font-medium tabular-nums text-gray-700">{closer ? `${Math.round(w.volume / 1000)} k$` : w.volume}</span>
              <div className={cn('w-full rounded-t-[6px]', k === s.semaines.length - 1 ? 'bg-violet-600' : 'bg-violet-200')} style={{ height: `${Math.max(3, (w.volume / maxSem) * 120)}px` }} />
              <span className="text-[11px] text-gray-400">{dateC(w.debut)}</span>
              {closer && <span className="text-[11px] text-gray-500">{w.ventes} v.</span>}
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11.5px] text-gray-400">La dernière barre est la semaine en cours (pas finie).</p>
      </section>

      {/* L'équipe, une ligne par personne */}
      <section className={cn(carte, 'overflow-hidden')}>
        <div className="px-6 pt-6 pb-3 sm:px-8">
          <h3 className="text-[17px] font-semibold text-gray-900">Chaque {closer ? 'closer' : 'setter'}</h3>
          <p className="text-[13px] text-gray-500">Clique sur un nom pour ouvrir son Mon suivi.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-[13px]">
            <thead>
              <tr className="border-b border-black/[0.06] text-left text-[11px] font-medium uppercase tracking-[0.05em] text-gray-400 whitespace-nowrap [&>th]:px-2">
                <th className="py-2.5 !pl-6 sm:!pl-8">Membre</th>
                <th className="py-2.5">Statut</th>
                <th className="py-2.5">Rythme</th>
                <th className="py-2.5 text-right">Cash</th>
                {closer ? <>
                  <th className="py-2.5 text-right">RDV / jour</th>
                  <th className="py-2.5 text-right">Show</th>
                  <th className="py-2.5 text-right">Pitch</th>
                  <th className="py-2.5 text-right">Closing</th>
                  <th className="py-2.5 text-right">Ventes</th>
                  <th className="py-2.5 text-right" title="Part du contrat payée le jour de la vente">À la vente</th>
                  <th className="py-2.5 text-right" title="Ventes des 90 derniers jours remboursées depuis">Remb. 90 j</th>
                </> : <>
                  <th className="py-2.5 text-right">Appels / jour</th>
                  <th className="py-2.5 text-right">Contact</th>
                  <th className="py-2.5 text-right">Booking</th>
                  <th className="py-2.5 text-right">RDV</th>
                  <th className="py-2.5 text-right">Confirm.</th>
                  <th className="py-2.5 text-right">Rebooks</th>
                  <th className="py-2.5 text-right" title="Présentes ÷ RDV de ses prospects à l'agenda des closers">Show RDV</th>
                  <th className="py-2.5 text-right">Ventes</th>
                  <th className="py-2.5 text-right" title="Ventes settées des 90 derniers jours remboursées depuis">Remb. 90 j</th>
                </>}
                <th className="py-2.5">8 semaines</th>
                <th className="py-2.5 !pr-6 sm:!pr-8 text-right">Dernière activité</th>
              </tr>
            </thead>
            <tbody>
              {s.lignes.map(l => {
                const t = taux(s.role, l.actuel), te = ta
                const vsBas = (x: number | null, eq: number | null) => (x !== null && eq !== null ? (x > Math.max(0.08, eq * 1.5) ? 'text-[#c93400]' : x < eq * 0.7 ? 'text-[#248a3d]' : 'text-gray-900') : 'text-gray-900')
                const vs = (x: number | null, eq: number | null) => (x !== null && eq !== null && eq > 0 ? (x < eq * 0.85 ? 'text-[#c93400]' : x > eq * 1.1 ? 'text-[#248a3d]' : 'text-gray-900') : 'text-gray-900')
                return (
                  <tr key={l.id} className="border-b border-black/[0.04] last:border-0 hover:bg-gray-50/70 whitespace-nowrap [&>td]:px-2">
                    <td className="py-3 !pl-6 sm:!pl-8"><Link href={`?u=${l.id}`} className="font-semibold text-gray-900 hover:text-violet-700">{l.nom}</Link></td>
                    <td className="py-3"><span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-medium', STATUTS[l.statut].classe)}>{STATUTS[l.statut].label}</span></td>
                    <td className="py-3"><RythmeBarre l={l} /></td>
                    <td className="py-3 text-right tabular-nums"><span className="font-semibold text-gray-900">{argent(l.actuel.cash)}</span>{l.objectif > 0 && <span className="block text-[11px] text-gray-400">/ {argent(l.objectif)}</span>}</td>
                    {closer ? <>
                      <td className="py-3 text-right tabular-nums">{nombre(parJour(l.actuel))}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.show, te.show))}>{pct(t.show)}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.pitch, te.pitch))}>{pct(t.pitch)}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.close, te.close))}>{pct(t.close)}</td>
                      <td className="py-3 text-right tabular-nums font-semibold text-gray-900">{l.actuel.ventes}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.avance, te.avance))}>{pct(t.avance)}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vsBas(l.qualite.tauxRemb, s.equipe.qualite.tauxRemb))}>{pct(l.qualite.tauxRemb)}</td>
                    </> : <>
                      <td className="py-3 text-right tabular-nums">{nombre(parJour(l.actuel))}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.contact, te.contact))}>{pct(t.contact)}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.booking, te.booking))}>{pct(t.booking)}</td>
                      <td className="py-3 text-right tabular-nums font-semibold text-gray-900">{l.actuel.rdv}</td>
                      <td className="py-3 text-right tabular-nums">{l.actuel.confirmations}</td>
                      <td className="py-3 text-right tabular-nums">{l.actuel.rebooks}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vs(t.show, te.show))}>{pct(t.show)}</td>
                      <td className="py-3 text-right tabular-nums font-semibold text-gray-900">{l.actuel.ventes}</td>
                      <td className={cn('py-3 text-right tabular-nums font-medium', vsBas(l.qualite.tauxRemb, s.equipe.qualite.tauxRemb))}>{pct(l.qualite.tauxRemb)}</td>
                    </>}
                    <td className="py-3"><Courbe v={l.tendance} /></td>
                    <td className="py-3 !pr-6 sm:!pr-8 text-right text-gray-500">{l.derniereActivite ? (l.derniereActivite === aujourdhui ? "Aujourd'hui" : dateC(l.derniereActivite)) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="px-6 sm:px-8 py-4 text-[11.5px] text-gray-400">
          Taux en vert : plus de 10 % au-dessus de l&apos;équipe · en rouge : plus de 15 % en dessous. Statut : <b>Alerte</b> = aucune activité depuis 3 jours, gros retard ou taux très bas ; <b>À surveiller</b> = au moins un signal ; <b>En feu</b> = au moins 110 % du rythme de son objectif.
        </p>
      </section>
    </div>
  )
}

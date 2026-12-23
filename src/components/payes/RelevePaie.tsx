'use client'

// Relevé de paie d'une personne pour une période : le total, comment on y arrive, et chaque ligne avec son calcul.
// Le même relevé sert à la gestion (vérifier, approuver) et à la membre (consulter sa paie).

import { CircleAlert, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PersonnePaie, TypeLigne } from '@/lib/paie'

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
const arrondi = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const pct = (x: number) => `${Math.round(x * 1000) / 10} %`
const TYPE: Record<TypeLigne, string> = { vente: 'Nouvelle vente', recurrent: 'Récurrent', alveo: 'Alveo', bonus: 'Bonus', remboursement: 'Remboursement' }
const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
const libelleBonus = (c: string) => {
  const m = c.match(/Bonus (\d+)k \((\d{4})-(\d{2})\)/)
  const r = c.match(/Reprise bonus (\d+)k \((\d{4})-(\d{2})\)/)
  if (m) return `Palier de ${Number(m[1]).toLocaleString('fr-CA')} 000 $ atteint en ${MOIS[Number(m[3]) - 1]}`
  if (r) return `Bonus ${r[1]} k repris (${MOIS[Number(r[3]) - 1]}) : redescendue sous le palier`
  return c.replace(/^—\s*|\s*—$/g, '')
}
const CSM: Record<string, string> = { virement_2pct: 'Virement 2 %', cert_setter: 'Certification setter', cert_closer: 'Certification closer', placement: 'Placement', upsell: 'Upsell' }

function Section({ titre, total, children, note }: { titre: string; total: number; children: React.ReactNode; note?: string }) {
  return (
    <section>
      <div className="flex items-baseline justify-between border-b border-gray-200 pb-2">
        <h3 className="text-[15px] font-semibold text-gray-900">{titre}</h3>
        <p className={cn('text-[15px] font-semibold tabular-nums', total < 0 ? 'text-rose-600' : 'text-gray-900')}>{argent(total)}</p>
      </div>
      {note && <p className="mt-2 text-[12.5px] text-gray-500">{note}</p>}
      <div className="divide-y divide-gray-100">{children}</div>
    </section>
  )
}

function Rangee({ gauche, sous, droite, calcul, alerte }: { gauche: string; sous?: string; droite: number; calcul?: string; alerte?: string }) {
  return (
    <div className="py-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-[14px] text-gray-900">{gauche}</p>
          {sous && <p className="text-[12px] text-gray-500">{sous}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className={cn('text-[14px] tabular-nums', droite < 0 ? 'text-rose-600' : 'text-gray-900')}>{argent(droite)}</p>
          {calcul && <p className="text-[11.5px] tabular-nums text-gray-400">{calcul}</p>}
        </div>
      </div>
      {alerte && <p className="mt-1 flex items-center gap-1 text-[12px] text-amber-700"><CircleAlert className="h-3.5 w-3.5" /> {alerte}</p>}
    </div>
  )
}

export default function RelevePaie({ p, periode, pourMembre }: { p: PersonnePaie; periode: string; pourMembre?: boolean }) {
  const nouvelles = p.lignes.filter(l => (l.type === 'vente' || l.type === 'alveo') && l.montant > 0)
  const recurrents = p.lignes.filter(l => l.type === 'recurrent' && l.montant > 0)
  const bonus = p.lignes.filter(l => l.type === 'bonus' && l.montant > 0)
  const ajust = p.lignes.filter(l => l.type === 'remboursement' || l.montant < 0)
  const totalBonus = p.bonus + p.override
  const composantes = [
    { l: 'Salaire', v: p.salaire }, { l: 'Nouvelles ventes', v: p.nouvelles }, { l: 'Récurrents', v: p.recurrents }, { l: 'Commissions CSM', v: p.csm }, { l: 'Bonus', v: totalBonus }, { l: 'Ajustements', v: p.ajustements },
  ].filter(c => c.v !== 0)
  const tu = pourMembre

  return (
    <div className="space-y-7">
      {/* Total et équation */}
      <div>
        <p className="text-[13px] text-gray-500">{tu ? 'Ta paie' : `Paie de ${p.nom.split(' ')[0]}`} · {periode}</p>
        <p className="mt-1 text-[40px] font-semibold leading-none tracking-tight tabular-nums text-gray-900">{argent(p.total)}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] tabular-nums text-gray-600">
          {composantes.map((c, i) => (
            <span key={c.l} className="flex items-center gap-2">
              {i > 0 && <span className="text-gray-300">{c.v < 0 ? '−' : '+'}</span>}
              <span><span className="text-gray-400">{c.l}</span> {arrondi(i > 0 ? Math.abs(c.v) : c.v)}</span>
            </span>
          ))}
          {composantes.length > 1 && <><span className="text-gray-300">=</span><b className="font-semibold text-gray-900">{arrondi(p.total)}</b></>}
        </div>
        {!tu && p.alertes.length > 0 && (
          <div className="mt-4 space-y-1.5 rounded-[14px] bg-amber-50/70 p-3.5">
            {p.alertes.map((a, i) => <p key={i} className={cn('flex items-center gap-2 text-[13px]', a.ton === 'rouge' ? 'text-rose-700' : 'text-amber-800')}><CircleAlert className="h-3.5 w-3.5 shrink-0" /> {a.texte}</p>)}
          </div>
        )}
        {!tu && p.alertes.length === 0 && <p className="mt-4 flex items-center gap-1.5 text-[13px] text-emerald-700"><Check className="h-3.5 w-3.5" /> Chaque commission correspond au taux, aucune vente oubliée, aucune vente remboursée encore payée.</p>}
      </div>

      {p.salaire !== 0 && (
        <Section titre="Salaire" total={p.salaire}>
          <Rangee gauche="Salaire fixe de la période" sous={p.payroll ? 'Payroll' : 'Hors payroll'} droite={p.salaire} />
        </Section>
      )}

      {[
        { titre: 'Commissions sur les nouvelles ventes', total: p.nouvelles, lignes: nouvelles, oublis: p.sansCommission.filter(x => !x.recurrent) },
        { titre: 'Commissions sur les récurrents', total: p.recurrents, lignes: recurrents, oublis: p.sansCommission.filter(x => x.recurrent) },
      ].filter(g => g.lignes.length || g.oublis.length).map(g => (
        <Section key={g.titre} titre={g.titre} total={g.total} note={`Chaque commission = ${tu ? 'ton' : 'son'} taux × le cash encaissé.`}>
          {g.lignes.map(l => (
            <Rangee key={l.id + l.role} gauche={l.client}
              sous={`${TYPE[l.type]} · ${dateC(l.date)}${l.role === 'setter' && p.role !== 'setter' ? ' · comme setter' : ''}`}
              droite={l.montant}
              calcul={l.taux !== null && l.collecte !== null ? `${pct(l.taux)} × ${arrondi(l.collecte)}` : l.collecte !== null ? `sur ${arrondi(l.collecte)}` : undefined}
              alerte={l.rembourse ? 'Cette vente a été remboursée : la commission devrait être retirée.' : l.ecart && l.attendu !== null && !tu ? `Le calcul donne ${argent(l.attendu)}.` : undefined} />
          ))}
          {g.oublis.map((x, i) => (
            <Rangee key={'sc' + i} gauche={x.client} sous={`${x.recurrent ? 'Versement' : 'Vente'} du ${dateC(x.date)} · ${arrondi(x.collecte)} encaissés`} droite={0}
              alerte={tu ? 'Pas encore de commission pour ce paiement : la gestion va vérifier.' : 'Paiement à son nom sans commission.'} />
          ))}
        </Section>
      ))}

      {p.csmLignes.length > 0 && (
        <Section titre="Commissions CSM" total={p.csm}>
          {p.csmLignes.map((c, i) => <Rangee key={'csm' + i} gauche={c.client} sous={`${CSM[c.type] ?? c.type} · ${dateC(c.date)}`} droite={c.montant} />)}
        </Section>
      )}

      {(bonus.length > 0 || p.override !== 0) && (
        <Section titre="Bonus" total={totalBonus}>
          {bonus.map(l => <Rangee key={l.id + l.role} gauche={libelleBonus(l.client)} sous={dateC(l.date)} droite={l.montant} />)}
          {p.override !== 0 && <Rangee gauche={`Override ${pct(p.overridePct)}`} sous="Sur le cash collecté de toute l'équipe dans la période" droite={p.override} />}
        </Section>
      )}

      {ajust.length > 0 && (
        <Section titre="Ajustements" total={p.ajustements} note="Commissions retirées sur des ventes remboursées, ou bonus repris.">
          {ajust.map(l => <Rangee key={l.id + l.role} gauche={libelleBonus(l.client)} sous={`${TYPE[l.type]} · ${dateC(l.date)}`} droite={l.montant} />)}
        </Section>
      )}
    </div>
  )
}

'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { enregistrerPlanInvestissement, ajouterInvestissement, supprimerInvestissement } from '@/app/(portal)/objectifs/actions'

// « Fais travailler ton argent » : combien je mets, pendant combien de temps, à quel rendement,
// et ce que ça devient (en dollars d'aujourd'hui si on veut), avec le revenu que ça peut payer chaque mois.

const INFLATION = 0.02
const RETRAIT = 0.04          // règle du 4 % : ce qu'on peut retirer chaque année sans vider le capital
const RENDEMENTS = [
  { taux: 0.05, nom: 'Prudent', exemple: 'Surtout des obligations' },
  { taux: 0.07, nom: 'Équilibré', exemple: "Un mélange d'actions et d'obligations" },
  { taux: 0.10, nom: 'Croissance', exemple: 'Surtout des actions' },
] as const
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const court = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} M$` : n >= 1000 ? `${Math.round(n / 1000)} k$` : `${Math.round(n)} $`

export interface PlanInvestissement { initial: number; mensuel: number; annees: number; debut?: string; taux?: number; hausse?: number; age?: number | null; objectif?: number | null }
export interface Investissement { id: string; date: string; montant: number; note: string | null }

/** Projection mois par mois : versement mensuel qui augmente chaque année de « hausse ». */
export function projeter(p: PlanInvestissement, annees = p.annees) {
  const taux = p.taux ?? 0.10
  const tm = Math.pow(1 + taux, 1 / 12) - 1
  const parAnnee: { annee: number; investi: number; valeur: number }[] = []
  let valeur = p.initial, investi = p.initial, mensuel = p.mensuel
  for (let m = 1; m <= annees * 12; m++) {
    valeur = valeur * (1 + tm) + mensuel
    investi += mensuel
    if (m % 12 === 0) { parAnnee.push({ annee: m / 12, investi, valeur }); mensuel *= 1 + (p.hausse ?? 0) }
  }
  return { valeur, investi, interets: valeur - investi, parAnnee }
}

/** Versement mensuel nécessaire pour atteindre « cible » en « annees ». */
function mensuelPour(p: PlanInvestissement, cible: number) {
  const base = projeter({ ...p, mensuel: 0 }).valeur
  const un = projeter({ ...p, initial: 0, mensuel: 1 }).valeur
  return un > 0 ? Math.max(0, (cible - base) / un) : 0
}

function Champ({ label, valeur, onChange, unite, max, aide }: { label: string; valeur: number; onChange: (n: number) => void; unite: string; max?: number; aide?: string }) {
  return (
    <label className="block">
      <span className="text-[12.5px] font-medium text-gray-700">{label}</span>
      <div className="mt-1 flex items-center rounded-[12px] bg-gray-50 ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-violet-500">
        <input type="number" min={0} max={max} inputMode="decimal" value={valeur || ''} placeholder="0"
          onChange={e => onChange(Math.max(0, Math.min(max ?? Infinity, Number(e.target.value) || 0)))}
          className="w-full bg-transparent px-3.5 py-2.5 text-[16px] font-semibold tabular-nums outline-none" />
        <span className="shrink-0 whitespace-nowrap pr-3.5 text-[13px] text-gray-400">{unite}</span>
      </div>
      {aide && <span className="mt-1 block text-[11.5px] text-gray-400">{aide}</span>}
    </label>
  )
}

function Groupe({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400">{titre}</p>
      {children}
    </div>
  )
}

export default function CalculateurInvestissement({ plan, peutModifier, paieMois, investissements = [], aujourdhui }: {
  plan: PlanInvestissement | null
  peutModifier: boolean
  paieMois: number
  investissements?: Investissement[]
  aujourdhui?: string
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [sauve, setSauve] = useState(false)
  const [p, setP] = useState<PlanInvestissement>({ taux: 0.10, hausse: 0, age: null, objectif: null, ...(plan ?? { initial: 0, mensuel: 500, annees: 10 }) })
  const [aujourdhuiDollars, setAujourdhuiDollars] = useState(false)
  const [survol, setSurvol] = useState<number | null>(null)
  const set = (x: Partial<PlanInvestissement>) => setP(v => ({ ...v, ...x }))
  const modifie = !plan || (['initial', 'mensuel', 'annees', 'taux', 'hausse', 'age', 'objectif'] as const).some(k => (p[k] ?? null) !== (plan[k] ?? (k === 'taux' ? 0.1 : k === 'hausse' ? 0 : null)))

  const res = useMemo(() => projeter(p), [p])
  const deflate = (v: number, annees: number) => (aujourdhuiDollars ? v / Math.pow(1 + INFLATION, annees) : v)
  const finale = deflate(res.valeur, p.annees)
  const revenuMois = (finale * RETRAIT) / 12
  const pctInterets = res.valeur ? Math.round((res.interets / res.valeur) * 100) : 0
  const partPaie = paieMois > 0 && p.mensuel > 0 ? Math.round((p.mensuel / paieMois) * 100) : null
  const ageFin = p.age ? p.age + p.annees : null
  const max = Math.max(1, ...res.parAnnee.map(a => deflate(a.valeur, a.annee)))

  // Les trois rendements côte à côte
  const scenarios = useMemo(() => RENDEMENTS.map(r => ({ ...r, valeur: projeter({ ...p, taux: r.taux }).valeur })), [p])
  // Le coût d'attendre 5 ans avant de commencer
  const attente = useMemo(() => (p.annees > 5 ? res.valeur - projeter(p, p.annees - 5).valeur : 0), [p, res.valeur])
  // Objectif : en combien de temps, et combien par mois pour l'atteindre dans la durée choisie
  const objectif = useMemo(() => {
    if (!p.objectif) return null
    const long = projeter(p, 60).parAnnee
    const an = long.find(a => deflate(a.valeur, a.annee) >= p.objectif!)?.annee ?? null
    const cibleNominale = aujourdhuiDollars ? p.objectif * Math.pow(1 + INFLATION, p.annees) : p.objectif
    return { an, mensuel: mensuelPour(p, cibleNominale) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, aujourdhuiDollars])
  // Prochains paliers au-dessus de ce qu'on a déjà
  const jalons = useMemo(() => {
    const long = projeter(p, 60).parAnnee
    return [100_000, 250_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000, 25_000_000]
      .filter(c => c > p.initial).slice(0, 4)
      .map(c => ({ c, an: long.find(a => deflate(a.valeur, a.annee) >= c)?.annee ?? null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, aujourdhuiDollars])

  const enregistrer = () => demarrer(async () => {
    await enregistrerPlanInvestissement(p.initial, p.mensuel, p.annees, { taux: p.taux ?? 0.1, hausse: p.hausse ?? 0, age: p.age ?? null, objectif: p.objectif ?? null })
    setSauve(true); setTimeout(() => setSauve(false), 2500)
    router.refresh()
  })
  const a = survol !== null ? res.parAnnee[survol] : null

  return (
    <section id="investissement" className="scroll-mt-36 lg:scroll-mt-24 rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Fais travailler ton argent</h2>
          <p className="text-[13px] text-gray-500">Ce que tu mets de côté aujourd&apos;hui, ce que ça devient, et le revenu que ça peut te payer.</p>
        </div>
        {plan && !modifie && <span className="text-[12px] font-medium text-[#248a3d]">✓ C&apos;est ton plan enregistré</span>}
      </div>

      <div className="mt-7 grid grid-cols-1 gap-10 lg:grid-cols-[320px_1fr]">
        {/* ── Entrées ── */}
        <div className="space-y-7">
          <Groupe titre="Ce que tu mets">
            <Champ label="Montant de départ" valeur={p.initial} onChange={n => set({ initial: n })} unite="$" aide="Ce que tu as déjà de côté pour investir" />
            <Champ label="Chaque mois" valeur={p.mensuel} onChange={n => set({ mensuel: n })} unite="$ / mois" />
            {paieMois > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {[10, 20, 30].map(pc => (
                  <button key={pc} type="button" onClick={() => set({ mensuel: Math.round(paieMois * pc / 100) })}
                    className={cn('rounded-full px-3 py-1 text-[12px] font-medium ring-1 transition', partPaie === pc ? 'bg-violet-600 text-white ring-violet-600' : 'bg-gray-50 text-gray-700 ring-black/[0.06] hover:bg-gray-100')}>
                    {pc} % de ma paie
                  </button>
                ))}
              </div>
            )}
            {partPaie !== null && <p className="text-[12px] text-gray-500">C&apos;est environ <b className="font-semibold text-gray-900">{partPaie} %</b> de ta paie de ce mois-ci.</p>}
            <div>
              <div className="flex items-baseline justify-between"><span className="text-[12.5px] font-medium text-gray-700">J&apos;augmente mon montant chaque année de</span><span className="text-[15px] font-semibold tabular-nums text-gray-900">{Math.round((p.hausse ?? 0) * 100)} %</span></div>
              <input type="range" min={0} max={10} value={Math.round((p.hausse ?? 0) * 100)} onChange={e => set({ hausse: Number(e.target.value) / 100 })} className="mt-2 w-full accent-violet-600" />
              <p className="text-[11.5px] text-gray-400">Par exemple, quand ta paie augmente.</p>
            </div>
          </Groupe>

          <Groupe titre="Combien de temps">
            <div>
              <div className="flex items-baseline justify-between"><span className="text-[12.5px] font-medium text-gray-700">Je le laisse travailler pendant</span><span className="text-[15px] font-semibold tabular-nums text-gray-900">{p.annees} an{p.annees > 1 ? 's' : ''}</span></div>
              <input type="range" min={1} max={40} value={p.annees} onChange={e => set({ annees: Number(e.target.value) })} className="mt-2 w-full accent-violet-600" />
              <div className="flex justify-between text-[11px] text-gray-400"><span>1 an</span><span>40 ans</span></div>
            </div>
            <Champ label="Mon âge (facultatif)" valeur={p.age ?? 0} onChange={n => set({ age: n || null })} unite={ageFin ? `ans → ${ageFin} ans` : 'ans'} max={90} />
          </Groupe>

          <Groupe titre="Comment ça pousse">
            <div className="grid grid-cols-3 gap-1 rounded-[12px] bg-gray-100 p-1">
              {RENDEMENTS.map(r => (
                <button key={r.taux} onClick={() => set({ taux: r.taux })}
                  className={cn('rounded-[9px] px-2 py-2 text-center transition', (p.taux ?? 0.1) === r.taux ? 'bg-white shadow-sm' : 'hover:bg-white/60')}>
                  <span className="block text-[13px] font-semibold text-gray-900">{r.nom}</span>
                  <span className="block text-[11px] text-gray-500">{Math.round(r.taux * 100)} % / an</span>
                </button>
              ))}
            </div>
            <p className="text-[11.5px] text-gray-400">{RENDEMENTS.find(r => r.taux === (p.taux ?? 0.1))?.exemple}. Plus le rendement visé est haut, plus la valeur bouge d&apos;une année à l&apos;autre.</p>
          </Groupe>

          <Groupe titre="Mon objectif">
            <Champ label="Je veux atteindre (facultatif)" valeur={p.objectif ?? 0} onChange={n => set({ objectif: n || null })} unite="$" />
          </Groupe>

          {peutModifier && (
            <button onClick={enregistrer} disabled={enCours || !modifie}
              className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-50">
              <Check size={15} /> {enCours ? 'Enregistrement…' : sauve ? 'Enregistré' : 'Enregistrer mon plan'}
            </button>
          )}
        </div>

        {/* ── Résultat ── */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">
              {ageFin ? `À ${ageFin} ans (dans ${p.annees} an${p.annees > 1 ? 's' : ''}), tu auras` : `Dans ${p.annees} an${p.annees > 1 ? 's' : ''}, tu auras`}
            </p>
            <div className="flex rounded-full bg-gray-100 p-0.5 text-[12px] font-medium">
              <button onClick={() => setAujourdhuiDollars(false)} className={cn('rounded-full px-3 py-1', !aujourdhuiDollars ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500')}>Montant futur</button>
              <button onClick={() => setAujourdhuiDollars(true)} className={cn('rounded-full px-3 py-1', aujourdhuiDollars ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500')}>En dollars d&apos;aujourd&apos;hui</button>
            </div>
          </div>
          <p className="mt-1 text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-gray-900 sm:text-[54px]">{argent(finale)}</p>
          {aujourdhuiDollars && <p className="mt-1.5 text-[12px] text-gray-500">Ce que ce montant pourra acheter, avec une inflation de 2 % par année. Sans l&apos;inflation : {argent(res.valeur)}.</p>}

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-[14px] bg-gray-50 px-4 py-3"><p className="text-[12px] text-gray-500">Ce que tu auras mis</p><p className="text-[19px] font-semibold tabular-nums text-gray-900">{argent(res.investi)}</p></div>
            <div className="rounded-[14px] bg-[#34c759]/10 px-4 py-3"><p className="text-[12px] text-[#248a3d]">Gagné par ton argent</p><p className="text-[19px] font-semibold tabular-nums text-[#248a3d]">+{argent(res.interets)}</p><p className="text-[11px] text-[#248a3d]/80">{pctInterets} % du total</p></div>
            <div className="rounded-[14px] bg-violet-50 px-4 py-3"><p className="text-[12px] text-violet-700">Revenu possible chaque mois</p><p className="text-[19px] font-semibold tabular-nums text-violet-800">{argent(revenuMois)}</p><p className="text-[11px] text-violet-700/80">sans toucher au capital (règle du 4 %)</p></div>
          </div>

          {/* Graphique : un survol montre l'année */}
          {res.parAnnee.length > 0 && (
            <div className="mt-7">
              <div className="mb-2 h-5 text-[12.5px] text-gray-600 tabular-nums">
                {a ? <>Année {a.annee}{p.age ? ` (${p.age + a.annee} ans)` : ''} : <b className="font-semibold text-gray-900">{argent(deflate(a.valeur, a.annee))}</b> · mis {argent(deflate(a.investi, a.annee))} · gagné {argent(deflate(a.valeur - a.investi, a.annee))}</>
                  : <span className="text-gray-400">Passe sur une année pour voir le détail.</span>}
              </div>
              <div className="flex h-44 items-end gap-[3px]" onMouseLeave={() => setSurvol(null)}>
                {res.parAnnee.map((x, i) => {
                  const v = deflate(x.valeur, x.annee), inv = deflate(x.investi, x.annee)
                  return (
                    <div key={x.annee} onMouseEnter={() => setSurvol(i)} className={cn('flex h-full flex-1 flex-col justify-end', survol !== null && survol !== i && 'opacity-50')}>
                      <div className="w-full rounded-t-[3px] bg-[#34c759]" style={{ height: `${(Math.max(0, v - inv) / max) * 100}%` }} />
                      <div className={cn('w-full bg-violet-600', v - inv < 1 && 'rounded-t-[3px]')} style={{ height: `${(inv / max) * 100}%` }} />
                    </div>
                  )
                })}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-gray-400">
                <span>An 1</span>{res.parAnnee.length > 2 && <span>An {Math.ceil(res.parAnnee.length / 2)}</span>}<span>An {res.parAnnee.length}</span>
              </div>
              <div className="mt-2 flex items-center gap-4 text-[11.5px] text-gray-500">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-600" /> Ce que tu as mis</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#34c759]" /> Gagné par ton argent</span>
              </div>
            </div>
          )}

          {/* Repères */}
          <div className="mt-7 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-[16px] bg-gray-50 p-4">
              <p className="text-[13px] font-semibold text-gray-900">Selon le rendement</p>
              <div className="mt-2 space-y-1.5">
                {scenarios.map(s => (
                  <div key={s.taux} className={cn('flex justify-between text-[13px]', s.taux === (p.taux ?? 0.1) ? 'font-semibold text-gray-900' : 'text-gray-600')}>
                    <span>{s.nom} · {Math.round(s.taux * 100)} %</span><span className="tabular-nums">{argent(deflate(s.valeur, p.annees))}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-[16px] bg-gray-50 p-4">
              <p className="text-[13px] font-semibold text-gray-900">Les prochains paliers</p>
              <div className="mt-2 space-y-1.5">
                {jalons.map(j => (
                  <div key={j.c} className="flex justify-between text-[13px] text-gray-600">
                    <span>{court(j.c)}</span><span className="font-medium tabular-nums text-gray-900">{j.an ? `dans ${j.an} an${j.an > 1 ? 's' : ''}${p.age ? ` (${p.age + j.an} ans)` : ''}` : 'plus de 60 ans'}</span>
                  </div>
                ))}
              </div>
            </div>
            {objectif && p.objectif && (
              <div className="rounded-[16px] bg-violet-50 p-4 md:col-span-2">
                <p className="text-[13px] font-semibold text-violet-900">Ton objectif : {argent(p.objectif)}</p>
                <p className="mt-1 text-[13px] text-violet-900/80">
                  {objectif.an ? `Au rythme choisi, tu l'atteins dans ${objectif.an} an${objectif.an > 1 ? 's' : ''}${p.age ? `, à ${p.age + objectif.an} ans` : ''}.` : 'Au rythme choisi, tu ne l\'atteins pas en 60 ans.'}
                  {' '}Pour l&apos;atteindre en {p.annees} an{p.annees > 1 ? 's' : ''}, il faudrait mettre <b className="font-semibold">{argent(objectif.mensuel)} par mois</b>{(p.hausse ?? 0) > 0 ? ' au départ' : ''}.
                </p>
              </div>
            )}
            {attente > 0 && (
              <div className="rounded-[16px] bg-amber-50 p-4 md:col-span-2">
                <p className="text-[13px] font-semibold text-amber-900">Le coût d&apos;attendre</p>
                <p className="mt-1 text-[13px] text-amber-900/80">Si tu commences dans 5 ans au lieu d&apos;aujourd&apos;hui, tu auras <b className="font-semibold">{argent(deflate(attente, p.annees))} de moins</b> au bout de la même date.</p>
              </div>
            )}
          </div>
        </div>
      </div>
      {plan && aujourdhui && <SuiviReel plan={{ ...plan, taux: p.taux }} investissements={investissements} aujourdhui={aujourdhui} peutModifier={peutModifier} />}
      <p className="mt-6 text-[11.5px] text-gray-400">Projection à rendement fixe, composé chaque mois, avant impôts et frais. Les vrais rendements varient d&apos;une année à l&apos;autre, et les années négatives arrivent. Pense au CELI et au REER pour réduire l&apos;impôt. Ce n&apos;est pas un conseil financier.</p>
    </section>
  )
}


// ── Ce que j'ai réellement investi, comparé à mon plan ───────────────

function SuiviReel({ plan, investissements, aujourdhui, peutModifier }: {
  plan: PlanInvestissement; investissements: Investissement[]; aujourdhui: string; peutModifier: boolean
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [montant, setMontant] = useState(plan.mensuel || 0)
  const [date, setDate] = useState(aujourdhui)
  const [note, setNote] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)

  const debut = plan.debut ?? aujourdhui
  // Le montant de départ au début du plan, puis un versement chaque mois suivant
  const moisSuivants = Math.max(0, (Number(aujourdhui.slice(0, 4)) - Number(debut.slice(0, 4))) * 12 + Number(aujourdhui.slice(5, 7)) - Number(debut.slice(5, 7)))
  const moisEcoules = moisSuivants + 1
  const cible = plan.initial + plan.mensuel * moisSuivants
  const reel = investissements.reduce((t, x) => t + x.montant, 0)
  const ecart = reel - cible
  const ceMois = investissements.filter(x => x.date.slice(0, 7) === aujourdhui.slice(0, 7)).reduce((t, x) => t + x.montant, 0)
  const valeur = investissements.reduce((t, x) => {
    const jours = Math.max(0, (Date.parse(aujourdhui) - Date.parse(x.date)) / 86_400_000)
    return t + x.montant * Math.pow(1 + (plan.taux ?? 0.1), jours / 365)
  }, 0)
  const pct = cible ? Math.min(100, (reel / cible) * 100) : 0
  const dansAns = projeter({ ...plan, initial: valeur }).valeur

  const ajouter = () => demarrer(async () => {
    setErreur(null)
    try { await ajouterInvestissement(date, montant, note); setNote(''); router.refresh() }
    catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
  })
  const supprimer = (id: string) => demarrer(async () => { await supprimerInvestissement(id); router.refresh() })
  const nomMois = (d: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'))

  return (
    <div className="mt-8 border-t border-black/[0.06] pt-7">
      <h3 className="text-[17px] font-semibold tracking-tight text-gray-900">Ce que j&apos;ai vraiment investi</h3>
      <p className="text-[13px] text-gray-500">Depuis le début de ton plan ({nomMois(debut)}) · cible : {argent(plan.initial)} au départ + {argent(plan.mensuel)} par mois.</p>

      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-[14px] bg-gray-50 px-4 py-3"><p className="text-[12px] text-gray-500">Réellement investi</p><p className="text-[22px] font-semibold tabular-nums text-gray-900">{argent(reel)}</p><p className="text-[11.5px] text-gray-500">{argent(ceMois)} ce mois-ci</p></div>
        <div className="rounded-[14px] bg-gray-50 px-4 py-3"><p className="text-[12px] text-gray-500">Ma cible à ce jour</p><p className="text-[22px] font-semibold tabular-nums text-gray-900">{argent(cible)}</p><p className="text-[11.5px] text-gray-500">{moisEcoules} mois de plan</p></div>
        <div className={cn('rounded-[14px] px-4 py-3', ecart >= 0 ? 'bg-[#34c759]/10' : 'bg-[#ff9500]/10')}><p className="text-[12px] text-gray-500">{ecart >= 0 ? 'En avance' : 'En retard'}</p><p className={cn('text-[22px] font-semibold tabular-nums', ecart >= 0 ? 'text-[#248a3d]' : 'text-[#b25000]')}>{argent(Math.abs(ecart))}</p><p className="text-[11.5px] text-gray-500">{ecart >= 0 ? 'sur ton plan 🎉' : 'pour rattraper ton plan'}</p></div>
        <div className="rounded-[14px] bg-violet-50 px-4 py-3"><p className="text-[12px] text-gray-500">Vaut aujourd&apos;hui ({Math.round((plan.taux ?? 0.1) * 100)} %)</p><p className="text-[22px] font-semibold tabular-nums text-gray-900">{argent(valeur)}</p><p className="text-[11.5px] text-gray-500">{argent(dansAns)} dans {plan.annees} ans si tu continues</p></div>
      </div>
      <div className="mt-4 h-2.5 w-full rounded-full bg-black/[0.06]"><div className={cn('h-2.5 rounded-full transition-[width] duration-700', ecart >= 0 ? 'bg-[#34c759]' : 'bg-violet-600')} style={{ width: `${pct}%` }} /></div>
      <p className="mt-1.5 text-[12px] text-gray-500 tabular-nums">{Math.round(cible ? (reel / cible) * 100 : 0)} % de ta cible à ce jour</p>

      {peutModifier && (
        <div className="mt-5 flex flex-wrap items-end gap-2">
          <label className="block"><span className="text-[12px] text-gray-500">J&apos;ai investi</span>
            <div className="mt-1 flex items-center rounded-[12px] bg-gray-50 ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-violet-500">
              <input type="number" min={0} inputMode="decimal" value={montant || ''} placeholder="0" onChange={e => setMontant(Number(e.target.value) || 0)} className="w-32 bg-transparent px-3 py-2 text-[15px] font-semibold tabular-nums outline-none" /><span className="pr-3 text-[13px] text-gray-400">$</span>
            </div>
          </label>
          <label className="block"><span className="text-[12px] text-gray-500">Le</span>
            <input type="date" value={date} max={aujourdhui} onChange={e => setDate(e.target.value)} className="mt-1 block rounded-[12px] bg-gray-50 px-3 py-2 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
          </label>
          <label className="block flex-1 min-w-[160px]"><span className="text-[12px] text-gray-500">Note (optionnel)</span>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="CELI, FNB, REER…" className="mt-1 block w-full rounded-[12px] bg-gray-50 px-3 py-2 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
          </label>
          <button onClick={ajouter} disabled={enCours || !(montant > 0)} className="inline-flex items-center gap-1.5 rounded-full bg-gray-900 px-4 py-2 text-[14px] font-medium text-white hover:bg-gray-800 disabled:opacity-40"><Plus size={15} /> Ajouter</button>
          {erreur && <p className="w-full text-[13px] text-red-600">{erreur}</p>}
        </div>
      )}

      {investissements.length > 0 && (
        <ul className="mt-4 divide-y divide-black/[0.05] rounded-[12px] bg-gray-50 px-4">
          {investissements.slice(0, 12).map(x => (
            <li key={x.id} className="flex items-center gap-3 py-2 text-[13px]">
              <span className="w-28 shrink-0 text-gray-500">{nomMois(x.date)}</span>
              <span className="min-w-0 flex-1 truncate text-gray-600">{x.note ?? ''}</span>
              <span className="shrink-0 font-semibold tabular-nums text-gray-900">{argent(x.montant)}</span>
              {peutModifier && <button onClick={() => supprimer(x.id)} aria-label="Supprimer" className="shrink-0 rounded-full p-1 text-gray-300 hover:bg-black/[0.05] hover:text-red-600"><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
      {!investissements.length && <p className="mt-4 text-[13px] text-gray-400">Rien d&apos;entré pour l&apos;instant. Chaque fois que tu investis, ajoute le montant ici pour suivre ton vrai progrès.</p>}
    </div>
  )
}

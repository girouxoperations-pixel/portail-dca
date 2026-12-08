import { redirect }       from 'next/navigation'
import { createClient }   from '@/lib/supabase/server'
import { getChassData, getCashJoueuses, getCSMCompetition } from './actions'
import ChassView          from '@/components/chasse/ChassView'

export const dynamic = 'force-dynamic'

export default async function ChassePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  try {
    const [data, csmCompetition] = await Promise.all([
      getChassData(),
      getCSMCompetition().catch(() => []),
    ])
    // Date du jour à Montréal (pas en UTC : le soir, l'UTC est déjà le lendemain)
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
    // Même choix de semaine que l'écran (ChassView) : semaine active, sinon celle qui contient aujourd'hui,
    // sinon la première semaine pas encore confirmée. Sans ce dernier cas, la fin de semaine (samedi-dimanche,
    // entre deux semaines) n'avait aucune semaine et le cash s'affichait à 0 $.
    const semaines = [...(data.weeks ?? [])].sort((a, b) => a.week_number - b.week_number)
    const currentWeek =
      [...semaines].reverse().find(w => w.status === 'active') ??
      // Une semaine terminée mais pas encore confirmée reste affichée jusqu'à sa confirmation
      semaines.find(w => w.status === 'pending' && w.week_start <= todayStr) ??
      semaines.find(w => w.week_start <= todayStr && w.week_end >= todayStr) ??
      semaines.find(w => w.status === 'pending')
    const cashSemaine = currentWeek
      ? await getCashJoueuses(currentWeek.week_start, currentWeek.week_end)
      : { closerCash: {} as Record<string, number>, setterCash: {} as Record<string, number> }

    // Grande Finale (semaines 10-11) : cash cumulé depuis le début de la finale
    const debutFinale = semaines.find(w => w.week_number === 10)
    const cashFinale = currentWeek && debutFinale && currentWeek.week_number >= 10
      ? await getCashJoueuses(debutFinale.week_start, currentWeek.week_end)
      : null

    const allWeeks = data.weeks ?? []
    const confirmedAndActiveIds = new Set(
      allWeeks.filter(w => w.status === 'confirmed' || w.status === 'active').map(w => w.id)
    )

    // Pour les non-admins : ne transmettre que les duels des semaines actives/confirmées
    const filteredDuels = data.isAdmin
      ? (data.duels ?? [])
      : (data.duels ?? []).filter(d => confirmedAndActiveIds.has(d.week_id))

    return (
      <ChassView
        config={data.config}
        players={data.players ?? []}
        weeks={allWeeks}
        duels={filteredDuels}
        monthlyResults={data.monthlyResults ?? []}
        setterResults={data.setterResults ?? []}
        csmCompetition={csmCompetition}
        isAdmin={data.isAdmin}
        userId={data.userId}
        semaineCouranteId={currentWeek?.id ?? null}
        closerCashMap={cashSemaine.closerCash}
        setterCashMap={cashSemaine.setterCash}
        cashFinale={cashFinale}
      />
    )
  } catch {
    // Tables pas encore créées → afficher message de setup
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center">
          <p className="text-2xl mb-2">🏹</p>
          <h2 className="text-base font-semibold text-amber-900 mb-2">Setup requis</h2>
          <p className="text-sm text-amber-700 mb-4">
            Les tables de la Saison de la Chasse doivent être créées dans Supabase.
          </p>
          <p className="text-xs text-amber-600">
            Exécute le fichier <code className="font-mono bg-amber-100 px-1 rounded">supabase/migrations/20261001_chasse_saison.sql</code> dans le Dashboard Supabase → SQL Editor.
          </p>
        </div>
      </div>
    )
  }
}

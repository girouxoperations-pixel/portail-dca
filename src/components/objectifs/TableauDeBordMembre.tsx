// Tableau de bord d'une closer ou d'une setter, affiché dans « Mon suivi » :
// ses objectifs, son réel, la saisie de sa journée, le plan de sa semaine, le calculateur et son investissement.
import { createAdminClient } from '@/lib/supabase/admin'
import { chargerVueObjectifs } from '@/lib/vueObjectifs'
import ObjectifsView from '@/components/objectifs/ObjectifsView'
import SaisieJour from '@/components/objectifs/SaisieJour'
import MonPlanView from '@/components/objectifs/MonPlanView'
import { chargerMonPlan } from '@/lib/monPlan'
import { chargerPaliers } from '@/lib/paliers'
import CarteCarriere from '@/components/paliers/CarteCarriere'

export default async function TableauDeBordMembre({ userId, role, d }: { userId: string; role: 'closer' | 'setter'; d?: string }) {
  const vue = await chargerVueObjectifs({ userId, isAdmin: false, d })
  if (!vue || !vue.choisie) return <p className="py-16 text-center text-[14px] text-gray-500">Le tableau de bord est réservé aux closers et aux setters actives.</p>

  // Ligne du jour affiché (remplie automatiquement, ou entrée à la main)
  const db = createAdminClient()
  const date = vue.reference
  const table = role === 'setter' ? 'setter_entries' : 'closer_entries'
  const { data: lignes } = await db.from(table).select('*').eq('user_id', userId).eq('entry_date', date).order('created_at', { ascending: true })
  const champs = role === 'setter' ? ['attempts', 'contacts', 'rdv_booked', 'confirmations', 'showed', 'rebook'] : ['scheduled_calls', 'show_calls', 'pitch_calls']
  const valeurs: Record<string, number> = {}
  for (const c of champs) valeurs[c] = (lignes ?? []).reduce((t, l: any) => t + Number(l[c] ?? 0), 0)
  const closes = vue.blocs.find(b => b.fenetre.periode === 'jour')?.reel.ventes ?? 0

  // Mon plan (pour aujourd'hui seulement)
  const blocJour = vue.blocs.find(b => b.fenetre.periode === 'jour')!
  const blocSemaine = vue.blocs.find(b => b.fenetre.periode === 'semaine')!
  const [monPlan, paliers] = await Promise.all([
    date === vue.aujourdhui
      ? chargerMonPlan(db, { membre: vue.choisie, aujourdhui: vue.aujourdhui, blocJour, blocSemaine, plan: vue.plan, valeursJour: valeurs })
      : Promise.resolve(null),
    chargerPaliers(db, [vue.choisie], vue.aujourdhui),
  ])
  const carriere = paliers.progres[0]

  return (
    <ObjectifsView
      {...vue}
      base={role === 'setter' ? '/setter' : '/closer'}
      integre
      planJour={monPlan ? <MonPlanView plan={monPlan} /> : null}
      carriere={carriere ? <CarteCarriere p={carriere} /> : null}
      saisie={date <= vue.aujourdhui ? <SaisieJour key={date} role={role} date={date} valeurs={valeurs} closes={closes} /> : null}
    />
  )
}

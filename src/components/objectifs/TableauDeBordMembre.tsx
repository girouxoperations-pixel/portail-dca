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
import MesChiffresView from '@/components/objectifs/MesChiffresView'
import { chargerMesChiffres } from '@/lib/mesChiffres'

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
  const confirme = (lignes ?? []).some((l: any) => l.confirme_le || l.created_by)
  const base = role === 'setter' ? '/setter' : '/closer'

  // Rappel : le dernier jour travaillé avant celui-ci (14 derniers jours) qui n'a pas été confirmé
  const ilYa = new Date(date + 'T00:00:00Z'); ilYa.setUTCDate(ilYa.getUTCDate() - 14)
  const { data: recents } = await db.from(table).select('entry_date, confirme_le, created_by, ' + champs.join(', '))
    .eq('user_id', userId).lt('entry_date', date).gte('entry_date', ilYa.toISOString().slice(0, 10)).order('entry_date', { ascending: false })
  let rappel: { date: string; libelle: string } | null = null
  const jourTravaille = ((recents ?? []) as any[]).find(l => champs.some(c => Number(l[c] ?? 0) > 0))
  if (jourTravaille) {
    const memeJour = ((recents ?? []) as any[]).filter(l => l.entry_date === jourTravaille.entry_date)
    if (!memeJour.some(l => l.confirme_le || l.created_by)) {
      const hier = new Date(date + 'T00:00:00Z'); hier.setUTCDate(hier.getUTCDate() - 1)
      const libelle = jourTravaille.entry_date === hier.toISOString().slice(0, 10) ? 'Ta journée d’hier'
        : 'Ta journée du ' + new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(jourTravaille.entry_date + 'T00:00:00Z'))
      rappel = { date: jourTravaille.entry_date, libelle }
    }
  }

  const [monPlan, paliers, chiffres] = await Promise.all([
    date === vue.aujourdhui
      ? chargerMonPlan(db, { membre: vue.choisie, aujourdhui: vue.aujourdhui, blocJour, blocSemaine, plan: vue.plan, valeursJour: valeurs })
      : Promise.resolve(null),
    chargerPaliers(db, [vue.choisie], vue.aujourdhui),
    chargerMesChiffres(db, { id: userId, role }, date, vue.aujourdhui),
  ])
  const carriere = paliers.progres[0]

  return (
    <ObjectifsView
      {...vue}
      base={base}
      integre
      planJour={monPlan ? <MonPlanView plan={monPlan} /> : null}
      carriere={carriere ? <CarteCarriere p={carriere} /> : null}
      saisie={date <= vue.aujourdhui ? <SaisieJour key={date} role={role} date={date} valeurs={valeurs} closes={closes} confirme={confirme} rappel={rappel} base={base} /> : null}
      chiffres={<MesChiffresView c={chiffres} base={base} />}
    />
  )
}

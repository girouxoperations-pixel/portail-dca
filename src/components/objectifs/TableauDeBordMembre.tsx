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
import VentesDuJour, { type VenteJour } from '@/components/objectifs/VentesDuJour'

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

  // Mes ventes du jour : les ventes (GHL) et les récurrents (Make) de cette journée, à vérifier
  const col = role === 'setter' ? 'set_by' : 'closed_by'
  const autre = role === 'setter' ? 'closed_by' : 'set_by'
  const [{ data: ventesBrutes }, { data: noms }] = await Promise.all([
    db.from('cash_entries').select('id, client_name, montant_courant, collected, close_type, notes, closed_by, set_by, is_refunded').eq(col, userId).eq('entry_date', date).order('created_at'),
    db.from('profiles').select('id, full_name'),
  ])
  const nomDe = new Map((noms ?? []).map(p => [p.id as string, ((p.full_name ?? '') as string).split(' ')[0]]))
  const idsVentes = (ventesBrutes ?? []).map(v => v.id as string)
  const { data: signales } = idsVentes.length
    ? await db.from('signalements_ventes').select('cash_entry_id').in('cash_entry_id', idsVentes).is('regle_le', null)
    : { data: [] as { cash_entry_id: string }[] }
  const dejaSignalees = new Set((signales ?? []).map(s => s.cash_entry_id as string))
  const ventesJour: VenteJour[] = ((ventesBrutes ?? []) as any[])
    .filter(v => v.close_type !== 'refund' && !(v.client_name ?? '').toLowerCase().startsWith('alveo'))
    .map(v => {
      const rec = v.close_type === 'recurring' || !!v.notes?.startsWith('Récurrent') || !!v.notes?.startsWith('Versement')
      const valeur = Number(v.montant_courant ?? 0), cash = Number(v.collected ?? 0)
      const type: VenteJour['type'] = rec ? 'recurrent' : v.close_type === 'financement' ? 'alveo' : valeur - cash > 1 ? 'versements' : 'pif'
      return { id: v.id, client: v.client_name ?? 'Cliente', valeur: rec ? 0 : valeur, cash, type, partenaire: v[autre] ? nomDe.get(v[autre]) ?? null : null, signalee: dejaSignalees.has(v.id) }
    })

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
      saisie={date <= vue.aujourdhui ? <SaisieJour key={date} role={role} date={date} valeurs={valeurs} closes={closes} confirme={confirme} rappel={rappel} base={base}
        ventesDuJour={<VentesDuJour date={date} ventes={ventesJour} role={role} />} /> : null}
      chiffres={<MesChiffresView c={chiffres} base={base} />}
    />
  )
}

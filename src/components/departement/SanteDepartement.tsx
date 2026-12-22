// Vue d'ensemble d'un département (admins et responsables) : chargée côté serveur.
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerSanteDepartement } from '@/lib/santeDepartement'
import SanteDepartementView from './SanteDepartementView'

export default async function SanteDepartement({ role, periode }: { role: 'closer' | 'setter'; periode?: string }) {
  const aujourdhui = todayQC()
  const s = await chargerSanteDepartement(createAdminClient(), role, periode === 'semaine' ? 'semaine' : 'mois', aujourdhui)
  return <SanteDepartementView s={s} aujourdhui={aujourdhui} />
}

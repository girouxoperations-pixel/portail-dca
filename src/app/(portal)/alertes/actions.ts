'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { chargerAlertes, type Alerte } from '@/lib/alertes'
import { todayQC } from '@/lib/dates'

export async function mesAlertes(): Promise<Alerte[]> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  return chargerAlertes(createAdminClient(), user.id, p?.role ?? '', todayQC())
}

export async function masquerAlerte(cle: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  await createAdminClient().from('alertes_masquees').upsert({ user_id: user.id, cle: cle.slice(0, 200) }, { onConflict: 'user_id,cle' })
}

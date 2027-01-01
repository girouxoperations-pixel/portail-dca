'use server'

import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath }    from 'next/cache'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!p || p.role !== 'admin') throw new Error('Non autorisé')
}

// segment 'front' -> table pl_months (front end), 'backend' -> table pl_months_backend
export async function savePLMonth(year: number, month: number, data: object, segment: 'front' | 'backend' = 'front') {
  await requireAdmin()
  const id = `${year}-${String(month).padStart(2, '0')}`
  const db = createAdminClient()
  const { error } = await db.from(segment === 'backend' ? 'pl_months_backend' : 'pl_months')
    .upsert({ id, year, month, data, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
  revalidatePath('/admin')
}

import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import AlveoView from '@/components/alveo/AlveoView'
import { allRows } from '@/lib/supabase/fetchAll'

export default async function AlveoPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles').select('role, roles').eq('id', user.id).single()

  const userRoles = (profil?.roles ?? []) as string[]
  const hasAccess = profil && (
    ['admin', 'csm', 'head_csm'].includes(profil.role as string) ||
    userRoles.some(r => ['admin', 'csm', 'head_csm'].includes(r))
  )
  if (!hasAccess) redirect('/dashboard')

  const db = createAdminClient()

  const [{ data: deals }, { data: payments }, { data: profiles }, { data: creances }, { data: csmMembers }, { data: dossiers }, { data: evenements }, { data: membres }] = await Promise.all([
    allRows(db.from('alveo_deals')
      .select('*, cash_entries(id, montant_courant, collected, entry_date)')
      .order('deal_date', { ascending: false })),
    allRows(db.from('alveo_payments')
      .select('*')
      .order('mois', { ascending: true })),
    db.from('profiles')
      .select('id, full_name, role')
      .in('role', ['closer', 'setter'])
      .eq('active', true)
      .order('full_name'),
    db.from('alveo_creances')
      .select('*')
      .order('created_at', { ascending: false }),
    db.from('profiles')
      .select('id, full_name, role')
      .or('roles.cs.{csm},roles.cs.{head_csm}')
      .order('full_name'),
    allRows(db.from('alveo_dossiers').select('*').order('ouvert_le', { ascending: false })),
    allRows(db.from('alveo_dossier_evenements').select('*').order('cree_le', { ascending: true })),
    db.from('profiles').select('id, full_name').or('role.in.(admin,csm,head_csm),roles.ov.{admin,csm,head_csm}'),
  ])

  const dealsWithPayments = (deals ?? []).map(d => {
    const ce = Array.isArray(d.cash_entries) ? (d.cash_entries[0] ?? null) : (d.cash_entries ?? null)
    return {
      ...d,
      cash_entries: undefined,
      payments: (payments ?? []).filter(p => p.deal_id === d.id),
      cash_entry_date:    ce?.entry_date    ?? null,
      cash_montant:       ce?.montant_courant ?? null,
      cash_collected:     ce?.collected       ?? null,
    }
  })

  return (
    <AlveoView
      deals={dealsWithPayments}
      profiles={profiles ?? []}
      creances={creances ?? []}
      csmMembers={csmMembers ?? []}
      dossiers={(dossiers ?? []).map(d => ({ ...d, evenements: (evenements ?? []).filter(e => e.dossier_id === d.id) }))}
      membres={membres ?? []}
      isAdmin={
        ['admin', 'csm', 'head_csm'].includes(profil.role as string) ||
        userRoles.some(r => ['admin', 'csm', 'head_csm'].includes(r))
      }
    />
  )
}

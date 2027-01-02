// Paiements Alveo sautés : un dossier par élève, ouvert automatiquement quand Alveo refuse un prélèvement.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'
import DefautsSection, { type Dossier } from '@/components/alveo/DefautsSection'

export const dynamic = 'force-dynamic'

export default async function PaiementsSautesPage({ searchParams }: { searchParams: Promise<{ d?: string; action?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')

  const db = createAdminClient()
  const [{ data: dossiers }, { data: evenements }, { data: membres }] = await Promise.all([
    allRows(db.from('alveo_dossiers').select('*').order('ouvert_le', { ascending: false })),
    allRows(db.from('alveo_dossier_evenements').select('*').order('cree_le', { ascending: true })),
    db.from('profiles').select('id, full_name').or('role.in.(admin,csm,head_csm),roles.ov.{admin,csm,head_csm}'),
  ])
  const liste = await Promise.all(((dossiers ?? []) as Dossier[]).map(async d => ({
    ...d,
    calcul: ['regle', 'ferme'].includes(d.etape) ? d.calcul : ((await db.rpc('calcul_alveo', { p_id: d.id })).data ?? d.calcul),
    evenements: ((evenements ?? []) as Dossier['evenements']).filter(e => e.dossier_id === d.id),
  })))
  const { d, action } = await searchParams

  return (
    <div className="max-w-[1400px] mx-auto px-4 py-8">
      <div className="mb-5">
        <h1 className="text-[21px] font-semibold text-gray-900 tracking-tight">Paiements sautés</h1>
        <p className="text-sm text-gray-500 mt-0.5">Prélèvements Alveo refusés : un dossier par élève, jusqu&apos;au règlement.</p>
      </div>
      <DefautsSection dossiers={liste} membres={membres ?? []} initial={d ?? null} initialAction={action ?? null} />
    </div>
  )
}

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { chargerVueObjectifs } from '@/lib/vueObjectifs'
import ObjectifsView from '@/components/objectifs/ObjectifsView'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { listeCsm, chargerObjectifsCsm } from '@/lib/objectifsCsm'
import { ObjectifsCsmAdmin } from '@/components/csm/ObjectifsCsm'

export const dynamic = 'force-dynamic'

export default async function ObjectifsPage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; d?: string; cm?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const mesRoles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  const isAdmin = mesRoles.includes('admin')
  // L'équipe de vente retrouve ses objectifs dans Mon suivi
  if (!isAdmin) redirect(mesRoles.includes('setter') ? '/setter' : '/closer')

  const params = await searchParams
  const vue = await chargerVueObjectifs({ userId: user.id, isAdmin, u: params.u, d: params.d })
  if (!vue) redirect('/dashboard')

  // Section CSM : objectifs de la semaine, du mois choisi et rencontres de chaque jour
  const db = createAdminClient()
  const aujourdhui = todayQC()
  const courant = aujourdhui.slice(0, 7)
  const suivant = new Date(Date.UTC(Number(courant.slice(0, 4)), Number(courant.slice(5, 7)), 1)).toISOString().slice(0, 7)
  const choisi = params.cm === suivant ? suivant : courant
  const csms = await Promise.all((await listeCsm(db)).map(c =>
    chargerObjectifsCsm(db, c.id, c.nom, aujourdhui, { annee: Number(choisi.slice(0, 4)), mois: Number(choisi.slice(5, 7)) })))

  return (
    <>
      <ObjectifsView {...vue} />
      <div className="mx-auto max-w-6xl px-5 pb-12 sm:px-8">
        <ObjectifsCsmAdmin csms={csms} moisLien={{ courant, suivant, choisi }} />
      </div>
    </>
  )
}

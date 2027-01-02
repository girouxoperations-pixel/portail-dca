import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PortalHeader from '@/components/portal/PortalHeader'
import SousOnglets from '@/components/portal/SousOnglets'
import Recherche from '@/components/portal/Recherche'
import BarreObjectifs from '@/components/portal/BarreObjectifs'
import { estGestion } from '@/lib/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { aTraiter, type Dossier } from '@/lib/alveoDefauts'

/**
 * Layout principal du portail (zone authentifiée).
 * Server Component : récupère le profil avant de rendre la page.
 *
 * Double filet de sécurité : même si le proxy.ts a déjà redirigé
 * les non-connectés, ce layout vérifie à nouveau côté serveur.
 */
export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()

  // Vérifie l'utilisateur côté serveur Supabase Auth (source fiable)
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Récupère le profil complet pour le header et la navigation
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, email, role, roles, avatar_url')
    .eq('id', user.id)
    .single()

  if (!profile) {
    redirect('/login')
  }

  const roles = (profile.roles?.length ? profile.roles : [profile.role]) as string[]
  // Pastilles du menu : ce qui demande une action maintenant
  const badges: Record<string, number> = {}
  if (estGestion([profile.role, ...roles])) {
    const { data: dossiers } = await createAdminClient().from('alveo_dossiers')
      .select('etape, ouvert_le, derniere_action, entente_le').not('etape', 'in', '(regle,ferme)')
    const n = aTraiter((dossiers ?? []) as Pick<Dossier, 'etape' | 'ouvert_le' | 'derniere_action' | 'entente_le'>[]).length
    if (n) badges['/paiements-sautes'] = n
  }

  const vendeuse = !estGestion([profile.role, ...roles]) && [profile.role, ...roles].some(r => r === 'closer' || r === 'setter')

  return (
    <div className="min-h-screen bg-[#f5f5f7]">
      {/* Barre latérale (bureau) ou barre du haut (mobile) */}
      <PortalHeader profile={profile} badges={badges} />
      {estGestion((profile.roles?.length ? profile.roles : [profile.role]) as string[]) && <Recherche roles={(profile.roles?.length ? profile.roles : [profile.role]) as string[]} />}

      {/* Contenu principal — décalé de la barre latérale (bureau) ou de la barre du haut (mobile) */}
      <main className="pt-14 lg:pt-0 lg:pl-60 min-h-screen">
        <SousOnglets roles={(profile.roles?.length ? profile.roles : [profile.role]) as string[]} badges={badges} />
        {vendeuse && <BarreObjectifs />}
        {children}
      </main>
    </div>
  )
}

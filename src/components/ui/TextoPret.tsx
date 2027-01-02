'use client'
// « Texto prêt » : message écrit d'avance selon la raison, que la CSM relit, copie et envoie dans GHL.
import { useState } from 'react'
import { MessageSquareText, Copy, ExternalLink, Phone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { textoPret, lienConversationGhl } from '@/lib/textosRisque'

export default function TextoPret({ raison, nomCliente, nomCsm, contactId, telephone, compact = false }: {
  raison?: string; nomCliente: string; nomCsm: string | null; contactId: string | null; telephone: string | null; compact?: boolean
}) {
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState(() => textoPret(raison, nomCliente.split(' ')[0], (nomCsm ?? 'ton équipe').split(' ')[0]))
  const [copie, setCopie] = useState(false)
  const ghl = lienConversationGhl(contactId)
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); setCopie(true); setTimeout(() => setCopie(false), 2000) } catch { /* presse-papiers refusé */ }
  }
  if (!ouvert) return (
    <button onClick={() => setOuvert(true)} className={cn('inline-flex h-8 items-center gap-1.5 rounded-full bg-violet-600 px-3 text-[12.5px] font-medium text-white hover:bg-violet-700', compact && 'h-7')}>
      <MessageSquareText size={13} /> Texto prêt
    </button>
  )
  return (
    <div className="mt-2 w-full rounded-[14px] bg-white p-3 ring-1 ring-black/10">
      <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={4}
        className="w-full resize-y rounded-[10px] bg-black/[0.03] p-2.5 text-[13px] leading-relaxed text-gray-800 outline-none focus:ring-2 focus:ring-violet-500/40" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button onClick={copier} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-gray-900 px-3 text-[12.5px] font-medium text-white">
          <Copy size={13} /> {copie ? 'Copié !' : 'Copier'}
        </button>
        {ghl && (
          <a href={ghl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/[0.05] px-3 text-[12.5px] font-medium text-gray-800 hover:bg-black/[0.08]">
            <ExternalLink size={13} /> Ouvrir sa fiche GHL
          </a>
        )}
        {telephone && (
          <a href={`tel:${telephone}`} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/[0.05] px-3 text-[12.5px] font-medium text-gray-800 hover:bg-black/[0.08]">
            <Phone size={13} /> {telephone}
          </a>
        )}
        <button onClick={() => setOuvert(false)} className="ml-auto h-8 rounded-full px-3 text-[12.5px] text-gray-500 hover:bg-gray-100">Fermer</button>
      </div>
      <p className="mt-1.5 text-[11.5px] text-gray-400">Relis et ajuste avant d&apos;envoyer. Ensuite, note-la « Relancée » dans la liste À risque.</p>
    </div>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Handle,
  Panel,
  Position,
  useReactFlow,
  type Node,
  type Edge,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, Expand, Maximize2, Minimize2,
  Minus, Plus, Search, Trash2, UserPlus, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { saveOrgChart } from './actions'
import {
  CARD_H, CARD_W, COLORS, DEPT_H, STACK_H, URGENCY,
  ancestors, blankItem, childrenOf, colorOf, descendants, layout, parseOrgData,
  type OrgItem, type Urgency,
} from './orgModel'

const SF = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", Inter, system-ui, sans-serif'

const dollar = (n: number) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)

const URGENCY_TONE: Record<Urgency, { dot: string; text: string; ring: string }> = {
  urgent:    { dot: '#ff3b30', text: 'text-[#d70015]', ring: 'rgba(255,59,48,0.45)' },
  bientot:   { dot: '#ff9500', text: 'text-[#c93400]', ring: 'rgba(255,149,0,0.45)' },
  plus_tard: { dot: '#8e8e93', text: 'text-[#636366]', ring: 'rgba(142,142,147,0.45)' },
}

function initials(s: string) {
  return s.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?'
}

function fmtDate(d: string) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long' })
}

const SHADOW      = '0 0 0 0.5px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04), 0 6px 20px rgba(0,0,0,0.06)'
const SHADOW_LIFT = '0 0 0 0.5px rgba(0,0,0,0.06), 0 4px 10px rgba(0,0,0,0.06), 0 18px 40px rgba(0,0,0,0.12)'

function Avatar({ name, color, size = 48 }: { name: string; color: string; size?: number }) {
  return (
    <div
      className="rounded-full flex items-center justify-center text-white font-semibold shrink-0"
      style={{
        width: size, height: size, fontSize: size * 0.36, letterSpacing: '0.02em',
        background: `linear-gradient(145deg, ${color}bb 0%, ${color} 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.35), 0 2px 6px ${color}40`,
      }}
    >
      {initials(name)}
    </div>
  )
}

// ── Cartes ─────────────────────────────────────────────────────────────

type CardData = {
  item:        OrgItem
  color:       string
  childCount:  number
  teamCount:   number
  vacantCount: number
  dimmed:      boolean
  stacked:     boolean
  dropTarget:  boolean
  onAdd:       (parentId: string, vacant: boolean) => void
  onToggle:    (id: string) => void
}
type CardNode = Node<CardData, 'card'>

const hiddenHandle: React.CSSProperties = { opacity: 0, width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0 }

function OrgCard({ data, selected, dragging }: NodeProps<CardNode>) {
  const { item, color, childCount, teamCount, vacantCount, dimmed, stacked, dropTarget, onAdd, onToggle } = data
  const isGroup = item.kind !== 'poste'
  const compact = stacked && !isGroup
  const tone = URGENCY_TONE[item.urgency]

  return (
    <div
      className={cn(
        'group relative rounded-[22px] select-none cursor-pointer',
        'transition-[opacity,transform,box-shadow,filter] duration-300 ease-out',
        dimmed && 'opacity-25 saturate-50',
        (selected || dragging) && 'scale-[1.04]',
        dropTarget && 'scale-[1.06]',
      )}
      style={{
        width: CARD_W,
        height: isGroup ? DEPT_H : compact ? STACK_H : CARD_H,
        fontFamily: SF,
        background: item.vacant ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.97)',
        boxShadow: dropTarget
          ? `0 0 0 3px #34c759, ${SHADOW_LIFT}`
          : selected
            ? `0 0 0 3px ${item.vacant ? tone.ring : color + '66'}, ${SHADOW_LIFT}`
            : item.vacant ? 'none' : SHADOW,
        outline: item.vacant ? `1.5px dashed ${tone.ring}` : undefined,
        outlineOffset: -1.5,
      }}
    >
      <Handle type="target" position={Position.Top}    id="top"    style={hiddenHandle} />
      <Handle type="target" position={Position.Left}   id="left"   style={hiddenHandle} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hiddenHandle} />
      <Handle type="source" position={Position.Bottom} id="stack"  style={{ ...hiddenHandle, left: 14 }} />

      {isGroup ? (
        <div className="h-full flex items-center gap-3.5 px-5">
          <div className="w-1.5 self-stretch my-5 rounded-full" style={{ backgroundColor: color }} />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold text-[#1d1d1f] tracking-[-0.01em] truncate">{item.name || 'Sans nom'}</p>
            <p className="text-[13px] text-[#86868b] truncate">
              {item.title ? `${item.title} · ` : ''}{teamCount} {teamCount > 1 ? 'personnes' : 'personne'}
              {vacantCount > 0 && <span className="text-[#d70015]"> · {vacantCount} ouvert{vacantCount > 1 ? 's' : ''}</span>}
            </p>
          </div>
        </div>
      ) : item.vacant && compact ? (
        <div className="h-full flex items-center gap-3 px-4">
          <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'rgba(120,120,128,0.10)' }}>
            <UserPlus size={16} className="text-[#86868b]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-[#1d1d1f] tracking-[-0.01em] truncate">{item.title || 'Nouveau poste'}</p>
            <p className={cn('text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap', tone.text)}>
              <span className={cn('w-1.5 h-1.5 rounded-full', item.urgency === 'urgent' && 'animate-pulse')} style={{ backgroundColor: tone.dot }} />
              Ouvert · {URGENCY[item.urgency].label}
            </p>
          </div>
        </div>
      ) : compact ? (
        <div className="h-full flex items-center gap-3 px-4">
          <Avatar name={item.name} color={color} size={36} />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-[#1d1d1f] tracking-[-0.01em] truncate">{item.name || 'Sans nom'}</p>
            <p className="text-[12px] text-[#86868b] truncate">{item.title || '—'}</p>
          </div>
        </div>
      ) : item.vacant ? (
        <div className="h-full flex items-center gap-3.5 px-5">
          <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0" style={{ background: 'rgba(120,120,128,0.10)' }}>
            <UserPlus size={20} className="text-[#86868b]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-semibold text-[#1d1d1f] tracking-[-0.01em] truncate">{item.title || 'Nouveau poste'}</p>
            <p className={cn('text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap', tone.text)}>
              <span className={cn('w-2 h-2 rounded-full', item.urgency === 'urgent' && 'animate-pulse')} style={{ backgroundColor: tone.dot }} />
              Ouvert · {URGENCY[item.urgency].label}
            </p>
            {item.dueDate && <p className="text-[12px] text-[#86868b] truncate">D’ici le {fmtDate(item.dueDate)}</p>}
          </div>
        </div>
      ) : (
        <div className="h-full flex items-center gap-3.5 px-5">
          <Avatar name={item.name} color={color} />
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-semibold text-[#1d1d1f] tracking-[-0.01em] truncate">{item.name || 'Sans nom'}</p>
            <p className="text-[13px] text-[#86868b] truncate">{item.title || '—'}</p>
          </div>
        </div>
      )}

      {childCount > 0 && (
        <button
          onClick={e => { e.stopPropagation(); onToggle(item.id) }}
          className="nodrag absolute -bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-0.5 h-6 px-2.5 rounded-full bg-white text-[11px] font-semibold text-[#6e6e73] hover:text-[#1d1d1f] transition-colors"
          style={{ boxShadow: SHADOW }}
          title={item.collapsed ? 'Afficher l’équipe' : 'Masquer l’équipe'}
        >
          {item.collapsed ? <><ChevronRight size={12} strokeWidth={2.5} />{childCount}</> : <ChevronDown size={12} strokeWidth={2.5} />}
        </button>
      )}

      <div className="nodrag absolute -right-4 top-1/2 -translate-y-1/2 flex flex-col gap-1.5 opacity-0 scale-90 pointer-events-none group-hover:pointer-events-auto group-hover:opacity-100 group-hover:scale-100 transition-all duration-200">
        <button
          onClick={e => { e.stopPropagation(); onAdd(item.id, false) }}
          className="w-8 h-8 rounded-full bg-[#0071e3] text-white flex items-center justify-center hover:bg-[#0077ed] active:scale-95 transition"
          style={{ boxShadow: '0 4px 12px rgba(0,113,227,0.35)' }}
          title="Ajouter une personne"
        >
          <Plus size={16} strokeWidth={2.5} />
        </button>
        <button
          onClick={e => { e.stopPropagation(); onAdd(item.id, true) }}
          className="w-8 h-8 rounded-full bg-white text-[#ff3b30] flex items-center justify-center active:scale-95 transition"
          style={{ boxShadow: SHADOW_LIFT }}
          title="Ouvrir un poste"
        >
          <UserPlus size={15} strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}

const nodeTypes = { card: OrgCard }

// ── Fiche (panneau de droite) ──────────────────────────────────────────

function Row({ label, children, last }: { label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 px-4 min-h-[44px]', !last && 'border-b border-black/[0.06]')}>
      <span className="text-[14px] text-[#1d1d1f] shrink-0 w-[104px]">{label}</span>
      <div className="flex-1 min-w-0 flex justify-end">{children}</div>
    </div>
  )
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div>
      {title && <p className="px-4 pb-1.5 text-[12px] uppercase tracking-wide text-[#86868b]">{title}</p>}
      <div className="bg-white rounded-xl overflow-hidden">{children}</div>
    </div>
  )
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex p-0.5 rounded-[9px] bg-[#767680]/[0.12]">
      {options.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)}
          className={cn('flex-1 px-3 py-1 text-[13px] rounded-[7px] transition-all duration-200',
            value === k ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_3px_8px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)]' : 'text-[#1d1d1f]/80')}>
          {l}
        </button>
      ))}
    </div>
  )
}

const fieldCls = 'w-full bg-transparent text-right text-[14px] text-[#1d1d1f] placeholder:text-[#c7c7cc] focus:outline-none'

function DetailSheet({
  item, items, color, onChange, onAdd, onDelete, onClose,
}: {
  item:     OrgItem
  items:    OrgItem[]
  color:    string
  onChange: (patch: Partial<OrgItem>) => void
  onAdd:    (parentId: string, vacant: boolean) => void
  onDelete: () => void
  onClose:  () => void
}) {
  const [confirmDel, setConfirmDel] = useState(false)
  const blocked = useMemo(() => new Set([item.id, ...descendants(items, item.id)]), [items, item.id])
  const parents = items.filter(i => !blocked.has(i.id))
  const label = (i: OrgItem) =>
    i.kind === 'poste' ? (i.vacant ? `${i.title || 'Poste'} (ouvert)` : `${i.name}${i.title ? ` · ${i.title}` : ''}`) : i.name
  const isPoste = item.kind === 'poste'
  const tone = URGENCY_TONE[item.urgency]
  const reports = childrenOf(items, item.id)

  return (
    <div className="w-[360px] max-h-full rounded-[22px] overflow-hidden flex flex-col" style={{ background: 'rgba(242,242,247,0.92)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)', boxShadow: SHADOW_LIFT, fontFamily: SF }}>
      <div className="relative px-6 pt-8 pb-5 flex flex-col items-center text-center">
        <button onClick={onClose} className="absolute top-4 right-4 w-7 h-7 rounded-full bg-[#767680]/[0.12] flex items-center justify-center text-[#6e6e73] hover:bg-[#767680]/20">
          <X size={14} strokeWidth={2.5} />
        </button>
        {isPoste && !item.vacant ? (
          <Avatar name={item.name} color={color} size={84} />
        ) : isPoste ? (
          <div className="w-[84px] h-[84px] rounded-full flex items-center justify-center" style={{ background: 'rgba(120,120,128,0.12)', outline: `1.5px dashed ${tone.ring}`, outlineOffset: -1.5 }}>
            <UserPlus size={32} className="text-[#86868b]" strokeWidth={1.5} />
          </div>
        ) : (
          <div className="w-[84px] h-[84px] rounded-[24px] flex items-center justify-center text-white text-[30px] font-semibold"
            style={{ background: `linear-gradient(145deg, ${color}bb, ${color})`, boxShadow: `0 8px 24px ${color}55` }}>
            {initials(item.name)}
          </div>
        )}
        <p className="mt-3 text-[22px] font-bold tracking-[-0.02em] text-[#1d1d1f] leading-tight">
          {isPoste ? (item.vacant ? (item.title || 'Nouveau poste') : (item.name || 'Sans nom')) : (item.name || 'Nouveau département')}
        </p>
        <p className={cn('text-[14px] mt-0.5', isPoste && item.vacant ? tone.text : 'text-[#86868b]')}>
          {isPoste ? (item.vacant ? `Poste ouvert · ${URGENCY[item.urgency].label}` : item.title || 'Rôle à préciser')
            : item.kind === 'direction' ? 'Direction' : 'Département'}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-5">
        {item.kind !== 'direction' && (
          <div className="space-y-2">
            <Segmented value={item.kind === 'poste' ? 'poste' : 'departement'} options={[['poste', 'Poste'], ['departement', 'Département']]}
              onChange={k => onChange({ kind: k, vacant: k === 'poste' ? item.vacant : false })} />
            {isPoste && (
              <Segmented value={item.vacant ? 'ouvert' : 'comble'} options={[['comble', 'Comblé'], ['ouvert', 'Ouvert']]}
                onChange={v => onChange({ vacant: v === 'ouvert' })} />
            )}
          </div>
        )}

        <Group>
          {isPoste ? (
            <>
              <Row label="Rôle" last={item.vacant}>
                <input value={item.title} onChange={e => onChange({ title: e.target.value })} placeholder="Closer, Setter…" className={fieldCls} autoFocus={!item.title} />
              </Row>
              {!item.vacant && (
                <Row label="Personne" last>
                  <input value={item.name} onChange={e => onChange({ name: e.target.value })} placeholder="Prénom Nom" className={fieldCls} />
                </Row>
              )}
            </>
          ) : (
            <>
              <Row label="Nom">
                <input value={item.name} onChange={e => onChange({ name: e.target.value })} placeholder="Sales, CSM…" className={fieldCls} autoFocus={!item.name} />
              </Row>
              <Row label="Sous-titre">
                <input value={item.title} onChange={e => onChange({ title: e.target.value })} placeholder="Facultatif" className={fieldCls} />
              </Row>
              <Row label="Couleur" last>
                <div className="flex gap-1.5">
                  {COLORS.map(c => (
                    <button key={c} onClick={() => onChange({ color: c })}
                      className={cn('w-5 h-5 rounded-full transition-transform', item.color === c ? 'ring-2 ring-offset-2 ring-[#0071e3]' : 'hover:scale-110')}
                      style={{ backgroundColor: c }} />
                  ))}
                </div>
              </Row>
            </>
          )}
        </Group>

        {isPoste && item.vacant && (
          <Group title="Recrutement">
            <div className="px-4 py-2.5 border-b border-black/[0.06]">
              <Segmented value={item.urgency} options={(Object.keys(URGENCY) as Urgency[]).map(k => [k, URGENCY[k].label] as [Urgency, string])} onChange={u => onChange({ urgency: u })} />
            </div>
            <Row label="D’ici le">
              <input type="date" value={item.dueDate} onChange={e => onChange({ dueDate: e.target.value })} className={cn(fieldCls, 'w-auto')} />
            </Row>
            <div className="px-4 py-3">
              <textarea value={item.notes} onChange={e => onChange({ notes: e.target.value })} rows={3}
                placeholder="Profil recherché, où on en est…" className="w-full bg-transparent text-[14px] text-[#1d1d1f] placeholder:text-[#c7c7cc] resize-none focus:outline-none" />
            </div>
          </Group>
        )}

        <Group>
          <Row label={item.vacant ? 'Budget / mois' : 'Coût / mois'} last={item.kind === 'direction'}>
            <input type="number" min="0" step="1" value={item.cost || ''} placeholder="0 $"
              onChange={e => onChange({ cost: parseFloat(e.target.value) || 0 })} className={fieldCls} />
          </Row>
          {item.kind !== 'direction' && (
            <Row label="Relève de" last={!(isPoste && !item.vacant)}>
              <select value={item.parentId ?? ''} onChange={e => onChange({ parentId: e.target.value, order: Date.now() })}
                className={cn(fieldCls, 'appearance-none cursor-pointer text-[#0071e3]')} dir="rtl">
                {parents.map(p => <option key={p.id} value={p.id}>{label(p)}</option>)}
              </select>
            </Row>
          )}
          {isPoste && !item.vacant && (
            <div className="px-4 py-3">
              <textarea value={item.notes} onChange={e => onChange({ notes: e.target.value })} rows={2}
                placeholder="Notes" className="w-full bg-transparent text-[14px] text-[#1d1d1f] placeholder:text-[#c7c7cc] resize-none focus:outline-none" />
            </div>
          )}
        </Group>

        <Group>
          <button onClick={() => onAdd(item.id, false)} className="w-full flex items-center gap-2 px-4 h-11 text-[14px] text-[#0071e3] border-b border-black/[0.06] hover:bg-black/[0.02]">
            <Plus size={16} strokeWidth={2.25} /> Ajouter une personne en dessous
          </button>
          <button onClick={() => onAdd(item.id, true)} className={cn('w-full flex items-center gap-2 px-4 h-11 text-[14px] text-[#0071e3] hover:bg-black/[0.02]', item.kind !== 'direction' && 'border-b border-black/[0.06]')}>
            <UserPlus size={16} strokeWidth={2} /> Ouvrir un poste en dessous
          </button>
          {item.kind !== 'direction' && (
            confirmDel ? (
              <div className="flex">
                <button onClick={onDelete} className="flex-1 h-11 text-[14px] font-semibold text-white bg-[#ff3b30]">Supprimer</button>
                <button onClick={() => setConfirmDel(false)} className="flex-1 h-11 text-[14px] text-[#0071e3]">Annuler</button>
              </div>
            ) : (
              <button onClick={() => setConfirmDel(true)} className="w-full flex items-center gap-2 px-4 h-11 text-[14px] text-[#ff3b30] hover:bg-black/[0.02]">
                <Trash2 size={15} /> Supprimer{reports.length > 0 && ' (l’équipe remonte d’un niveau)'}
              </button>
            )
          )}
        </Group>
      </div>
    </div>
  )
}

// ── Postes ouverts ─────────────────────────────────────────────────────

function OpenRoles({ items, onFocus, onClose }: { items: OrgItem[]; onFocus: (id: string) => void; onClose: () => void }) {
  const byId = new Map(items.map(i => [i.id, i]))
  const vacants = items
    .filter(i => i.kind === 'poste' && i.vacant)
    .sort((a, b) => URGENCY[a.urgency].rank - URGENCY[b.urgency].rank || (a.dueDate || '9').localeCompare(b.dueDate || '9'))
  const deptOf = (i: OrgItem) => {
    let cur = i.parentId ? byId.get(i.parentId) : undefined
    while (cur && cur.kind === 'poste') cur = cur.parentId ? byId.get(cur.parentId) : undefined
    return cur
  }

  return (
    <div className="w-[300px] max-h-full rounded-[18px] overflow-hidden flex flex-col" style={{ background: 'rgba(242,242,247,0.92)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)', boxShadow: SHADOW_LIFT, fontFamily: SF }}>
      <div className="relative px-4 pt-3.5 pb-2.5">
        <button onClick={onClose} className="absolute top-3 right-3 w-6 h-6 rounded-full bg-[#767680]/[0.12] flex items-center justify-center text-[#6e6e73] hover:bg-[#767680]/20">
          <X size={12} strokeWidth={2.5} />
        </button>
        <p className="text-[15px] font-semibold text-[#1d1d1f]">Postes ouverts</p>
        <p className="text-[13px] text-[#86868b]">
          {vacants.length === 0 ? 'Aucun pour le moment' : `${vacants.length} à combler, du plus urgent au moins urgent`}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {vacants.length === 0 ? (
          <div className="pb-1 px-1">
            <p className="text-[13px] text-[#6e6e73] leading-snug">
              Survole une carte et clique sur <UserPlus size={13} className="inline text-[#ff3b30] -mt-0.5" /> pour ouvrir un poste.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-xl overflow-hidden">
            {vacants.map((v, idx) => {
              const d = deptOf(v)
              const tone = URGENCY_TONE[v.urgency]
              return (
                <button key={v.id} onClick={() => onFocus(v.id)}
                  className={cn('w-full text-left flex items-center gap-3 px-4 py-3 hover:bg-black/[0.03] transition-colors', idx < vacants.length - 1 && 'border-b border-black/[0.06]')}>
                  <span className={cn('w-2.5 h-2.5 rounded-full shrink-0', v.urgency === 'urgent' && 'animate-pulse')} style={{ backgroundColor: tone.dot }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-[#1d1d1f] truncate">{v.title || 'Nouveau poste'}</p>
                    <p className="text-[12px] text-[#86868b] truncate">
                      {d?.name}{v.dueDate && ` · d’ici le ${fmtDate(v.dueDate)}`}{v.cost > 0 && ` · ${dollar(v.cost)}/mois`}
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-[#c7c7cc] shrink-0" />
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Vue principale ─────────────────────────────────────────────────────

type Filter = 'tout' | 'ouverts' | 'urgents'

function OrgChartInner({ initialData }: { initialData: unknown }) {
  const [items, setItems]           = useState<OrgItem[]>(() => parseOrgData(initialData))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoverId, setHoverId]       = useState<string | null>(null)
  const [drag, setDrag]             = useState<{ id: string; x: number; y: number } | null>(null)
  const [dropId, setDropId]         = useState<string | null>(null)
  const [measured, setMeasured]     = useState<Record<string, { width: number; height: number }>>({})
  const [query, setQuery]           = useState('')
  const [filter, setFilter]         = useState<Filter>('tout')
  const [fullscreen, setFullscreen] = useState(false)
  const [dirty, setDirty]           = useState(false)
  const [saved, setSaved]           = useState(false)
  const [error, setError]           = useState('')
  const [focusId, setFocusId]       = useState<string | null>(null)
  const [showOpen, setShowOpen]     = useState(false)
  const [pending, startT]           = useTransition()
  const { setCenter, setViewport, zoomIn, zoomOut, getIntersectingNodes, getZoom } = useReactFlow()
  const canvasRef = useRef<HTMLDivElement>(null)

  const update = useCallback((fn: (prev: OrgItem[]) => OrgItem[]) => {
    setItems(fn)
    setDirty(true)
  }, [])

  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (selectedId) setSelectedId(null)
      else if (showOpen) setShowOpen(false)
      else if (fullscreen) setFullscreen(false)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [selectedId, showOpen, fullscreen])

  const placed = useMemo(() => layout(items), [items])

  // Vue de départ : l'organigramme au complet, centré
  const showTop = useCallback((duration = 0) => {
    const el = canvasRef.current
    if (!el || !placed.length) return
    const minX = Math.min(...placed.map(p => p.x))
    const maxX = Math.max(...placed.map(p => p.x)) + CARD_W
    const maxY = Math.max(...placed.map(p => p.y)) + CARD_H
    const w = el.clientWidth
    const h = el.clientHeight - 96 - 64     // sous la barre du haut, au-dessus des boutons du bas
    // Toute la largeur de l'organigramme à l'écran, le plus gros possible (et toute la hauteur si l'écran le permet)
    const fitW = (w - 48) / (maxX - minX)
    const fitAll = Math.min(fitW, h / maxY)
    const zoom = Math.min(1.1, Math.max(0.6, fitAll >= 0.75 ? fitAll : fitW))
    setViewport({ x: w / 2 - ((minX + maxX) / 2) * zoom, y: 96 + Math.max(0, (h - maxY * zoom) / 2), zoom }, { duration })
  }, [placed, setViewport])

  useEffect(() => { const t = setTimeout(() => showTop(400), 60); return () => clearTimeout(t) }, [fullscreen]) // eslint-disable-line react-hooks/exhaustive-deps

  // Centrer la vue sur une carte choisie ou ajoutée
  useEffect(() => {
    if (!focusId) return
    const p = placed.find(x => x.id === focusId)
    if (!p) return
    const t = setTimeout(() => {
      const zoom = Math.max(getZoom(), 0.95)
      // décalé pour que la carte ne tombe pas sous la fiche de droite
      setCenter(p.x + CARD_W / 2 + 180 / zoom, p.y + CARD_H / 2, { zoom, duration: 550 })
      setFocusId(null)
    }, 40)
    return () => clearTimeout(t)
  }, [focusId, placed, setCenter, getZoom])

  const stats = useMemo(() => {
    const postes  = items.filter(i => i.kind === 'poste')
    const vacants = postes.filter(i => i.vacant)
    return {
      people:     postes.length - vacants.length,
      vacants:    vacants.length,
      urgent:     vacants.filter(v => v.urgency === 'urgent').length,
      costNow:    items.filter(i => !i.vacant).reduce((s, i) => s + (i.cost || 0), 0),
      costVacant: vacants.reduce((s, i) => s + (i.cost || 0), 0),
    }
  }, [items])

  // Ce qui reste net : la recherche, le filtre, ou la carte choisie avec sa chaîne et son équipe directe
  const visibleSet = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q || filter !== 'tout') {
      return new Set(items.filter(i => {
        if (filter === 'ouverts' && !(i.kind === 'poste' && i.vacant)) return false
        if (filter === 'urgents' && !(i.kind === 'poste' && i.vacant && i.urgency === 'urgent')) return false
        return !q || `${i.name} ${i.title} ${i.notes}`.toLowerCase().includes(q)
      }).map(i => i.id))
    }
    if (selectedId) return new Set([selectedId, ...ancestors(items, selectedId), ...childrenOf(items, selectedId).map(c => c.id)])
    return null
  }, [items, query, filter, selectedId])

  const addChild = useCallback((parentId: string, vacant: boolean) => {
    const parent = items.find(i => i.id === parentId)
    const child = blankItem({ parentId, kind: 'poste', vacant, urgency: vacant ? 'urgent' : 'bientot', color: parent?.color ?? '#7c3aed' })
    update(prev => prev.map(i => i.id === parentId ? { ...i, collapsed: false } : i).concat(child))
    setSelectedId(child.id)
    setFocusId(child.id)
  }, [items, update])

  const addDepartment = useCallback(() => {
    const root = items.find(i => i.parentId === null)
    if (!root) return
    const used = new Set(items.filter(i => i.kind === 'departement').map(i => i.color))
    const dept = blankItem({ parentId: root.id, kind: 'departement', color: COLORS.find(c => !used.has(c)) ?? COLORS[0] })
    update(prev => prev.concat(dept))
    setSelectedId(dept.id)
    setFocusId(dept.id)
  }, [items, update])

  const toggle = useCallback((id: string) => {
    update(prev => prev.map(i => i.id === id ? { ...i, collapsed: !i.collapsed } : i))
  }, [update])

  const focusItem = useCallback((id: string) => {
    const anc = new Set(ancestors(items, id))
    if (items.some(i => anc.has(i.id) && i.collapsed)) update(prev => prev.map(i => anc.has(i.id) ? { ...i, collapsed: false } : i))
    setSelectedId(id)
    setFocusId(id)
  }, [items, update])

  const hoverPath = useMemo(() => (hoverId ? new Set([hoverId, ...ancestors(items, hoverId)]) : null), [items, hoverId])
  const selPath   = useMemo(() => (selectedId ? new Set([selectedId, ...ancestors(items, selectedId)]) : null), [items, selectedId])

  const nodes: CardNode[] = useMemo(() => {
    const byId = new Map(items.map(i => [i.id, i]))
    return placed.map(p => {
      const item = byId.get(p.id)!
      const desc = descendants(items, item.id)
      const team = items.filter(i => desc.has(i.id) && i.kind === 'poste')
      return {
        id: p.id, type: 'card' as const,
        position: drag?.id === p.id ? { x: drag.x, y: drag.y } : { x: p.x, y: p.y },
        measured: measured[p.id],
        selected: selectedId === p.id,
        draggable: item.kind !== 'direction',
        zIndex: drag?.id === p.id ? 1000 : selectedId === p.id ? 10 : 0,
        data: {
          item,
          color:       colorOf(items, item),
          childCount:  childrenOf(items, item.id).length,
          teamCount:   team.filter(t => !t.vacant).length,
          vacantCount: team.filter(t => t.vacant).length,
          dimmed:      visibleSet ? !visibleSet.has(item.id) : false,
          stacked:     p.stacked,
          dropTarget:  dropId === p.id,
          onAdd:       addChild,
          onToggle:    toggle,
        },
      }
    })
  }, [placed, items, drag, selectedId, visibleSet, dropId, addChild, toggle, measured])

  const edges: Edge[] = useMemo(() => {
    const byId = new Map(items.map(i => [i.id, i]))
    return placed.flatMap(p => {
      const item = byId.get(p.id)!
      if (!item.parentId || !byId.has(item.parentId)) return []
      const lit = (hoverPath?.has(item.id) && hoverPath.has(item.parentId)) || (selPath?.has(item.id) && selPath.has(item.parentId))
      const faded = visibleSet && !(visibleSet.has(item.id) && visibleSet.has(item.parentId))
      return [{
        id: `${item.parentId}->${item.id}`,
        source: item.parentId, target: item.id,
        sourceHandle: p.stacked ? 'stack' : 'bottom',
        targetHandle: p.stacked ? 'left' : 'top',
        type: 'smoothstep',
        pathOptions: { borderRadius: 18 },
        style: {
          stroke: lit ? colorOf(items, item) : '#d2d2d7',
          strokeWidth: lit ? 2.5 : 1.5,
          strokeDasharray: item.vacant ? '5 5' : undefined,
          opacity: faded ? 0.25 : 1,
          transition: 'stroke 200ms, opacity 300ms',
        },
      }]
    })
  }, [placed, items, hoverPath, selPath, visibleSet])

  // Seul le glisser-déposer passe par React Flow : la position finale vient toujours du placement automatique.
  const onNodesChange = useCallback((changes: NodeChange<CardNode>[]) => {
    const dims: Record<string, { width: number; height: number }> = {}
    for (const c of changes) {
      if (c.type === 'position' && c.dragging && c.position) setDrag({ id: c.id, x: c.position.x, y: c.position.y })
      if (c.type === 'dimensions' && c.dimensions) dims[c.id] = c.dimensions
    }
    if (Object.keys(dims).length) setMeasured(m => ({ ...m, ...dims }))
  }, [])

  const validDrop = useCallback((dragId: string, targetId: string) =>
    targetId !== dragId && !descendants(items, dragId).has(targetId), [items])

  const onNodeDrag = useCallback((_: unknown, node: CardNode) => {
    const hit = getIntersectingNodes(node).find(n => validDrop(node.id, n.id))
    setDropId(hit?.id ?? null)
  }, [getIntersectingNodes, validDrop])

  const onNodeDragStop = useCallback((_: unknown, node: CardNode) => {
    if (dropId && validDrop(node.id, dropId)) {
      const target = dropId
      update(prev => prev.map(i =>
        i.id === node.id ? { ...i, parentId: target, order: Date.now() }
        : i.id === target ? { ...i, collapsed: false } : i))
    }
    setDrag(null)
    setDropId(null)
  }, [dropId, validDrop, update])

  const selected = items.find(i => i.id === selectedId) ?? null

  function handleDelete(id: string) {
    update(prev => {
      const gone = prev.find(i => i.id === id)
      return prev.filter(i => i.id !== id).map(i => i.parentId === id ? { ...i, parentId: gone?.parentId ?? null } : i)
    })
    setSelectedId(null)
  }

  function handleSave() {
    setError('')
    startT(async () => {
      try {
        await saveOrgChart({ version: 2, items })
        setDirty(false)
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur de sauvegarde')
      }
    })
  }

  const glass: React.CSSProperties = {
    background: 'rgba(255,255,255,0.72)',
    backdropFilter: 'saturate(180%) blur(20px)',
    WebkitBackdropFilter: 'saturate(180%) blur(20px)',
    boxShadow: SHADOW,
  }
  const iconBtn = 'w-9 h-9 rounded-full flex items-center justify-center text-[#1d1d1f] hover:bg-black/[0.05] active:scale-95 transition'

  return (
    <div className={cn('relative', fullscreen ? 'fixed inset-0 z-[60] p-3' : 'h-[calc(100vh-170px)] min-h-[640px]')}
      style={{ fontFamily: SF, background: fullscreen ? '#ffffff' : undefined }}>
      <style>{`
        .org-canvas .react-flow__node { transition: transform 450ms cubic-bezier(.2,.8,.2,1); }
        .org-canvas .react-flow__node.dragging { transition: none; }
      `}</style>

      <div ref={canvasRef} className="org-canvas relative h-full w-full rounded-[28px] overflow-hidden" style={{ background: '#f5f5f7', boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.06)' }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeDrag={onNodeDrag}
          onNodeDragStop={onNodeDragStop}
          onNodeClick={(_, n) => {
            if (selectedId === n.id) { setSelectedId(null); return }
            setSelectedId(n.id)
            setFocusId(n.id)
          }}
          onNodeMouseEnter={(_, n) => setHoverId(n.id)}
          onNodeMouseLeave={() => setHoverId(null)}
          onPaneClick={() => { setSelectedId(null); setShowOpen(false) }}
          onInit={() => showTop()}
          nodesConnectable={false}
          deleteKeyCode={null}
          minZoom={0.2}
          maxZoom={1.8}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} color="#d2d2d7" gap={32} size={1} />

          {/* Barre du haut en verre dépoli */}
          <Panel position="top-left" className="!m-4" style={{ width: 'calc(100% - 32px)' }}>
            <div className="flex items-center gap-3 rounded-full pl-2 pr-2 h-14" style={glass}>
              <div className="relative">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868b]" />
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher"
                  className="h-10 w-52 pl-9 pr-3 rounded-full bg-[#767680]/[0.12] text-[14px] text-[#1d1d1f] placeholder:text-[#86868b] focus:outline-none focus:ring-4 focus:ring-[#0071e3]/25" />
              </div>
              <div className="w-56">
                <Segmented value={filter} options={[['tout', 'Tout'], ['ouverts', 'Ouverts'], ['urgents', 'Urgents']]} onChange={setFilter} />
              </div>

              <div className="hidden xl:flex items-center gap-6 mx-auto">
                <Metric value={String(stats.people)} label="en poste" />
                <Metric value={dollar(stats.costNow)} label="/ mois" />
                {stats.costVacant > 0 && <Metric value={dollar(stats.costNow + stats.costVacant)} label="une fois comblés" />}
              </div>

              <div className="ml-auto flex items-center gap-1">
                <button onClick={() => { setShowOpen(o => !o); setSelectedId(null) }}
                  className={cn('h-10 pl-3 pr-3.5 rounded-full flex items-center gap-1.5 text-[14px] font-medium whitespace-nowrap transition active:scale-95',
                    showOpen ? 'bg-[#1d1d1f] text-white' : stats.urgent > 0 ? 'bg-[#ff3b30]/10 text-[#d70015]' : 'bg-[#767680]/[0.12] text-[#1d1d1f]')}
                  title="Postes ouverts">
                  <UserPlus size={15} strokeWidth={2} />
                  {stats.vacants} ouvert{stats.vacants > 1 ? 's' : ''}{stats.urgent > 0 && ` · ${stats.urgent} urgent${stats.urgent > 1 ? 's' : ''}`}
                </button>
                {error && <span className="text-[12px] text-[#ff3b30] flex items-center gap-1 mr-2"><AlertTriangle size={12} /> {error}</span>}
                <button onClick={addDepartment} className={iconBtn} title="Nouveau département"><Plus size={18} /></button>
                <button onClick={() => setFullscreen(f => !f)} className={iconBtn} title={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}>
                  {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
                <button onClick={handleSave} disabled={pending || !dirty}
                  className={cn('ml-1 h-10 px-5 rounded-full text-[14px] font-semibold transition-all active:scale-95',
                    saved ? 'bg-[#34c759] text-white' : dirty ? 'bg-[#0071e3] hover:bg-[#0077ed] text-white' : 'bg-[#767680]/[0.12] text-[#86868b]')}>
                  {saved ? <span className="flex items-center gap-1.5"><Check size={15} strokeWidth={2.5} /> Enregistré</span> : pending ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </Panel>

          <Panel position="bottom-left" className="!m-4">
            <div className="flex items-center gap-0.5 rounded-full p-1" style={glass}>
              <button onClick={() => zoomOut({ duration: 200 })} className={iconBtn} title="Zoom arrière"><Minus size={16} /></button>
              <button onClick={() => zoomIn({ duration: 200 })} className={iconBtn} title="Zoom avant"><Plus size={16} /></button>
              <div className="w-px h-5 bg-black/10 mx-0.5" />
              <button onClick={() => showTop(400)} className={iconBtn} title="Voir tout l’organigramme"><Expand size={15} /></button>
            </div>
          </Panel>

        </ReactFlow>
      </div>

      {/* Fiche ou postes ouverts : flotte à droite, sous la barre, seulement quand on en a besoin */}
      {(selected || showOpen) && (
      <div className={cn('absolute right-4 bottom-4 z-10 flex flex-col justify-start pointer-events-none', fullscreen ? 'top-[92px] right-7 bottom-7' : 'top-[88px]')}>
        <div className="pointer-events-auto max-h-full flex">
        {selected ? (
          <DetailSheet
            key={selected.id}
            item={selected}
            items={items}
            color={colorOf(items, selected)}
            onChange={patch => update(prev => prev.map(i => i.id === selected.id ? { ...i, ...patch } : i))}
            onAdd={addChild}
            onDelete={() => handleDelete(selected.id)}
            onClose={() => setSelectedId(null)}
          />
        ) : (
          <OpenRoles items={items} onFocus={id => { setShowOpen(false); focusItem(id) }} onClose={() => setShowOpen(false)} />
        )}
        </div>
      </div>
      )}
    </div>
  )
}

function Metric({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className={cn('text-[17px] font-semibold tracking-[-0.01em]', accent ? 'text-[#ff3b30]' : 'text-[#1d1d1f]')}>{value}</span>
      <span className="text-[12px] text-[#86868b]">{label}</span>
    </div>
  )
}

export default function OrgChartView({ initialData }: { initialData: unknown }) {
  return (
    <ReactFlowProvider>
      <OrgChartInner initialData={initialData} />
    </ReactFlowProvider>
  )
}

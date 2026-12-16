'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  ControlButton,
  MiniMap,
  Handle,
  Position,
  useReactFlow,
  type Node,
  type Edge,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, Home, Maximize, Maximize2, Minimize2,
  Plus, Search, Trash2, UserPlus, Users, X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { saveOrgChart } from './actions'
import {
  CARD_H, CARD_W, COLORS, DEPT_H, URGENCY,
  ancestors, blankItem, childrenOf, colorOf, descendants, layout, parseOrgData,
  type OrgItem, type Urgency,
} from './orgModel'

/** Conservé pour AdminView : les données brutes de la table org_chart. */
export type OrgNode = unknown

const dollar = (n: number) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)

const URGENCY_STYLE: Record<Urgency, { border: string; badge: string; dot: string }> = {
  urgent:    { border: 'border-red-400',   badge: 'bg-red-100 text-red-700',     dot: 'bg-red-500' },
  bientot:   { border: 'border-amber-400', badge: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
  plus_tard: { border: 'border-gray-300',  badge: 'bg-gray-100 text-gray-600',   dot: 'bg-gray-400' },
}

function initials(s: string) {
  return s.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?'
}

function fmtDate(d: string) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })
}

// ── Cartes ─────────────────────────────────────────────────────────────

type CardData = {
  item:        OrgItem
  color:       string
  childCount:  number
  teamCount:   number
  vacantCount: number
  dimmed:      boolean
  dropTarget:  boolean
  onAdd:       (parentId: string, vacant: boolean) => void
  onToggle:    (id: string) => void
}
type CardNode = Node<CardData, 'card'>

const hiddenHandle: React.CSSProperties = { opacity: 0, width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0 }

function OrgCard({ data, selected }: NodeProps<CardNode>) {
  const { item, color, childCount, teamCount, vacantCount, dimmed, dropTarget, onAdd, onToggle } = data
  const isGroup = item.kind !== 'poste'
  const u = URGENCY_STYLE[item.urgency]

  return (
    <div
      className={cn(
        'group relative rounded-2xl bg-white transition-all duration-150 select-none',
        isGroup ? 'border-2' : 'border',
        item.vacant ? cn('border-dashed border-2', u.border, 'bg-white/90') : !isGroup && 'border-gray-200',
        selected && 'ring-4 ring-violet-300/70',
        dropTarget && 'ring-4 ring-emerald-400 scale-[1.03]',
        dimmed && 'opacity-30',
        'hover:shadow-lg shadow-sm cursor-pointer',
      )}
      style={{
        width: CARD_W,
        height: isGroup ? DEPT_H : CARD_H,
        borderColor: isGroup ? color : undefined,
        background: isGroup ? `linear-gradient(180deg, ${color}1f 0%, #ffffff 70%)` : undefined,
      }}
    >
      <Handle type="target" position={Position.Top}    id="top"   style={hiddenHandle} />
      <Handle type="target" position={Position.Left}   id="left"  style={hiddenHandle} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hiddenHandle} />
      <Handle type="source" position={Position.Bottom} id="stack" style={{ ...hiddenHandle, left: 14 }} />

      {isGroup ? (
        <div className="h-full flex flex-col justify-center px-4 gap-1.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
            <p className="text-[15px] font-bold text-gray-900 truncate flex-1">{item.name || 'Sans nom'}</p>
          </div>
          {item.title && <p className="text-[11px] text-gray-500 -mt-1 truncate">{item.title}</p>}
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/80 border border-gray-200 text-gray-600">
              <Users size={11} /> {teamCount}
            </span>
            {vacantCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-600 font-medium">
                <UserPlus size={11} /> {vacantCount} à combler
              </span>
            )}
            {item.cost > 0 && <span className="ml-auto text-emerald-700 font-semibold">{dollar(item.cost)}</span>}
          </div>
        </div>
      ) : item.vacant ? (
        <div className="h-full flex items-center gap-3 px-4">
          <div className={cn('w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2 border-dashed', u.border)}>
            <UserPlus size={18} className="text-gray-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Poste à combler</p>
            <p className="text-[15px] font-bold text-gray-900 truncate">{item.title || 'Rôle à définir'}</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold', u.badge)}>
                <span className={cn('w-1.5 h-1.5 rounded-full', u.dot, item.urgency === 'urgent' && 'animate-pulse')} />
                {URGENCY[item.urgency].label}
              </span>
              {item.dueDate && <span className="text-[11px] text-gray-500">d’ici le {fmtDate(item.dueDate)}</span>}
            </div>
          </div>
        </div>
      ) : (
        <div className="h-full flex items-center gap-3 px-4 border-l-[5px] rounded-2xl" style={{ borderLeftColor: color }}>
          <div className="w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0" style={{ backgroundColor: color }}>
            {initials(item.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-gray-900 truncate">{item.name || 'Sans nom'}</p>
            <p className="text-[12px] text-gray-500 truncate">{item.title || '—'}</p>
            {item.cost > 0 && <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">{dollar(item.cost)} / mois</p>}
          </div>
        </div>
      )}

      {/* Replier / déplier */}
      {childCount > 0 && (
        <button
          onClick={e => { e.stopPropagation(); onToggle(item.id) }}
          className="nodrag absolute -bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-0.5 px-2 h-6 rounded-full bg-white border border-gray-200 shadow-sm text-[11px] font-semibold text-gray-600 hover:bg-gray-50"
          title={item.collapsed ? 'Déplier' : 'Replier'}
        >
          {item.collapsed ? <><ChevronRight size={12} /> {childCount}</> : <ChevronDown size={12} />}
        </button>
      )}

      {/* Ajout rapide */}
      <div className="nodrag absolute -right-3 top-1/2 -translate-y-1/2 flex-col gap-1 hidden group-hover:flex">
        <button
          onClick={e => { e.stopPropagation(); onAdd(item.id, false) }}
          className="w-7 h-7 rounded-full bg-violet-600 text-white shadow-md flex items-center justify-center hover:bg-violet-700"
          title="Ajouter une personne sous ce poste"
        >
          <Plus size={14} />
        </button>
        <button
          onClick={e => { e.stopPropagation(); onAdd(item.id, true) }}
          className="w-7 h-7 rounded-full bg-white text-red-600 border-2 border-dashed border-red-300 shadow-md flex items-center justify-center hover:bg-red-50"
          title="Ajouter un poste à combler"
        >
          <UserPlus size={13} />
        </button>
      </div>
    </div>
  )
}

const nodeTypes = { card: OrgCard }

// ── Panneau d'édition ──────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-gray-500 mb-1 block">{label}</label>
      {children}
    </div>
  )
}

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500'

function EditPanel({
  item, items, onChange, onAdd, onDelete, onClose,
}: {
  item:     OrgItem
  items:    OrgItem[]
  onChange: (patch: Partial<OrgItem>) => void
  onAdd:    (parentId: string, vacant: boolean) => void
  onDelete: () => void
  onClose:  () => void
}) {
  const [confirmDel, setConfirmDel] = useState(false)

  const blocked = useMemo(() => new Set([item.id, ...descendants(items, item.id)]), [items, item.id])
  const parents = items.filter(i => !blocked.has(i.id))
  const label = (i: OrgItem) =>
    i.kind === 'poste' ? `${i.vacant ? '(à combler) ' : ''}${i.name || i.title}${i.title && i.name ? ` · ${i.title}` : ''}` : i.name
  const isPoste = item.kind === 'poste'

  return (
    <div className="w-[340px] h-full bg-white border border-gray-100 rounded-2xl shadow-xl flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
        <p className="text-sm font-semibold text-gray-900">
          {item.kind === 'direction' ? 'Direction' : isPoste ? (item.vacant ? 'Poste à combler' : 'Poste') : 'Département'}
        </p>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
      </div>

      <div className="p-5 space-y-4 flex-1 overflow-y-auto">
        {item.kind !== 'direction' && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
            {(['departement', 'poste'] as const).map(k => (
              <button key={k} onClick={() => onChange({ kind: k, vacant: k === 'poste' ? item.vacant : false })}
                className={cn('py-1.5 text-xs font-semibold rounded-lg', item.kind === k ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500')}>
                {k === 'poste' ? 'Poste' : 'Département'}
              </button>
            ))}
          </div>
        )}

        {isPoste && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
            <button onClick={() => onChange({ vacant: false })}
              className={cn('py-1.5 text-xs font-semibold rounded-lg', !item.vacant ? 'bg-white shadow-sm text-emerald-700' : 'text-gray-500')}>
              Comblé
            </button>
            <button onClick={() => onChange({ vacant: true })}
              className={cn('py-1.5 text-xs font-semibold rounded-lg', item.vacant ? 'bg-white shadow-sm text-red-600' : 'text-gray-500')}>
              À combler
            </button>
          </div>
        )}

        {isPoste ? (
          <>
            <Field label="Rôle">
              <input value={item.title} onChange={e => onChange({ title: e.target.value })} placeholder="ex. Closer, Setter, CSM…" className={inputCls} autoFocus={!item.title} />
            </Field>
            {!item.vacant && (
              <Field label="Personne">
                <input value={item.name} onChange={e => onChange({ name: e.target.value })} placeholder="Prénom et nom" className={inputCls} />
              </Field>
            )}
          </>
        ) : (
          <>
            <Field label="Nom">
              <input value={item.name} onChange={e => onChange({ name: e.target.value })} placeholder="ex. Sales, CSM, Marketing…" className={inputCls} autoFocus={!item.name} />
            </Field>
            <Field label="Sous-titre (facultatif)">
              <input value={item.title} onChange={e => onChange({ title: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Couleur">
              <div className="flex flex-wrap gap-2">
                {COLORS.map(c => (
                  <button key={c} onClick={() => onChange({ color: c })}
                    className={cn('w-7 h-7 rounded-full transition-all', item.color === c ? 'ring-2 ring-offset-2 ring-gray-400' : 'hover:scale-110')}
                    style={{ backgroundColor: c }} />
                ))}
              </div>
            </Field>
          </>
        )}

        {isPoste && item.vacant && (
          <>
            <Field label="Urgence">
              <div className="grid grid-cols-3 gap-1.5">
                {(Object.keys(URGENCY) as Urgency[]).map(k => (
                  <button key={k} onClick={() => onChange({ urgency: k })}
                    className={cn('py-1.5 text-xs font-semibold rounded-lg border',
                      item.urgency === k ? cn(URGENCY_STYLE[k].badge, 'border-transparent') : 'border-gray-200 text-gray-500 hover:bg-gray-50')}>
                    {URGENCY[k].label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="À combler d'ici le">
              <input type="date" value={item.dueDate} onChange={e => onChange({ dueDate: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Profil recherché / notes">
              <textarea value={item.notes} onChange={e => onChange({ notes: e.target.value })} rows={3}
                placeholder="Ce qu'on cherche, où on en est dans le recrutement…" className={cn(inputCls, 'resize-none')} />
            </Field>
          </>
        )}

        <Field label={item.vacant ? 'Budget mensuel prévu ($)' : 'Coût fixe mensuel ($)'}>
          <input type="number" min="0" step="1" value={item.cost || ''} placeholder="0"
            onChange={e => onChange({ cost: parseFloat(e.target.value) || 0 })} className={inputCls} />
        </Field>

        {item.kind !== 'direction' && (
          <Field label="Relève de">
            <select value={item.parentId ?? ''} onChange={e => onChange({ parentId: e.target.value, order: Date.now() })} className={inputCls}>
              {parents.map(p => <option key={p.id} value={p.id}>{label(p)}</option>)}
            </select>
            <p className="text-[11px] text-gray-400 mt-1">Tu peux aussi glisser la carte sur une autre carte.</p>
          </Field>
        )}

        {isPoste && !item.vacant && (
          <Field label="Notes">
            <textarea value={item.notes} onChange={e => onChange({ notes: e.target.value })} rows={2} className={cn(inputCls, 'resize-none')} />
          </Field>
        )}
      </div>

      <div className="p-5 pt-3 space-y-2 border-t border-gray-100">
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => onAdd(item.id, false)}
            className="py-2 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center gap-1.5">
            <Plus size={13} /> Personne
          </button>
          <button onClick={() => onAdd(item.id, true)}
            className="py-2 text-xs font-semibold rounded-xl border-2 border-dashed border-red-300 text-red-600 hover:bg-red-50 flex items-center justify-center gap-1.5">
            <UserPlus size={13} /> Poste à combler
          </button>
        </div>
        {item.kind !== 'direction' && (confirmDel ? (
          <div className="flex gap-2">
            <button onClick={onDelete} className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl">
              Confirmer la suppression
            </button>
            <button onClick={() => setConfirmDel(false)} className="px-3 py-2 border border-gray-200 rounded-xl text-gray-500"><X size={12} /></button>
          </div>
        ) : (
          <button onClick={() => setConfirmDel(true)}
            className="w-full py-2 text-xs font-medium rounded-xl border border-red-100 text-red-500 hover:bg-red-50 flex items-center justify-center gap-1.5">
            <Trash2 size={12} /> Supprimer {childrenOf(items, item.id).length > 0 && '(les postes en dessous remontent d\'un niveau)'}
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Liste des postes à combler ─────────────────────────────────────────

function VacantList({ items, onFocus }: { items: OrgItem[]; onFocus: (id: string) => void }) {
  const byId = new Map(items.map(i => [i.id, i]))
  const vacants = items
    .filter(i => i.kind === 'poste' && i.vacant)
    .sort((a, b) => URGENCY[a.urgency].rank - URGENCY[b.urgency].rank || (a.dueDate || '9').localeCompare(b.dueDate || '9'))

  const deptOf = (i: OrgItem) => {
    let cur = i.parentId ? byId.get(i.parentId) : undefined
    while (cur && cur.kind === 'poste') cur = cur.parentId ? byId.get(cur.parentId) : undefined
    return cur?.name ?? ''
  }

  return (
    <div className="w-[300px] h-full bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100">
        <p className="text-sm font-semibold text-gray-900 flex items-center gap-2"><UserPlus size={15} className="text-red-500" /> Postes à combler</p>
        <p className="text-xs text-gray-400 mt-0.5">Clique sur un poste pour le voir dans l’organigramme.</p>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {vacants.length === 0 && (
          <p className="text-sm text-gray-400 text-center py-8 px-4">
            Aucun poste à combler. Survole une carte et clique sur <UserPlus size={12} className="inline text-red-500" /> pour en ajouter un.
          </p>
        )}
        {vacants.map(v => (
          <button key={v.id} onClick={() => onFocus(v.id)}
            className={cn('w-full text-left p-3 rounded-xl border-2 border-dashed hover:bg-gray-50 transition-colors', URGENCY_STYLE[v.urgency].border)}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-gray-900 truncate">{v.title || 'Rôle à définir'}</p>
              <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0', URGENCY_STYLE[v.urgency].badge)}>
                {URGENCY[v.urgency].label}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5 truncate">
              {deptOf(v)}{v.dueDate && ` · d'ici le ${fmtDate(v.dueDate)}`}{v.cost > 0 && ` · ${dollar(v.cost)}/mois`}
            </p>
            {v.notes && <p className="text-[11px] text-gray-400 mt-1 line-clamp-2">{v.notes}</p>}
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Vue principale ─────────────────────────────────────────────────────

type Filter = 'tout' | 'a_combler' | 'urgent'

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
  const [pending, startT]           = useTransition()
  const [focusId, setFocusId]       = useState<string | null>(null)
  const { setCenter, setViewport, fitView, getIntersectingNodes, getZoom } = useReactFlow()
  const canvasRef = useRef<HTMLDivElement>(null)

  const update = useCallback((fn: (prev: OrgItem[]) => OrgItem[]) => {
    setItems(fn)
    setDirty(true)
  }, [])

  // Avertir avant de quitter avec des changements non sauvegardés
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
      else if (fullscreen) setFullscreen(false)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [selectedId, fullscreen])

  const placed = useMemo(() => layout(items), [items])

  // Vue de départ : le haut de l'organigramme, centré, à une taille lisible
  const showTop = useCallback((duration = 0) => {
    const el = canvasRef.current
    if (!el || !placed.length) return
    const minX = Math.min(...placed.map(p => p.x))
    const maxX = Math.max(...placed.map(p => p.x)) + CARD_W
    const w = el.clientWidth
    const zoom = Math.min(1, Math.max(0.75, (w - 48) / (maxX - minX)))
    setViewport({ x: w / 2 - ((minX + maxX) / 2) * zoom, y: 32, zoom }, { duration })
  }, [placed, setViewport])

  useEffect(() => { const t = setTimeout(() => showTop(300), 60); return () => clearTimeout(t) }, [fullscreen]) // eslint-disable-line react-hooks/exhaustive-deps

  // Centrer la vue sur une carte qu'on vient d'ajouter ou de choisir dans la liste
  useEffect(() => {
    if (!focusId) return
    const p = placed.find(x => x.id === focusId)
    if (!p) return
    const t = setTimeout(() => {
      setCenter(p.x + CARD_W / 2, p.y + CARD_H / 2, { zoom: Math.max(getZoom(), 0.9), duration: 450 })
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

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q && filter === 'tout') return null
    return new Set(items.filter(i => {
      if (filter === 'a_combler' && !(i.kind === 'poste' && i.vacant)) return false
      if (filter === 'urgent' && !(i.kind === 'poste' && i.vacant && i.urgency === 'urgent')) return false
      return !q || `${i.name} ${i.title} ${i.notes}`.toLowerCase().includes(q)
    }).map(i => i.id))
  }, [items, query, filter])

  const addChild = useCallback((parentId: string, vacant: boolean) => {
    const parent = items.find(i => i.id === parentId)
    const child = blankItem({
      parentId, kind: 'poste', vacant, urgency: vacant ? 'urgent' : 'bientot',
      color: parent?.color ?? '#7c3aed',
    })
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

  const setAllCollapsed = (collapsed: boolean) =>
    update(prev => prev.map(i => (i.kind === 'departement' ? { ...i, collapsed } : { ...i, collapsed: false })))

  const focusItem = useCallback((id: string) => {
    const anc = new Set(ancestors(items, id))
    if (items.some(i => anc.has(i.id) && i.collapsed)) {
      update(prev => prev.map(i => anc.has(i.id) ? { ...i, collapsed: false } : i))
    }
    setSelectedId(id)
    setFocusId(id)
  }, [items, update])

  // Chemin survolé jusqu'à la direction
  const hoverPath = useMemo(() => (hoverId ? new Set([hoverId, ...ancestors(items, hoverId)]) : null), [items, hoverId])

  const nodes: CardNode[] = useMemo(() => {
    const byId = new Map(items.map(i => [i.id, i]))
    return placed.map(p => {
      const item = byId.get(p.id)!
      const desc = descendants(items, item.id)
      const team = items.filter(i => desc.has(i.id) && i.kind === 'poste')
      const pos  = drag?.id === p.id ? { x: drag.x, y: drag.y } : { x: p.x, y: p.y }
      return {
        id: p.id, type: 'card' as const, position: pos,
        measured: measured[p.id],
        selected: selectedId === p.id,
        draggable: item.kind !== 'direction',
        zIndex: drag?.id === p.id ? 1000 : 0,
        data: {
          item,
          color:       colorOf(items, item),
          childCount:  childrenOf(items, item.id).length,
          teamCount:   team.filter(t => !t.vacant).length,
          vacantCount: team.filter(t => t.vacant).length,
          dimmed:      matches ? !matches.has(item.id) : false,
          dropTarget:  dropId === p.id,
          onAdd:       addChild,
          onToggle:    toggle,
        },
      }
    })
  }, [placed, items, drag, selectedId, matches, dropId, addChild, toggle, measured])

  const edges: Edge[] = useMemo(() => {
    const byId = new Map(items.map(i => [i.id, i]))
    return placed.flatMap(p => {
      const item = byId.get(p.id)!
      if (!item.parentId || !byId.has(item.parentId)) return []
      const onPath = hoverPath?.has(item.id) && hoverPath.has(item.parentId)
      const color  = colorOf(items, item)
      return [{
        id: `${item.parentId}->${item.id}`,
        source: item.parentId, target: item.id,
        sourceHandle: p.stacked ? 'stack' : 'bottom',
        targetHandle: p.stacked ? 'left' : 'top',
        type: 'smoothstep',
        style: {
          stroke: onPath ? color : item.vacant ? '#fca5a5' : '#cbd5e1',
          strokeWidth: onPath ? 3 : 2,
          strokeDasharray: item.vacant ? '6 4' : undefined,
        },
      }]
    })
  }, [placed, items, hoverPath])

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

  return (
    <div className={cn('flex flex-col gap-3', fullscreen && 'fixed inset-0 z-[60] bg-gray-50 p-4')}>
      {/* Chiffres clés */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Personnes en poste" value={String(stats.people)} />
        <button onClick={() => setFilter(f => (f === 'a_combler' ? 'tout' : 'a_combler'))} className="text-left">
          <Stat
            label="Postes à combler"
            value={String(stats.vacants)}
            sub={stats.urgent > 0 ? `dont ${stats.urgent} urgent${stats.urgent > 1 ? 's' : ''}` : undefined}
            tone={stats.urgent > 0 ? 'red' : undefined}
            active={filter === 'a_combler'}
          />
        </button>
        <Stat label="Coûts fixes actuels" value={dollar(stats.costNow)} sub={`${dollar(stats.costNow * 12)} / an`} tone="green" />
        <Stat label="Budget des postes à combler" value={dollar(stats.costVacant)} sub={`Total une fois comblés : ${dollar(stats.costNow + stats.costVacant)} / mois`} />
      </div>

      {/* Barre d'outils */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Chercher une personne, un rôle…"
            className="pl-9 pr-3 py-2 w-64 text-sm bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </div>
        <div className="flex p-1 bg-white border border-gray-200 rounded-xl">
          {([['tout', 'Tout'], ['a_combler', 'À combler'], ['urgent', 'Urgents']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)}
              className={cn('px-3 py-1 text-xs font-semibold rounded-lg', filter === k ? 'bg-violet-600 text-white' : 'text-gray-500 hover:text-gray-800')}>
              {l}
            </button>
          ))}
        </div>
        <button onClick={() => setAllCollapsed(false)} className="px-3 py-2 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50">Tout déplier</button>
        <button onClick={() => setAllCollapsed(true)} className="px-3 py-2 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50">Replier les départements</button>

        <div className="ml-auto flex items-center gap-2">
          {error && <span className="text-xs text-red-600 flex items-center gap-1"><AlertTriangle size={12} /> {error}</span>}
          {dirty && !pending && <span className="text-xs text-amber-600">Modifications non sauvegardées</span>}
          <button onClick={addDepartment}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-violet-700 bg-white border border-violet-200 rounded-xl hover:bg-violet-50">
            <Plus size={13} /> Département
          </button>
          <button onClick={() => setFullscreen(f => !f)} title={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            className="p-2 text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50">
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button onClick={handleSave} disabled={pending || !dirty}
            className={cn('flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all',
              saved ? 'bg-green-600 text-white' : 'bg-violet-600 hover:bg-violet-700 text-white',
              (pending || !dirty) && !saved && 'opacity-50 cursor-not-allowed')}>
            {saved ? <><Check size={13} /> Sauvegardé</> : pending ? 'Sauvegarde…' : 'Sauvegarder'}
          </button>
        </div>
      </div>

      {/* Organigramme + panneau */}
      <div className={cn('flex gap-3', fullscreen ? 'flex-1 min-h-0' : 'h-[calc(100vh-300px)] min-h-[680px]')}>
        <div ref={canvasRef} className="flex-1 rounded-2xl border border-gray-200 overflow-hidden bg-gray-50">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={(_, n) => setSelectedId(prev => (prev === n.id ? null : n.id))}
            onNodeMouseEnter={(_, n) => setHoverId(n.id)}
            onNodeMouseLeave={() => setHoverId(null)}
            onPaneClick={() => setSelectedId(null)}
            nodesConnectable={false}
            deleteKeyCode={null}
            onInit={() => showTop()}
            minZoom={0.2}
            maxZoom={1.8}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#e2e8f0" gap={28} />
            <Controls showInteractive={false} showFitView={false}>
              <ControlButton onClick={() => showTop(300)} title="Revenir en haut"><Home size={14} /></ControlButton>
              <ControlButton onClick={() => fitView({ padding: 0.1, duration: 300 })} title="Voir tout l’organigramme"><Maximize size={14} /></ControlButton>
            </Controls>
            <MiniMap pannable zoomable nodeColor={n => ((n.data as CardData).item.vacant ? '#fca5a5' : (n.data as CardData).color)} style={{ width: 150, height: 100 }} className="!rounded-xl !border !border-gray-200" />
          </ReactFlow>
        </div>
        <div className="shrink-0 h-full">
          {selected ? (
            <EditPanel
              key={selected.id}
              item={selected}
              items={items}
              onChange={patch => update(prev => prev.map(i => i.id === selected.id ? { ...i, ...patch } : i))}
              onAdd={addChild}
              onDelete={() => handleDelete(selected.id)}
              onClose={() => setSelectedId(null)}
            />
          ) : (
            <VacantList items={items} onFocus={focusItem} />
          )}
        </div>
      </div>

      <p className="text-[11px] text-gray-400">
        Clique sur une carte pour la modifier · Survole une carte pour ajouter une personne <Plus size={10} className="inline" /> ou un poste à combler <UserPlus size={10} className="inline" /> · Glisse une carte sur une autre pour changer à qui elle se rapporte · Échap pour fermer
      </p>
    </div>
  )
}

function Stat({ label, value, sub, tone, active }: { label: string; value: string; sub?: string; tone?: 'red' | 'green'; active?: boolean }) {
  return (
    <div className={cn('bg-white rounded-2xl border px-4 py-3 h-full', active ? 'border-violet-400 ring-2 ring-violet-200' : 'border-gray-200')}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">{label}</p>
      <p className={cn('text-2xl font-bold mt-0.5', tone === 'red' ? 'text-red-600' : tone === 'green' ? 'text-emerald-600' : 'text-gray-900')}>{value}</p>
      {sub && <p className={cn('text-xs mt-0.5', tone === 'red' ? 'text-red-500 font-medium' : 'text-gray-500')}>{sub}</p>}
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

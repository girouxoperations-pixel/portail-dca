// Modèle de l'organigramme (v2) : un arbre de départements et de postes,
// placé automatiquement. Les anciennes données (canvas libre) sont migrées.

export type NodeKind = 'direction' | 'departement' | 'poste'
export type Urgency  = 'urgent' | 'bientot' | 'plus_tard'

export interface OrgItem {
  id:        string
  parentId:  string | null
  kind:      NodeKind
  /** Département : son nom. Poste : la personne (vide si à combler). */
  name:      string
  /** Poste : le rôle (Closer, Setter, CSM…). Département : sous-titre facultatif. */
  title:     string
  color:     string
  cost:      number
  vacant:    boolean
  urgency:   Urgency
  dueDate:   string
  notes:     string
  collapsed: boolean
  order:     number
}

export interface OrgData { version: 2; items: OrgItem[] }

export const COLORS = [
  '#7c3aed', '#2563eb', '#059669', '#d97706',
  '#db2777', '#dc2626', '#0891b2', '#4b5563',
]

export const URGENCY: Record<Urgency, { label: string; rank: number }> = {
  urgent:    { label: 'Urgent',    rank: 0 },
  bientot:   { label: 'Bientôt',   rank: 1 },
  plus_tard: { label: 'Plus tard', rank: 2 },
}

export function genId() { return Math.random().toString(36).slice(2, 10) }

export function blankItem(patch: Partial<OrgItem> & Pick<OrgItem, 'parentId' | 'kind'>): OrgItem {
  return {
    id: genId(), name: '', title: '', color: '#7c3aed', cost: 0, vacant: false,
    urgency: 'bientot', dueDate: '', notes: '', collapsed: false, order: Date.now(),
    ...patch,
  }
}

// ── Migration ──────────────────────────────────────────────────────────

interface V1Node { id: string; data: { name?: string; title?: string; color?: string; cost?: number; important?: boolean }; position?: { x: number; y: number } }
interface V1Edge { source: string; target: string }
interface V0Node { id: string; name: string; title: string; color: string; children: V0Node[] }

function fromV0(root: V0Node): OrgItem[] {
  const out: OrgItem[] = []
  const walk = (n: V0Node, parentId: string | null, order: number) => {
    out.push(blankItem({
      id: n.id, parentId, order, name: n.name, title: n.title, color: n.color,
      kind: parentId === null ? 'direction' : n.children.length ? 'departement' : 'poste',
    }))
    n.children.forEach((c, i) => walk(c, n.id, i))
  }
  walk(root, null, 0)
  return out
}

/** v1 : nœuds libres + flèches dans n'importe quel sens. On reconstruit l'arbre depuis la racine. */
function fromV1(nodes: V1Node[], edges: V1Edge[]): OrgItem[] {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const adj  = new Map<string, string[]>()
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue
    adj.set(e.source, [...(adj.get(e.source) ?? []), e.target])
    adj.set(e.target, [...(adj.get(e.target) ?? []), e.source])
  }
  const rootId = byId.has('root') ? 'root' : nodes[0]?.id
  const parent = new Map<string, string | null>()
  if (rootId) {
    parent.set(rootId, null)
    const queue = [rootId]
    while (queue.length) {
      const cur = queue.shift()!
      for (const nb of adj.get(cur) ?? []) {
        if (parent.has(nb)) continue
        parent.set(nb, cur)
        queue.push(nb)
      }
    }
  }
  const items = nodes.map(n => {
    const d = n.data ?? {}
    const pid = parent.has(n.id) ? parent.get(n.id)! : (rootId && n.id !== rootId ? rootId : null)
    // Ancien format : un département n'avait pas de titre (SALES, CSM, Closing…)
    const isDept = n.id !== rootId && !d.title?.trim()
    return blankItem({
      id: n.id, parentId: pid,
      kind: n.id === rootId ? 'direction' : isDept ? 'departement' : 'poste',
      name: d.name ?? '', title: d.title ?? '', color: d.color ?? '#7c3aed', cost: d.cost ?? 0,
      order: n.position?.x ?? 0,
    })
  })
  // Dans l'ancien format presque tout était violet : on donne une couleur
  // différente à chaque département principal, et ses sous-départements la reprennent.
  const top = items.filter(i => i.kind === 'departement' && i.parentId === rootId).sort((a, b) => a.order - b.order)
  top.forEach((d, idx) => { d.color = COLORS[idx % COLORS.length] })
  const itemById = new Map(items.map(i => [i.id, i]))
  for (const i of items) {
    if (i.kind !== 'departement' || i.parentId === rootId) continue
    let cur = i.parentId ? itemById.get(i.parentId) : undefined
    while (cur && cur.parentId !== rootId) cur = cur.parentId ? itemById.get(cur.parentId) : undefined
    if (cur && cur.kind === 'departement') i.color = cur.color
  }
  return items
}

export function parseOrgData(raw: unknown): OrgItem[] {
  const r = raw as Record<string, unknown> | null
  if (r && r.version === 2 && Array.isArray(r.items)) {
    return (r.items as OrgItem[]).map(i => ({ ...blankItem({ parentId: null, kind: 'poste' }), ...i }))
  }
  if (r && Array.isArray(r.nodes) && Array.isArray(r.edges)) return fromV1(r.nodes as V1Node[], r.edges as V1Edge[])
  if (r && 'children' in r) return fromV0(r as unknown as V0Node)
  return [blankItem({ id: 'root', parentId: null, kind: 'direction', name: 'She Closes', title: 'Direction' })]
}

// ── Arbre ──────────────────────────────────────────────────────────────

export function childrenOf(items: OrgItem[], id: string | null): OrgItem[] {
  return items.filter(i => i.parentId === id).sort((a, b) => a.order - b.order)
}

export function descendants(items: OrgItem[], id: string): Set<string> {
  const out = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const cur = stack.pop()!
    for (const c of items) if (c.parentId === cur && !out.has(c.id)) { out.add(c.id); stack.push(c.id) }
  }
  return out
}

/** Couleur héritée : celle du département le plus proche (ou de l'élément lui-même). */
export function colorOf(items: OrgItem[], item: OrgItem): string {
  let cur: OrgItem | undefined = item
  const byId = new Map(items.map(i => [i.id, i]))
  while (cur) {
    if (cur.kind !== 'poste') return cur.color
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  }
  return item.color
}

export function ancestors(items: OrgItem[], id: string): string[] {
  const byId = new Map(items.map(i => [i.id, i]))
  const out: string[] = []
  let cur = byId.get(id)
  while (cur?.parentId) { out.push(cur.parentId); cur = byId.get(cur.parentId) }
  return out
}

// ── Placement automatique ──────────────────────────────────────────────

export const CARD_W   = 240
export const CARD_H   = 104
export const DEPT_H   = 88
export const GAP_X    = 40
export const GAP_Y    = 60
export const STACK_GAP = 10
/** Hauteur d'une carte empilée (équipe en colonne) : plus compacte */
export const STACK_H = 64
export const STACK_INDENT = 28

export interface Placed { id: string; x: number; y: number; stacked: boolean }

/**
 * Arbre de haut en bas. Quand tous les enfants d'un nœud sont des feuilles
 * (et qu'il y en a plus de 2), on les empile en colonne sous le parent :
 * l'arbre reste lisible au lieu de devenir très large.
 */
export function layout(items: OrgItem[]): Placed[] {
  const hidden = new Set<string>()
  for (const i of items) if (i.collapsed) descendants(items, i.id).forEach(d => hidden.add(d))
  const visible = items.filter(i => !hidden.has(i.id))
  const kids = (id: string) => childrenOf(visible, id)
  const h = (i: OrgItem) => (i.kind === 'poste' ? CARD_H : DEPT_H)
  const isStack = (id: string) => {
    const k = kids(id)
    return k.length > 2 && k.every(c => kids(c.id).length === 0)
  }
  const widthMemo = new Map<string, number>()
  const width = (id: string): number => {
    if (widthMemo.has(id)) return widthMemo.get(id)!
    const k = kids(id)
    let w = CARD_W
    if (k.length) {
      w = isStack(id)
        ? CARD_W + STACK_INDENT
        : Math.max(CARD_W, k.reduce((s, c) => s + width(c.id), 0) + GAP_X * (k.length - 1))
    }
    widthMemo.set(id, w)
    return w
  }

  const out: Placed[] = []
  const place = (item: OrgItem, left: number, y: number, stacked: boolean) => {
    const w = width(item.id)
    const x = stacked ? left : left + (w - CARD_W) / 2
    out.push({ id: item.id, x, y, stacked })
    const k = kids(item.id)
    if (!k.length) return
    const childY = y + h(item) + GAP_Y
    if (isStack(item.id)) {
      let cy = childY
      for (const c of k) { place(c, x + STACK_INDENT, cy, true); cy += STACK_H + STACK_GAP }
      return
    }
    let cx = left + (w - (k.reduce((s, c) => s + width(c.id), 0) + GAP_X * (k.length - 1))) / 2
    for (const c of k) { place(c, cx, childY, false); cx += width(c.id) + GAP_X }
  }

  let left = 0
  for (const r of childrenOf(visible, null)) { place(r, left, 0, false); left += width(r.id) + GAP_X * 2 }
  return out
}

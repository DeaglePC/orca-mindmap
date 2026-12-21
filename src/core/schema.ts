export type MindMapThemeId =
  | 'orca-adaptive'
  | 'executive-minimal'
  | 'tech-blueprint'
  | 'editorial-paper'
  | 'neon-dark'

export type MindMapLayoutId = 'balanced' | 'logical-right' | 'org-down'

export interface MindMapAiMeta {
  source?: 'human' | 'ai'
  lastAction?: string
  updatedAt?: string
  confidence?: number
}

export interface MindMapNode {
  id: string
  text: string
  note?: string
  icon?: string
  tags?: string[]
  color?: string
  collapsed?: boolean
  aiMeta?: MindMapAiMeta
  children: MindMapNode[]
}

export interface MindMapDocument {
  schemaVersion: 1
  title: string
  theme: MindMapThemeId
  layout: MindMapLayoutId
  updatedAt: string
  root: MindMapNode
}

export const VALID_THEMES: readonly MindMapThemeId[] = [
  'orca-adaptive',
  'executive-minimal',
  'tech-blueprint',
  'editorial-paper',
  'neon-dark'
] as const

export const VALID_LAYOUTS: readonly MindMapLayoutId[] = [
  'balanced',
  'logical-right',
  'org-down'
] as const

export function isThemeId(value: unknown): value is MindMapThemeId {
  return typeof value === 'string' && (VALID_THEMES as readonly string[]).includes(value)
}

export function isLayoutId(value: unknown): value is MindMapLayoutId {
  return typeof value === 'string' && (VALID_LAYOUTS as readonly string[]).includes(value)
}

let idCounter = 0

export function createNodeId(prefix = 'n'): string {
  idCounter = (idCounter + 1) % 100000
  const timePart = Date.now().toString(36)
  const randPart = Math.floor(Math.random() * 0xffff)
    .toString(36)
    .padStart(3, '0')
  return `${prefix}-${timePart}-${randPart}-${idCounter.toString(36)}`
}

export function createDefaultDocument(
  title = 'Untitled Mind Map',
  theme: MindMapThemeId = 'orca-adaptive',
  layout: MindMapLayoutId = 'balanced'
): MindMapDocument {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    title,
    theme,
    layout,
    updatedAt: now,
    root: {
      id: 'root',
      text: title,
      icon: '✨',
      children: [
        {
          id: 'n-goals',
          text: 'Core Goals',
          color: '#3b82f6',
          icon: '🎯',
          children: [
            { id: 'n-goals-1', text: 'Define key outcome', children: [] },
            { id: 'n-goals-2', text: 'Identify success metrics', children: [] }
          ]
        },
        {
          id: 'n-plan',
          text: 'Action Plan',
          color: '#10b981',
          icon: '🚀',
          children: [{ id: 'n-plan-1', text: 'Next concrete step', children: [] }]
        },
        {
          id: 'n-risks',
          text: 'Open Questions',
          color: '#f59e0b',
          icon: '💡',
          children: [{ id: 'n-risks-1', text: 'Key assumption to validate', children: [] }]
        }
      ]
    }
  }
}

export function cloneNode(node: MindMapNode): MindMapNode {
  const copy: MindMapNode = {
    id: node.id,
    text: node.text,
    children: node.children.map(cloneNode)
  }
  if (node.note !== undefined) copy.note = node.note
  if (node.icon !== undefined) copy.icon = node.icon
  if (node.tags !== undefined) copy.tags = [...node.tags]
  if (node.color !== undefined) copy.color = node.color
  if (node.collapsed !== undefined) copy.collapsed = node.collapsed
  if (node.aiMeta !== undefined) copy.aiMeta = { ...node.aiMeta }
  return copy
}

export function cloneDocument(doc: MindMapDocument): MindMapDocument {
  return {
    schemaVersion: 1,
    title: doc.title,
    theme: doc.theme,
    layout: doc.layout,
    updatedAt: doc.updatedAt,
    root: cloneNode(doc.root)
  }
}

function normalizeNode(raw: unknown, seenIds: Set<string>, isRoot: boolean): MindMapNode {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  let id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : isRoot ? 'root' : createNodeId()
  if (seenIds.has(id)) {
    id = createNodeId()
  }
  seenIds.add(id)

  const text =
    typeof obj.text === 'string' && obj.text.length > 0
      ? obj.text
      : isRoot
        ? 'Central Topic'
        : 'New Topic'

  const rawChildren = Array.isArray(obj.children) ? obj.children : []
  const children = rawChildren.map((child) => normalizeNode(child, seenIds, false))

  const node: MindMapNode = { id, text, children }
  if (typeof obj.note === 'string' && obj.note.trim().length > 0) {
    node.note = obj.note
  }
  if (typeof obj.icon === 'string' && obj.icon.trim().length > 0) {
    node.icon = obj.icon.trim()
  }
  if (Array.isArray(obj.tags)) {
    const cleanTags = obj.tags
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim())
    if (cleanTags.length > 0) {
      node.tags = Array.from(new Set(cleanTags))
    }
  }
  if (typeof obj.color === 'string' && obj.color.trim().length > 0) {
    node.color = obj.color.trim()
  }
  if (obj.collapsed === true) {
    node.collapsed = true
  }
  if (obj.aiMeta && typeof obj.aiMeta === 'object') {
    const rawMeta = obj.aiMeta as Record<string, unknown>
    const aiMeta: MindMapAiMeta = {}
    if (rawMeta.source === 'human' || rawMeta.source === 'ai') aiMeta.source = rawMeta.source
    if (typeof rawMeta.lastAction === 'string') aiMeta.lastAction = rawMeta.lastAction
    if (typeof rawMeta.updatedAt === 'string') aiMeta.updatedAt = rawMeta.updatedAt
    if (typeof rawMeta.confidence === 'number') aiMeta.confidence = rawMeta.confidence
    if (Object.keys(aiMeta).length > 0) node.aiMeta = aiMeta
  }
  return node
}

export function normalizeDocument(raw: unknown): MindMapDocument {
  if (!raw || typeof raw !== 'object') {
    return createDefaultDocument()
  }
  const obj = raw as Record<string, unknown>
  const seenIds = new Set<string>()
  const root = normalizeNode(obj.root, seenIds, true)
  const title =
    typeof obj.title === 'string' && obj.title.trim().length > 0 ? obj.title.trim() : root.text
  const theme = isThemeId(obj.theme) ? obj.theme : 'orca-adaptive'
  const layout = isLayoutId(obj.layout) ? obj.layout : 'balanced'
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim().length > 0
      ? obj.updatedAt
      : new Date().toISOString()

  return {
    schemaVersion: 1,
    title,
    theme,
    layout,
    updatedAt,
    root
  }
}

export function parseMindMapText(text: string): MindMapDocument {
  const trimmed = text.trim()
  if (!trimmed) {
    return createDefaultDocument()
  }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    return normalizeDocument(parsed)
  } catch {
    return createDefaultDocument()
  }
}

export function serializeMindMap(doc: MindMapDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`
}

export interface NodeLocation {
  node: MindMapNode
  parent: MindMapNode | null
  index: number
  depth: number
}

export function findNodeLocation(root: MindMapNode, targetId: string): NodeLocation | null {
  if (root.id === targetId) {
    return { node: root, parent: null, index: 0, depth: 0 }
  }
  const stack: Array<{ parent: MindMapNode; depth: number }> = [{ parent: root, depth: 1 }]
  while (stack.length > 0) {
    const current = stack.pop()!
    for (let i = 0; i < current.parent.children.length; i++) {
      const child = current.parent.children[i]
      if (child.id === targetId) {
        return { node: child, parent: current.parent, index: i, depth: current.depth }
      }
      if (child.children.length > 0) {
        stack.push({ parent: child, depth: current.depth + 1 })
      }
    }
  }
  return null
}

export function findNodeById(root: MindMapNode, targetId: string): MindMapNode | null {
  return findNodeLocation(root, targetId)?.node ?? null
}

export function isDescendant(root: MindMapNode, ancestorId: string, candidateId: string): boolean {
  const ancestor = findNodeById(root, ancestorId)
  if (!ancestor) return false
  return findNodeById(ancestor, candidateId) !== null
}

export function countDescendants(node: MindMapNode): number {
  let total = 0
  for (const child of node.children) {
    total += 1 + countDescendants(child)
  }
  return total
}

export function countNodes(root: MindMapNode): number {
  return 1 + countDescendants(root)
}

export function collectAllNodes(root: MindMapNode): MindMapNode[] {
  const out: MindMapNode[] = []
  const visit = (node: MindMapNode): void => {
    out.push(node)
    for (const child of node.children) visit(child)
  }
  visit(root)
  return out
}

export function touchDocument(doc: MindMapDocument): MindMapDocument {
  return {
    ...doc,
    title: doc.root.text || doc.title,
    updatedAt: new Date().toISOString()
  }
}

export function addChildNode(
  doc: MindMapDocument,
  parentId: string,
  text = 'New Idea',
  init?: Partial<Omit<MindMapNode, 'id' | 'text' | 'children'>>
): { doc: MindMapDocument; newNodeId: string } | null {
  const next = cloneDocument(doc)
  const loc = findNodeLocation(next.root, parentId)
  if (!loc) return null
  loc.node.collapsed = undefined
  const newNodeId = createNodeId()
  const child: MindMapNode = {
    id: newNodeId,
    text,
    ...init,
    children: []
  }
  loc.node.children.push(child)
  return { doc: touchDocument(next), newNodeId }
}

export function addSiblingNode(
  doc: MindMapDocument,
  nodeId: string,
  text = 'New Idea'
): { doc: MindMapDocument; newNodeId: string } | null {
  const next = cloneDocument(doc)
  const loc = findNodeLocation(next.root, nodeId)
  if (!loc) return null
  if (!loc.parent) {
    return addChildNode(doc, next.root.id, text)
  }
  const newNodeId = createNodeId()
  const sibling: MindMapNode = { id: newNodeId, text, children: [] }
  loc.parent.children.splice(loc.index + 1, 0, sibling)
  return { doc: touchDocument(next), newNodeId }
}

export function updateNodeFields(
  doc: MindMapDocument,
  nodeId: string,
  patch: Partial<Omit<MindMapNode, 'id' | 'children'>>
): MindMapDocument | null {
  const next = cloneDocument(doc)
  const node = findNodeById(next.root, nodeId)
  if (!node) return null

  if (patch.text !== undefined) node.text = patch.text
  if ('note' in patch) {
    if (patch.note && patch.note.trim().length > 0) node.note = patch.note
    else delete node.note
  }
  if ('icon' in patch) {
    if (patch.icon && patch.icon.trim().length > 0) node.icon = patch.icon.trim()
    else delete node.icon
  }
  if ('tags' in patch) {
    const clean = (patch.tags ?? []).map((t) => t.trim()).filter(Boolean)
    if (clean.length > 0) node.tags = Array.from(new Set(clean))
    else delete node.tags
  }
  if ('color' in patch) {
    if (patch.color && patch.color.trim().length > 0) node.color = patch.color.trim()
    else delete node.color
  }
  if ('collapsed' in patch) {
    if (patch.collapsed) node.collapsed = true
    else delete node.collapsed
  }
  if ('aiMeta' in patch) {
    if (patch.aiMeta) node.aiMeta = { ...patch.aiMeta }
    else delete node.aiMeta
  }

  return touchDocument(next)
}

export function deleteNodeById(
  doc: MindMapDocument,
  nodeId: string
): { doc: MindMapDocument; nextSelectedId: string } | null {
  if (doc.root.id === nodeId) return null
  const next = cloneDocument(doc)
  const loc = findNodeLocation(next.root, nodeId)
  if (!loc || !loc.parent) return null
  loc.parent.children.splice(loc.index, 1)
  const nextSelectedId =
    loc.parent.children[loc.index]?.id ??
    loc.parent.children[loc.index - 1]?.id ??
    loc.parent.id
  return { doc: touchDocument(next), nextSelectedId }
}

export function toggleCollapseNode(doc: MindMapDocument, nodeId: string): MindMapDocument | null {
  const next = cloneDocument(doc)
  const node = findNodeById(next.root, nodeId)
  if (!node || node.children.length === 0) return null
  if (node.collapsed) delete node.collapsed
  else node.collapsed = true
  return touchDocument(next)
}

export function reparentNode(
  doc: MindMapDocument,
  sourceId: string,
  targetId: string,
  position: 'inside' | 'before' | 'after' = 'inside'
): MindMapDocument | null {
  if (sourceId === targetId || sourceId === doc.root.id) return null
  if (isDescendant(doc.root, sourceId, targetId)) return null

  const next = cloneDocument(doc)
  const srcLoc = findNodeLocation(next.root, sourceId)
  const tgtLoc = findNodeLocation(next.root, targetId)
  if (!srcLoc || !srcLoc.parent || !tgtLoc) return null

  // Remove from old parent
  const [moved] = srcLoc.parent.children.splice(srcLoc.index, 1)

  if (position === 'inside' || !tgtLoc.parent) {
    const newParent = findNodeById(next.root, targetId)
    if (!newParent) return null
    delete newParent.collapsed
    newParent.children.push(moved)
  } else {
    const refreshedTarget = findNodeLocation(next.root, targetId)
    if (!refreshedTarget || !refreshedTarget.parent) return null
    const insertAt = position === 'before' ? refreshedTarget.index : refreshedTarget.index + 1
    refreshedTarget.parent.children.splice(insertAt, 0, moved)
  }

  return touchDocument(next)
}

export function reorderSiblingNode(
  doc: MindMapDocument,
  nodeId: string,
  direction: 'up' | 'down'
): MindMapDocument | null {
  const next = cloneDocument(doc)
  const loc = findNodeLocation(next.root, nodeId)
  if (!loc || !loc.parent) return null
  const swapIndex = direction === 'up' ? loc.index - 1 : loc.index + 1
  if (swapIndex < 0 || swapIndex >= loc.parent.children.length) return null
  const siblings = loc.parent.children
  const tmp = siblings[loc.index]
  siblings[loc.index] = siblings[swapIndex]
  siblings[swapIndex] = tmp
  return touchDocument(next)
}

export function searchNodes(root: MindMapNode, query: string): Set<string> {
  const q = query.trim().toLowerCase()
  const matches = new Set<string>()
  if (!q) return matches
  for (const node of collectAllNodes(root)) {
    const hay = [node.text, node.note ?? '', ...(node.tags ?? [])].join(' ').toLowerCase()
    if (hay.includes(q)) {
      matches.add(node.id)
    }
  }
  return matches
}

/**
 * Diff two mind map documents to find nodes added or modified by an external edit
 * (such as an Orca AI agent editing the .mindmap.json file).
 */
export function diffMindMaps(prev: MindMapDocument, next: MindMapDocument): Set<string> {
  const prevMap = new Map<string, MindMapNode>()
  for (const n of collectAllNodes(prev.root)) {
    prevMap.set(n.id, n)
  }
  const changed = new Set<string>()
  for (const n of collectAllNodes(next.root)) {
    const old = prevMap.get(n.id)
    if (!old) {
      changed.add(n.id)
      continue
    }
    const tagsEqual =
      (old.tags?.length ?? 0) === (n.tags?.length ?? 0) &&
      (old.tags ?? []).every((t, i) => t === n.tags?.[i])
    if (
      old.text !== n.text ||
      old.note !== n.note ||
      old.icon !== n.icon ||
      old.color !== n.color ||
      !tagsEqual
    ) {
      changed.add(n.id)
    }
  }
  return changed
}

function nodeContentFingerprint(node: MindMapNode): string {
  return JSON.stringify({
    text: node.text,
    note: node.note ?? null,
    icon: node.icon ?? null,
    tags: node.tags ?? null,
    color: node.color ?? null,
    collapsed: node.collapsed ?? false
  })
}

function indexById(root: MindMapNode): Map<string, MindMapNode> {
  const map = new Map<string, MindMapNode>()
  for (const n of collectAllNodes(root)) {
    map.set(n.id, n)
  }
  return map
}

function mergeNodeScalar(
  baseNode: MindMapNode | undefined,
  outsideNode: MindMapNode,
  mineNode: MindMapNode
): Omit<MindMapNode, 'children'> {
  const pick = <K extends keyof Omit<MindMapNode, 'id' | 'children'>>(
    key: K
  ): MindMapNode[K] => {
    const bVal = baseNode ? JSON.stringify(baseNode[key] ?? null) : null
    const oVal = JSON.stringify(outsideNode[key] ?? null)
    const mVal = JSON.stringify(mineNode[key] ?? null)
    if (oVal === mVal) return outsideNode[key]
    if (bVal !== null && mVal === bVal) return outsideNode[key]
    if (bVal !== null && oVal === bVal) return mineNode[key]
    // Both changed the same field: prefer local user's active edit on text/collapsed, outside on AI style metadata
    return key === 'text' || key === 'collapsed' ? mineNode[key] : outsideNode[key]
  }

  const merged: Omit<MindMapNode, 'children'> = {
    id: outsideNode.id,
    text: pick('text')
  }
  const note = pick('note')
  const icon = pick('icon')
  const tags = pick('tags')
  const color = pick('color')
  const collapsed = pick('collapsed')
  const aiMeta = pick('aiMeta')

  if (note !== undefined) merged.note = note
  if (icon !== undefined) merged.icon = icon
  if (tags !== undefined) merged.tags = [...tags]
  if (color !== undefined) merged.color = color
  if (collapsed !== undefined) merged.collapsed = collapsed
  if (aiMeta !== undefined) merged.aiMeta = { ...aiMeta }
  return merged
}

/**
 * 3-way structural merge by stable node `id` (never by array position).
 * Used by `orca.document.session({ merge })` so human canvas edits and
 * concurrent Orca AI agent writes combine cleanly without losing either side.
 */
export function mergeMindMaps(
  base: MindMapDocument,
  outside: MindMapDocument,
  mine: MindMapDocument
): MindMapDocument {
  const baseIdx = indexById(base.root)
  const outsideIdx = indexById(outside.root)
  const mineIdx = indexById(mine.root)

  const emitted = new Set<string>()

  const mergeSubtree = (
    bNode: MindMapNode | undefined,
    oNode: MindMapNode | undefined,
    mNode: MindMapNode | undefined
  ): MindMapNode | null => {
    const id = oNode?.id ?? mNode?.id ?? bNode?.id
    if (!id || emitted.has(id)) return null

    // Deleted in outside while unchanged in mine -> stay deleted
    if (!oNode && mNode) {
      if (bNode && nodeContentFingerprint(bNode) === nodeContentFingerprint(mNode)) {
        return null
      }
      emitted.add(id)
      return cloneNode(mNode)
    }

    // Deleted in mine while unchanged in outside -> stay deleted
    if (!mNode && oNode) {
      if (bNode && nodeContentFingerprint(bNode) === nodeContentFingerprint(oNode)) {
        return null
      }
      emitted.add(id)
      return cloneNode(oNode)
    }

    if (!oNode || !mNode) return null

    emitted.add(id)
    const scalar = mergeNodeScalar(bNode, oNode, mNode)

    // Merge children by stable id: keep outside ordering first, then append mine-only additions
    const childOrder: string[] = []
    const seen = new Set<string>()
    for (const c of oNode.children) {
      if (!seen.has(c.id)) {
        seen.add(c.id)
        childOrder.push(c.id)
      }
    }
    for (const c of mNode.children) {
      if (!seen.has(c.id)) {
        seen.add(c.id)
        childOrder.push(c.id)
      }
    }

    const mergedChildren: MindMapNode[] = []
    for (const cid of childOrder) {
      const mergedChild = mergeSubtree(baseIdx.get(cid), outsideIdx.get(cid), mineIdx.get(cid))
      if (mergedChild) mergedChildren.push(mergedChild)
    }

    return { ...scalar, children: mergedChildren }
  }

  const root = mergeSubtree(base.root, outside.root, mine.root) ?? cloneNode(outside.root)

  const pickMeta = <K extends 'theme' | 'layout' | 'title'>(key: K): MindMapDocument[K] => {
    if (outside[key] === mine[key]) return outside[key]
    if (mine[key] === base[key]) return outside[key]
    if (outside[key] === base[key]) return mine[key]
    return outside[key]
  }

  return {
    schemaVersion: 1,
    title: pickMeta('title'),
    theme: pickMeta('theme'),
    layout: pickMeta('layout'),
    updatedAt: new Date().toISOString(),
    root
  }
}

/**
 * In-editor Undo/Redo history stack (Orca keeps no undo history for custom editors).
 */
export class MindMapHistory {
  private past: MindMapDocument[] = []
  private future: MindMapDocument[] = []
  private current: MindMapDocument
  private readonly maxEntries: number

  constructor(initial: MindMapDocument, maxEntries = 100) {
    this.current = cloneDocument(initial)
    this.maxEntries = maxEntries
  }

  get value(): MindMapDocument {
    return this.current
  }

  get canUndo(): boolean {
    return this.past.length > 0
  }

  get canRedo(): boolean {
    return this.future.length > 0
  }

  push(next: MindMapDocument): void {
    this.past.push(cloneDocument(this.current))
    if (this.past.length > this.maxEntries) {
      this.past.shift()
    }
    this.current = cloneDocument(next)
    this.future = []
  }

  /** Replace current state due to an external write while keeping it undoable. */
  pushExternal(next: MindMapDocument): void {
    if (serializeMindMap(next) === serializeMindMap(this.current)) return
    this.push(next)
  }

  undo(): MindMapDocument | null {
    const prev = this.past.pop()
    if (!prev) return null
    this.future.push(cloneDocument(this.current))
    this.current = prev
    return cloneDocument(this.current)
  }

  redo(): MindMapDocument | null {
    const next = this.future.pop()
    if (!next) return null
    this.past.push(cloneDocument(this.current))
    this.current = next
    return cloneDocument(this.current)
  }
}

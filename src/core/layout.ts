import { countDescendants, type MindMapDocument, type MindMapLayoutId, type MindMapNode } from './schema.ts'
import { resolveThemePalette } from './themes.ts'

export type BranchSide = 'center' | 'left' | 'right' | 'down'

export interface LayoutNode {
  id: string
  node: MindMapNode
  parentId: string | null
  depth: number
  side: BranchSide
  x: number
  y: number
  width: number
  height: number
  lines: string[]
  fontSize: number
  branchColor: string
  hiddenCount: number
}

export interface LayoutEdge {
  id: string
  fromId: string
  toId: string
  color: string
  strokeWidth: number
  path: string
}

export interface LayoutBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export interface LayoutResult {
  layout: MindMapLayoutId
  nodes: LayoutNode[]
  nodeMap: Map<string, LayoutNode>
  edges: LayoutEdge[]
  bounds: LayoutBounds
}

const H_GAP = 56
const V_GAP = 18
const ORG_H_GAP = 26
const ORG_V_GAP = 54
const MAX_NODE_WIDTH = 276
const MIN_NODE_WIDTH = 92

/**
 * Estimates visual pixel width of mixed CJK, Latin, digit, and emoji strings
 * without relying on DOM canvas measurement (works identically in Node & browser).
 */
export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0x1f300) {
      // Emoji
      width += fontSize * 1.15
    } else if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      // CJK & fullwidth punctuation
      width += fontSize * 1.02
    } else if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '1' || ch === '.' || ch === ',') {
      width += fontSize * 0.36
    } else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W') {
      width += fontSize * 0.82
    } else if (ch === ' ') {
      width += fontSize * 0.32
    } else if (code >= 65 && code <= 90) {
      width += fontSize * 0.68
    } else {
      width += fontSize * 0.57
    }
  }
  return width
}

export function wrapNodeText(text: string, fontSize: number, maxContentWidth: number): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim() || 'Untitled'
  const paragraphs = clean.split('\n')
  const lines: string[] = []

  for (const para of paragraphs) {
    if (!para) {
      lines.push('')
      continue
    }
    if (estimateTextWidth(para, fontSize) <= maxContentWidth) {
      lines.push(para)
      continue
    }

    // Break nicely across spaces and CJK character boundaries
    let current = ''
    for (const ch of para) {
      const candidate = current + ch
      if (estimateTextWidth(candidate, fontSize) > maxContentWidth && current.length > 0) {
        // Try breaking on last space for Latin phrases
        const lastSpace = current.lastIndexOf(' ')
        if (lastSpace > current.length * 0.45) {
          lines.push(current.slice(0, lastSpace).trimEnd())
          current = current.slice(lastSpace + 1) + ch
        } else {
          lines.push(current.trimEnd())
          current = ch === ' ' ? '' : ch
        }
      } else {
        current = candidate
      }
    }
    if (current.length > 0) {
      lines.push(current.trimEnd())
    }
  }

  return lines.length > 0 ? lines : ['Untitled']
}

interface MeasuredNode {
  node: MindMapNode
  depth: number
  width: number
  height: number
  lines: string[]
  fontSize: number
  branchColor: string
  hiddenCount: number
  visibleChildren: MeasuredNode[]
  subtreeHeight: number
  subtreeWidth: number
}

function measureTree(
  node: MindMapNode,
  depth: number,
  inheritedColor: string,
  branchPalette: readonly string[]
): MeasuredNode {
  const branchColor =
    depth === 0
      ? inheritedColor
      : node.color && node.color.trim().length > 0
        ? node.color.trim()
        : inheritedColor

  const fontSize = depth === 0 ? 17 : depth === 1 ? 14 : 13
  const padX = depth === 0 ? 22 : depth === 1 ? 16 : 13
  const padY = depth === 0 ? 14 : depth === 1 ? 10 : 8
  const iconExtra = node.icon ? 24 : 0
  const noteExtra = node.note ? 16 : 0
  const maxTextW = MAX_NODE_WIDTH - padX * 2 - iconExtra - noteExtra

  const lines = wrapNodeText(node.text, fontSize, Math.max(80, maxTextW))
  const widestLine = lines.reduce((acc, line) => Math.max(acc, estimateTextWidth(line, fontSize)), 0)

  const tagRowHeight = node.tags && node.tags.length > 0 ? 20 : 0
  const tagsWidth =
    node.tags && node.tags.length > 0
      ? node.tags.reduce((acc, t) => acc + estimateTextWidth(t, 10.5) + 18, 0)
      : 0

  const contentW = Math.max(widestLine + iconExtra + noteExtra, Math.min(tagsWidth, MAX_NODE_WIDTH - padX * 2))
  const width = Math.ceil(Math.max(depth === 0 ? 148 : MIN_NODE_WIDTH, Math.min(MAX_NODE_WIDTH, contentW + padX * 2)))
  const lineHeight = Math.round(fontSize * 1.42)
  const height = Math.ceil(lines.length * lineHeight + padY * 2 + tagRowHeight)

  const isCollapsed = Boolean(node.collapsed && node.children.length > 0)
  const hiddenCount = isCollapsed ? countDescendants(node) : 0

  const visibleChildren: MeasuredNode[] = isCollapsed
    ? []
    : node.children.map((child, idx) => {
        const childColor =
          depth === 0
            ? child.color || branchPalette[idx % branchPalette.length]
            : branchColor
        return measureTree(child, depth + 1, childColor, branchPalette)
      })

  const childrenStackHeight =
    visibleChildren.length === 0
      ? 0
      : visibleChildren.reduce((sum, c) => sum + c.subtreeHeight, 0) +
        (visibleChildren.length - 1) * V_GAP

  const childrenRowWidth =
    visibleChildren.length === 0
      ? 0
      : visibleChildren.reduce((sum, c) => sum + c.subtreeWidth, 0) +
        (visibleChildren.length - 1) * ORG_H_GAP

  return {
    node,
    depth,
    width,
    height,
    lines,
    fontSize,
    branchColor,
    hiddenCount,
    visibleChildren,
    subtreeHeight: Math.max(height, childrenStackHeight),
    subtreeWidth: Math.max(width, childrenRowWidth)
  }
}

function makeHorizontalBezier(
  from: LayoutNode,
  to: LayoutNode,
  direction: 'left' | 'right'
): string {
  const x1 = direction === 'right' ? from.x + from.width : from.x
  const y1 = from.y + from.height / 2
  const x2 = direction === 'right' ? to.x : to.x + to.width
  const y2 = to.y + to.height / 2
  const dx = Math.max(24, Math.abs(x2 - x1) * 0.5)
  const c1x = direction === 'right' ? x1 + dx : x1 - dx
  const c2x = direction === 'right' ? x2 - dx : x2 + dx
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${y1.toFixed(1)}, ${c2x.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

function makeVerticalBezier(from: LayoutNode, to: LayoutNode): string {
  const x1 = from.x + from.width / 2
  const y1 = from.y + from.height
  const x2 = to.x + to.width / 2
  const y2 = to.y
  const midY = (y1 + y2) / 2
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

function placeHorizontalSubtree(
  measured: MeasuredNode,
  parentId: string | null,
  side: 'left' | 'right',
  anchorX: number,
  centerY: number,
  outNodes: LayoutNode[],
  outEdges: LayoutEdge[],
  parentLayout: LayoutNode | null
): void {
  const x = side === 'right' ? anchorX : anchorX - measured.width
  const y = centerY - measured.height / 2

  const current: LayoutNode = {
    id: measured.node.id,
    node: measured.node,
    parentId,
    depth: measured.depth,
    side,
    x,
    y,
    width: measured.width,
    height: measured.height,
    lines: measured.lines,
    fontSize: measured.fontSize,
    branchColor: measured.branchColor,
    hiddenCount: measured.hiddenCount
  }
  outNodes.push(current)

  if (parentLayout) {
    outEdges.push({
      id: `${parentLayout.id}->${current.id}`,
      fromId: parentLayout.id,
      toId: current.id,
      color: current.branchColor,
      strokeWidth: current.depth === 1 ? 2.6 : 1.8,
      path: makeHorizontalBezier(parentLayout, current, side)
    })
  }

  if (measured.visibleChildren.length === 0) return

  const totalH =
    measured.visibleChildren.reduce((s, c) => s + c.subtreeHeight, 0) +
    (measured.visibleChildren.length - 1) * V_GAP
  let cursorY = centerY - totalH / 2
  const nextAnchorX = side === 'right' ? x + measured.width + H_GAP : x - H_GAP

  for (const child of measured.visibleChildren) {
    const childCenterY = cursorY + child.subtreeHeight / 2
    placeHorizontalSubtree(child, current.id, side, nextAnchorX, childCenterY, outNodes, outEdges, current)
    cursorY += child.subtreeHeight + V_GAP
  }
}

function placeOrgSubtree(
  measured: MeasuredNode,
  parentId: string | null,
  centerX: number,
  topY: number,
  outNodes: LayoutNode[],
  outEdges: LayoutEdge[],
  parentLayout: LayoutNode | null
): void {
  const x = centerX - measured.width / 2
  const y = topY

  const current: LayoutNode = {
    id: measured.node.id,
    node: measured.node,
    parentId,
    depth: measured.depth,
    side: measured.depth === 0 ? 'center' : 'down',
    x,
    y,
    width: measured.width,
    height: measured.height,
    lines: measured.lines,
    fontSize: measured.fontSize,
    branchColor: measured.branchColor,
    hiddenCount: measured.hiddenCount
  }
  outNodes.push(current)

  if (parentLayout) {
    outEdges.push({
      id: `${parentLayout.id}->${current.id}`,
      fromId: parentLayout.id,
      toId: current.id,
      color: current.branchColor,
      strokeWidth: current.depth === 1 ? 2.5 : 1.8,
      path: makeVerticalBezier(parentLayout, current)
    })
  }

  if (measured.visibleChildren.length === 0) return

  const totalW =
    measured.visibleChildren.reduce((s, c) => s + c.subtreeWidth, 0) +
    (measured.visibleChildren.length - 1) * ORG_H_GAP
  let cursorX = centerX - totalW / 2
  const nextTopY = y + measured.height + ORG_V_GAP

  for (const child of measured.visibleChildren) {
    const childCenterX = cursorX + child.subtreeWidth / 2
    placeOrgSubtree(child, current.id, childCenterX, nextTopY, outNodes, outEdges, current)
    cursorX += child.subtreeWidth + ORG_H_GAP
  }
}

export function computeLayout(
  doc: MindMapDocument,
  colorScheme: 'light' | 'dark' = 'dark'
): LayoutResult {
  const palette = resolveThemePalette(doc.theme, colorScheme)
  const measuredRoot = measureTree(doc.root, 0, palette.rootBg, palette.branchColors)
  const nodes: LayoutNode[] = []
  const edges: LayoutEdge[] = []

  if (doc.layout === 'org-down') {
    placeOrgSubtree(measuredRoot, null, 0, 0, nodes, edges, null)
  } else if (doc.layout === 'logical-right') {
    const rootNode: LayoutNode = {
      id: measuredRoot.node.id,
      node: measuredRoot.node,
      parentId: null,
      depth: 0,
      side: 'center',
      x: 0,
      y: -measuredRoot.height / 2,
      width: measuredRoot.width,
      height: measuredRoot.height,
      lines: measuredRoot.lines,
      fontSize: measuredRoot.fontSize,
      branchColor: palette.rootBg,
      hiddenCount: measuredRoot.hiddenCount
    }
    nodes.push(rootNode)

    const children = measuredRoot.visibleChildren
    if (children.length > 0) {
      const totalH =
        children.reduce((s, c) => s + c.subtreeHeight, 0) + (children.length - 1) * V_GAP
      let cursorY = -totalH / 2
      const startX = rootNode.x + rootNode.width + H_GAP + 10
      for (const child of children) {
        placeHorizontalSubtree(
          child,
          rootNode.id,
          'right',
          startX,
          cursorY + child.subtreeHeight / 2,
          nodes,
          edges,
          rootNode
        )
        cursorY += child.subtreeHeight + V_GAP
      }
    }
  } else {
    // Balanced mind map: split top-level branches left and right by cumulative subtree height
    const rootNode: LayoutNode = {
      id: measuredRoot.node.id,
      node: measuredRoot.node,
      parentId: null,
      depth: 0,
      side: 'center',
      x: -measuredRoot.width / 2,
      y: -measuredRoot.height / 2,
      width: measuredRoot.width,
      height: measuredRoot.height,
      lines: measuredRoot.lines,
      fontSize: measuredRoot.fontSize,
      branchColor: palette.rootBg,
      hiddenCount: measuredRoot.hiddenCount
    }
    nodes.push(rootNode)

    const rightBranches: MeasuredNode[] = []
    const leftBranches: MeasuredNode[] = []
    let rightWeight = 0
    let leftWeight = 0

    for (let i = 0; i < measuredRoot.visibleChildren.length; i++) {
      const branch = measuredRoot.visibleChildren[i]
      if (i === 0 || rightWeight <= leftWeight) {
        rightBranches.push(branch)
        rightWeight += branch.subtreeHeight + V_GAP
      } else {
        leftBranches.push(branch)
        leftWeight += branch.subtreeHeight + V_GAP
      }
    }

    const placeSide = (branches: MeasuredNode[], side: 'left' | 'right'): void => {
      if (branches.length === 0) return
      const totalH =
        branches.reduce((s, c) => s + c.subtreeHeight, 0) + (branches.length - 1) * V_GAP
      let cursorY = -totalH / 2
      const anchorX =
        side === 'right'
          ? rootNode.x + rootNode.width + H_GAP + 12
          : rootNode.x - H_GAP - 12

      for (const branch of branches) {
        placeHorizontalSubtree(
          branch,
          rootNode.id,
          side,
          anchorX,
          cursorY + branch.subtreeHeight / 2,
          nodes,
          edges,
          rootNode
        )
        cursorY += branch.subtreeHeight + V_GAP
      }
    }

    placeSide(rightBranches, 'right')
    placeSide(leftBranches, 'left')
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const nodeMap = new Map<string, LayoutNode>()

  for (const n of nodes) {
    nodeMap.set(n.id, n)
    if (n.x < minX) minX = n.x
    if (n.y < minY) minY = n.y
    if (n.x + n.width > maxX) maxX = n.x + n.width
    if (n.y + n.height > maxY) maxY = n.y + n.height
  }

  if (!Number.isFinite(minX)) {
    minX = 0
    minY = 0
    maxX = 200
    maxY = 100
  }

  return {
    layout: doc.layout,
    nodes,
    nodeMap,
    edges,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY
    }
  }
}

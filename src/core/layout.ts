import { countDescendants, type MindMapDocument, type MindMapLayoutId, type MindMapNode } from './schema.ts'
import { resolveThemePalette } from './themes.ts'

export type BranchSide = 'center' | 'left' | 'right' | 'down'

export interface NodeStyleMetrics {
  fontSize: number
  fontWeight: number
  lineHeight: number
  padX: number
  padY: number
  /** Visual CSS/SVG border stroke width on each side. */
  borderWidth: number
  /** Conservative total horizontal/vertical border-box consumption (both sides combined). */
  borderBoxExtra: number
  borderRadius: number
  minWidth: number
  /** Horizontal width reserved for leading emoji icon + flex gap. */
  iconSlotWidth: number
  /** Horizontal width reserved for trailing note indicator + flex gap. */
  noteSlotWidth: number
}

export interface LayoutTagPill {
  text: string
  width: number
}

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
  fontWeight: number
  lineHeight: number
  borderWidth: number
  tagRows: LayoutTagPill[][]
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

export interface TextMeasureOptions {
  fontWeight?: number
  fontFamily?: string
}

export type TextWidthMeasurer = (
  text: string,
  fontSize: number,
  fontWeight: number,
  fontFamily: string
) => number

export interface NodeMeasuredSize {
  width: number
  height: number
}

export interface ComputeLayoutOptions {
  /** Optional real measured border-box dimensions (e.g. from DOM offsetWidth/offsetHeight) keyed by node ID. */
  measuredSizes?: ReadonlyMap<string, NodeMeasuredSize>
  /** Optional real font text measurer (e.g. Canvas 2D measureText with active computed font). */
  measureText?: TextWidthMeasurer
}

const H_GAP = 60
const V_GAP = 22
const ORG_H_GAP = 32
const ORG_V_GAP = 58
const MAX_NODE_WIDTH = 288
const TEXT_SAFETY_PX = 8
const TAG_FONT_SIZE = 10
const TAG_FONT_WEIGHT = 500
const TAG_MAX_WIDTH = 96
const TAG_PILL_HEIGHT = 18
const TAG_GAP_X = 4
const TAG_GAP_Y = 4
const TAG_MARGIN_TOP = 6
const MAX_VISIBLE_TAGS = 4

export const LAYOUT_CONSTANTS = {
  H_GAP,
  V_GAP,
  ORG_H_GAP,
  ORG_V_GAP,
  MAX_NODE_WIDTH,
  TEXT_SAFETY_PX,
  TAG_PILL_HEIGHT,
  TAG_GAP_X,
  TAG_GAP_Y,
  TAG_MARGIN_TOP,
  MAX_VISIBLE_TAGS
} as const

/**
 * Single source of truth for typography, padding, border, and accessory slot metrics
 * shared across the layout engine, live HTML editor, and standalone SVG exporter.
 */
export function getNodeMetrics(depth: number): NodeStyleMetrics {
  if (depth === 0) {
    return {
      fontSize: 17,
      fontWeight: 700,
      lineHeight: 25,
      padX: 22,
      padY: 14,
      borderWidth: 2,
      borderBoxExtra: 4,
      borderRadius: 16,
      minWidth: 152,
      iconSlotWidth: 31,
      noteSlotWidth: 22
    }
  }
  if (depth === 1) {
    return {
      fontSize: 14,
      fontWeight: 600,
      lineHeight: 21,
      padX: 16,
      padY: 10,
      borderWidth: 2,
      borderBoxExtra: 4,
      borderRadius: 12,
      minWidth: 104,
      iconSlotWidth: 27,
      noteSlotWidth: 22
    }
  }
  return {
    fontSize: 13,
    fontWeight: 500,
    lineHeight: 19,
    padX: 13,
    padY: 8,
    borderWidth: 1.5,
    // 1.5px borders can snap to 2px on 1x displays (Windows/Linux), so reserve 4px conservatively.
    borderBoxExtra: 4,
    borderRadius: 10,
    minWidth: 96,
    iconSlotWidth: 25,
    noteSlotWidth: 22
  }
}

function isMonospaceFont(fontFamily?: string): boolean {
  if (!fontFamily) return false
  return /\bmonospace\b|\bconsolas\b|\bmenlo\b|\bmonaco\b|\bsf mono\b|\bcourier\b/i.test(fontFamily)
}

function weightWidthMultiplier(fontWeight?: number): number {
  if (!fontWeight || fontWeight <= 450) return 1.0
  if (fontWeight >= 700) return 1.08
  if (fontWeight >= 600) return 1.05
  return 1.02
}

/**
 * Estimates conservative visual pixel width of mixed CJK, Latin, digit, and emoji strings
 * across macOS (SF Pro / PingFang SC) and Windows (Segoe UI / Microsoft YaHei) system fonts
 * without requiring DOM canvas measurement.
 */
export function estimateTextWidth(
  text: string,
  fontSize: number,
  options?: TextMeasureOptions
): number {
  const mono = isMonospaceFont(options?.fontFamily)
  const weightMul = weightWidthMultiplier(options?.fontWeight)
  let width = 0

  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0x1f000 || (code >= 0x2600 && code <= 0x27bf)) {
      // Emoji & pictographs
      width += fontSize * 1.25
    } else if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      // CJK, Hangul, and fullwidth punctuation
      width += fontSize * 1.06
    } else if (mono) {
      width += fontSize * 0.64
    } else if (
      ch === 'i' ||
      ch === 'l' ||
      ch === 'I' ||
      ch === 'j' ||
      ch === '!' ||
      ch === '|' ||
      ch === '.' ||
      ch === ',' ||
      ch === ':' ||
      ch === ';' ||
      ch === "'" ||
      ch === '`'
    ) {
      width += fontSize * 0.4
    } else if (ch === ' ') {
      width += fontSize * 0.34
    } else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W' || ch === '@' || ch === '%') {
      width += fontSize * 0.9
    } else if (code >= 65 && code <= 90) {
      width += fontSize * 0.74
    } else if (code >= 48 && code <= 57) {
      width += fontSize * 0.62
    } else {
      width += fontSize * 0.62
    }
  }

  return width * weightMul
}

export function wrapNodeText(
  text: string,
  fontSize: number,
  maxContentWidth: number,
  options?: TextMeasureOptions & { measure?: (segment: string) => number }
): string[] {
  const measure =
    options?.measure ?? ((segment: string) => estimateTextWidth(segment, fontSize, options))
  const clean = text.replace(/\r\n/g, '\n').trim() || 'Untitled'
  const paragraphs = clean.split('\n')
  const lines: string[] = []

  for (const para of paragraphs) {
    if (!para) {
      lines.push('')
      continue
    }
    if (measure(para) <= maxContentWidth) {
      lines.push(para)
      continue
    }

    // Match CSS `overflow-wrap: break-word`: prefer breaking on any earlier space
    // before splitting mid-word, while allowing clean character breaks in CJK strings.
    let current = ''
    for (const ch of para) {
      const candidate = current + ch
      if (measure(candidate) > maxContentWidth && current.length > 0) {
        if (ch === ' ') {
          lines.push(current.trimEnd())
          current = ''
          continue
        }
        const lastSpace = current.lastIndexOf(' ')
        if (lastSpace > 0) {
          const head = current.slice(0, lastSpace).trimEnd()
          const tail = current.slice(lastSpace + 1) + ch
          if (head.length > 0) {
            lines.push(head)
            // If tail itself is still too wide (single ultra-long word), continue wrapping it
            if (measure(tail) > maxContentWidth && tail.length > 1) {
              current = tail.slice(0, -1)
              lines.push(current)
              current = ch
            } else {
              current = tail
            }
            continue
          }
        }
        lines.push(current.trimEnd())
        current = ch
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

function layoutTagRows(
  tags: readonly string[] | undefined,
  maxRowWidth: number,
  measureSegment: (text: string, fontSize: number, fontWeight: number) => number
): { rows: LayoutTagPill[][]; maxWidth: number; totalHeight: number } {
  if (!tags || tags.length === 0) {
    return { rows: [], maxWidth: 0, totalHeight: 0 }
  }

  const visible = tags.slice(0, MAX_VISIBLE_TAGS)
  const rows: LayoutTagPill[][] = []
  let currentRow: LayoutTagPill[] = []
  let currentWidth = 0
  let maxWidth = 0

  for (const tag of visible) {
    const rawW = measureSegment(tag, TAG_FONT_SIZE, TAG_FONT_WEIGHT) + 14
    const pillWidth = Math.ceil(Math.max(26, Math.min(TAG_MAX_WIDTH, rawW)))

    if (currentRow.length > 0 && currentWidth + TAG_GAP_X + pillWidth > maxRowWidth) {
      rows.push(currentRow)
      maxWidth = Math.max(maxWidth, currentWidth)
      currentRow = [{ text: tag, width: pillWidth }]
      currentWidth = pillWidth
    } else {
      currentRow.push({ text: tag, width: pillWidth })
      currentWidth = currentRow.length === 1 ? pillWidth : currentWidth + TAG_GAP_X + pillWidth
    }
  }

  if (currentRow.length > 0) {
    rows.push(currentRow)
    maxWidth = Math.max(maxWidth, currentWidth)
  }

  const totalHeight =
    rows.length === 0
      ? 0
      : TAG_MARGIN_TOP + rows.length * TAG_PILL_HEIGHT + (rows.length - 1) * TAG_GAP_Y

  return { rows, maxWidth, totalHeight }
}

interface MeasuredNode {
  node: MindMapNode
  depth: number
  width: number
  height: number
  lines: string[]
  fontSize: number
  fontWeight: number
  lineHeight: number
  borderWidth: number
  tagRows: LayoutTagPill[][]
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
  branchPalette: readonly string[],
  fontFamily: string,
  options?: ComputeLayoutOptions
): MeasuredNode {
  const branchColor =
    depth === 0
      ? inheritedColor
      : node.color && node.color.trim().length > 0
        ? node.color.trim()
        : inheritedColor

  const metrics = getNodeMetrics(depth)
  const measureSegment = (text: string, fontSize: number, fontWeight: number): number => {
    const estimated = estimateTextWidth(text, fontSize, { fontWeight, fontFamily })
    if (!options?.measureText) return estimated
    const actual = options.measureText(text, fontSize, fontWeight, fontFamily)
    if (!Number.isFinite(actual) || actual <= 0) return estimated
    // Use actual browser font measurement when available; never under-report versus actual glyphs.
    return actual
  }

  const chromeX = metrics.padX * 2 + metrics.borderBoxExtra
  const chromeY = metrics.padY * 2 + metrics.borderBoxExtra
  const iconExtra = node.icon ? metrics.iconSlotWidth : 0
  const noteExtra = node.note ? metrics.noteSlotWidth : 0
  const maxInnerWidth = MAX_NODE_WIDTH - chromeX
  const maxTextW = Math.max(84, maxInnerWidth - iconExtra - noteExtra - TEXT_SAFETY_PX)

  const lines = wrapNodeText(node.text, metrics.fontSize, maxTextW, {
    fontWeight: metrics.fontWeight,
    fontFamily,
    measure: (segment) => measureSegment(segment, metrics.fontSize, metrics.fontWeight)
  })
  const widestLine = lines.reduce(
    (acc, line) => Math.max(acc, measureSegment(line, metrics.fontSize, metrics.fontWeight)),
    0
  )

  const tagsLayout = layoutTagRows(node.tags, maxInnerWidth, measureSegment)

  const textRowW = widestLine + TEXT_SAFETY_PX + iconExtra + noteExtra
  const contentW = Math.max(textRowW, Math.min(tagsLayout.maxWidth, maxInnerWidth))
  const estimatedWidth = Math.ceil(
    Math.max(metrics.minWidth, Math.min(MAX_NODE_WIDTH, contentW + chromeX))
  )
  const estimatedHeight = Math.ceil(
    lines.length * metrics.lineHeight + chromeY + tagsLayout.totalHeight
  )

  const measuredOverride = options?.measuredSizes?.get(node.id)
  const width =
    measuredOverride && measuredOverride.width > 0
      ? Math.max(estimatedWidth, Math.ceil(measuredOverride.width))
      : estimatedWidth
  const height =
    measuredOverride && measuredOverride.height > 0
      ? Math.max(estimatedHeight, Math.ceil(measuredOverride.height))
      : estimatedHeight

  const isCollapsed = Boolean(node.collapsed && node.children.length > 0)
  const hiddenCount = isCollapsed ? countDescendants(node) : 0

  const visibleChildren: MeasuredNode[] = isCollapsed
    ? []
    : node.children.map((child, idx) => {
        const childColor =
          depth === 0
            ? child.color || branchPalette[idx % branchPalette.length]
            : branchColor
        return measureTree(child, depth + 1, childColor, branchPalette, fontFamily, options)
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
    fontSize: metrics.fontSize,
    fontWeight: metrics.fontWeight,
    lineHeight: metrics.lineHeight,
    borderWidth: metrics.borderWidth,
    tagRows: tagsLayout.rows,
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
    fontWeight: measured.fontWeight,
    lineHeight: measured.lineHeight,
    borderWidth: measured.borderWidth,
    tagRows: measured.tagRows,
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
    fontWeight: measured.fontWeight,
    lineHeight: measured.lineHeight,
    borderWidth: measured.borderWidth,
    tagRows: measured.tagRows,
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
  colorScheme: 'light' | 'dark' = 'dark',
  options?: ComputeLayoutOptions
): LayoutResult {
  const palette = resolveThemePalette(doc.theme, colorScheme)
  const measuredRoot = measureTree(
    doc.root,
    0,
    palette.rootBg,
    palette.branchColors,
    palette.fontFamily,
    options
  )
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
      fontWeight: measuredRoot.fontWeight,
      lineHeight: measuredRoot.lineHeight,
      borderWidth: measuredRoot.borderWidth,
      tagRows: measuredRoot.tagRows,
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
      fontWeight: measuredRoot.fontWeight,
      lineHeight: measuredRoot.lineHeight,
      borderWidth: measuredRoot.borderWidth,
      tagRows: measuredRoot.tagRows,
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

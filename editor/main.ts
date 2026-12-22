import '../src/protocol.ts'
import { localInstantBeautify, type AiActionKind } from '../src/core/beautify.ts'
import {
  exportMindMapToFreeMind,
  exportMindMapToMarkdown,
  exportMindMapToSvg,
  exportMindMapToXMind
} from '../src/core/exporters.ts'
import {
  computeLayout,
  estimateTextWidth,
  getNodeMetrics,
  type LayoutNode,
  type LayoutResult,
  type NodeMeasuredSize,
  type TextWidthMeasurer
} from '../src/core/layout.ts'
import { importMarkdownAsDocument, parseMarkdownOutline } from '../src/core/markdown.ts'
import {
  addChildNode,
  addSiblingNode,
  cloneDocument,
  countNodes,
  deleteNodeById,
  findNodeById,
  isLayoutId,
  isThemeId,
  MindMapHistory,
  reorderSiblingNode,
  reparentNode,
  searchNodes,
  toggleCollapseNode,
  touchDocument,
  updateNodeFields,
  type MindMapDocument
} from '../src/core/schema.ts'
import { COLOR_SWATCHES, getThemeCssVars, resolveThemePalette } from '../src/core/themes.ts'
import { createOverlayController } from './overlays.ts'
import { startMindMapSync, type MindMapSyncController } from './sync.ts'

const QUICK_ICONS = ['🎯', '🚀', '💡', '✨', '⚙️', '🎨', '📊', '⚠️', '🛡️', '👥', '📦', '🧠', '📌', '✅']

function byId<T extends Element>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Missing required element #${id}`)
  return el as unknown as T
}

function slugifyFilename(title: string): string {
  const clean = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return clean || 'mindmap'
}

async function svgToPngArrayBuffer(svgString: string, scale = 2): Promise<ArrayBuffer> {
  const widthMatch = svgString.match(/\bwidth="(\d+(?:\.\d+)?)"/)
  const heightMatch = svgString.match(/\bheight="(\d+(?:\.\d+)?)"/)
  const w = Math.max(100, Math.ceil(Number(widthMatch?.[1] ?? 1200)))
  const h = Math.max(100, Math.ceil(Number(heightMatch?.[1] ?? 800)))

  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Failed to decode SVG for PNG export'))
      image.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(w * scale)
    canvas.height = Math.ceil(h * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0, w, h)

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => {
        if (out) resolve(out)
        else reject(new Error('Failed to encode PNG'))
      }, 'image/png')
    })
    return await pngBlob.arrayBuffer()
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function main(): Promise<void> {
  const appEl = byId<HTMLDivElement>('app')
  const viewportEl = byId<HTMLElement>('canvas-viewport')
  const stageEl = byId<HTMLDivElement>('canvas-stage')
  const edgesSvgEl = byId<SVGSVGElement>('edges-svg')
  const nodesLayerEl = byId<HTMLDivElement>('nodes-layer')

  const btnUndo = byId<HTMLButtonElement>('btn-undo')
  const btnRedo = byId<HTMLButtonElement>('btn-redo')
  const selectLayout = byId<HTMLSelectElement>('select-layout')
  const selectTheme = byId<HTMLSelectElement>('select-theme')
  const inputSearch = byId<HTMLInputElement>('input-search')
  const searchCountEl = byId<HTMLSpanElement>('search-count')
  const btnSearchClear = byId<HTMLButtonElement>('btn-search-clear')

  const btnAiMenu = byId<HTMLButtonElement>('btn-ai-menu')
  const popoverAi = byId<HTMLDivElement>('popover-ai')
  const aiTargetLabel = byId<HTMLDivElement>('ai-target-label')
  const aiAgentPill = byId<HTMLSpanElement>('ai-agent-pill')
  const inputAiCustom = byId<HTMLInputElement>('input-ai-custom')
  const btnAiCustomRun = byId<HTMLButtonElement>('btn-ai-custom-run')
  const btnLocalBeautify = byId<HTMLButtonElement>('btn-local-beautify')

  const btnImportMd = byId<HTMLButtonElement>('btn-import-md')
  const modalMarkdown = byId<HTMLDivElement>('modal-markdown')
  const textareaMdImport = byId<HTMLTextAreaElement>('textarea-md-import')
  const btnMdClose = byId<HTMLButtonElement>('btn-md-close')
  const btnMdCancel = byId<HTMLButtonElement>('btn-md-cancel')
  const btnMdAppend = byId<HTMLButtonElement>('btn-md-append')
  const btnMdReplace = byId<HTMLButtonElement>('btn-md-replace')

  const btnExportMenu = byId<HTMLButtonElement>('btn-export-menu')
  const popoverExport = byId<HTMLDivElement>('popover-export')
  const btnToggleInspector = byId<HTMLButtonElement>('btn-toggle-inspector')

  const btnZoomOut = byId<HTMLButtonElement>('btn-zoom-out')
  const btnZoomReset = byId<HTMLButtonElement>('btn-zoom-reset')
  const btnZoomIn = byId<HTMLButtonElement>('btn-zoom-in')
  const btnFit = byId<HTMLButtonElement>('btn-fit')
  const btnFocus = byId<HTMLButtonElement>('btn-focus')
  const statusNodesEl = byId<HTMLSpanElement>('status-nodes')
  const statusSyncEl = byId<HTMLSpanElement>('status-sync')

  const inspectorEl = byId<HTMLElement>('inspector')
  const inspectorNodeIdEl = byId<HTMLSpanElement>('inspector-node-id')
  const inspText = byId<HTMLInputElement>('insp-text')
  const inspIcon = byId<HTMLInputElement>('insp-icon')
  const btnClearIcon = byId<HTMLButtonElement>('btn-clear-icon')
  const iconPickerEl = byId<HTMLDivElement>('icon-picker')
  const colorPickerEl = byId<HTMLDivElement>('color-picker')
  const btnClearColor = byId<HTMLButtonElement>('btn-clear-color')
  const inspTags = byId<HTMLInputElement>('insp-tags')
  const inspNote = byId<HTMLTextAreaElement>('insp-note')
  const actAddChild = byId<HTMLButtonElement>('act-add-child')
  const actAddSibling = byId<HTMLButtonElement>('act-add-sibling')
  const actMoveUp = byId<HTMLButtonElement>('act-move-up')
  const actMoveDown = byId<HTMLButtonElement>('act-move-down')
  const actToggleCollapse = byId<HTMLButtonElement>('act-toggle-collapse')
  const actDelete = byId<HTMLButtonElement>('act-delete')

  const toastContainer = byId<HTMLDivElement>('toast-container')

  let colorScheme: 'light' | 'dark' = document.documentElement.classList.contains('light')
    ? 'light'
    : 'dark'

  let sync: MindMapSyncController
  try {
    sync = await startMindMapSync(220)
  } catch (error) {
    statusSyncEl.textContent = `Init failed: ${error instanceof Error ? error.message : String(error)}`
    return
  }

  const history = new MindMapHistory(sync.value)
  let selectedId: string = history.value.root.id
  let editingNodeId: string | null = null
  let currentLayout: LayoutResult = computeLayout(history.value, colorScheme)
  let searchQuery = ''
  let searchMatches = new Set<string>()
  let searchMatchIndex = 0
  let aiHighlightedIds = new Set<string>()
  let aiHighlightTimer: number | undefined

  // Camera transform
  let panX = 0
  let panY = 0
  let zoom = 1
  let isPanning = false
  let panStartX = 0
  let panStartY = 0
  let dragSourceId: string | null = null

  function showToast(message: string, tone: 'neutral' | 'success' | 'error' = 'neutral'): void {
    const toast = document.createElement('div')
    toast.className = `mm-toast${tone === 'success' ? ' is-success' : tone === 'error' ? ' is-error' : ''}`
    toast.textContent = message
    toastContainer.appendChild(toast)
    window.setTimeout(() => {
      toast.remove()
    }, 3400)
  }

  function applyThemeVars(): void {
    const vars = getThemeCssVars(history.value.theme, colorScheme)
    appEl.dataset.theme = history.value.theme
    for (const [key, value] of Object.entries(vars)) {
      appEl.style.setProperty(key, value)
    }
    const palette = resolveThemePalette(history.value.theme, colorScheme)
    viewportEl.style.fontFamily = palette.fontFamily
  }

  function applyCameraTransform(): void {
    stageEl.style.transform = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${zoom.toFixed(4)})`
    btnZoomReset.textContent = `${Math.round(zoom * 100)}%`
  }

  function fitToView(): void {
    const rect = viewportEl.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const pad = 64
    const b = currentLayout.bounds
    const scaleX = (rect.width - pad * 2) / Math.max(1, b.width)
    const scaleY = (rect.height - pad * 2) / Math.max(1, b.height)
    zoom = Math.max(0.25, Math.min(1.25, Math.min(scaleX, scaleY)))
    const centerX = b.minX + b.width / 2
    const centerY = b.minY + b.height / 2
    panX = rect.width / 2 - centerX * zoom
    panY = rect.height / 2 - centerY * zoom
    applyCameraTransform()
  }

  function focusNode(nodeId: string): void {
    const layoutNode = currentLayout.nodeMap.get(nodeId)
    if (!layoutNode) return
    const rect = viewportEl.getBoundingClientRect()
    const cx = layoutNode.x + layoutNode.width / 2
    const cy = layoutNode.y + layoutNode.height / 2
    panX = rect.width / 2 - cx * zoom
    panY = rect.height / 2 - cy * zoom
    applyCameraTransform()
  }

  function commitDocument(next: MindMapDocument, selectAfter?: string): void {
    if (sync.readOnly) {
      showToast('This document is read-only', 'error')
      return
    }
    history.push(next)
    if (selectAfter) selectedId = selectAfter
    sync.change(history.value)
    statusSyncEl.textContent = 'Saving...'
    render()
    window.setTimeout(() => {
      if (statusSyncEl.textContent === 'Saving...') {
        statusSyncEl.textContent = 'Synced'
      }
    }, 450)
  }

  function refreshInspector(): void {
    const doc = history.value
    const node = findNodeById(doc.root, selectedId) ?? doc.root
    selectedId = node.id

    inspectorNodeIdEl.textContent = node.id
    if (document.activeElement !== inspText) inspText.value = node.text
    if (document.activeElement !== inspIcon) inspIcon.value = node.icon ?? ''
    if (document.activeElement !== inspTags) inspTags.value = (node.tags ?? []).join(', ')
    if (document.activeElement !== inspNote) inspNote.value = node.note ?? ''

    aiTargetLabel.textContent = `Target: ${node.text.slice(0, 32)}`
    actDelete.disabled = node.id === doc.root.id || sync.readOnly
    actAddSibling.disabled = node.id === doc.root.id || sync.readOnly
    actAddChild.disabled = sync.readOnly
    actToggleCollapse.disabled = node.children.length === 0 || sync.readOnly
    actToggleCollapse.firstChild &&
      (actToggleCollapse.firstChild.textContent = node.collapsed ? 'Expand ' : 'Fold ')

    for (const btn of iconPickerEl.querySelectorAll<HTMLButtonElement>('.mm-icon-choice')) {
      btn.classList.toggle('is-active', btn.dataset.icon === (node.icon ?? ''))
    }
    for (const btn of colorPickerEl.querySelectorAll<HTMLButtonElement>('.mm-color-swatch')) {
      btn.classList.toggle('is-active', btn.dataset.color === (node.color ?? ''))
    }
  }

  const measureCanvas = document.createElement('canvas')
  const measureCtx = measureCanvas.getContext('2d')

  function createActiveTextMeasurer(): TextWidthMeasurer {
    const computedFont = window.getComputedStyle(viewportEl).fontFamily
    return (text, fontSize, fontWeight, fallbackFontFamily) => {
      const estimated = estimateTextWidth(text, fontSize, {
        fontWeight,
        fontFamily: computedFont || fallbackFontFamily
      })
      if (!measureCtx) return estimated
      const activeFamily = computedFont || fallbackFontFamily
      measureCtx.font = `${fontWeight} ${fontSize}px ${activeFamily}`
      const actual = measureCtx.measureText(text).width
      if (!Number.isFinite(actual) || actual <= 0) return estimated
      return actual
    }
  }

  function renderEdges(layout: LayoutResult): void {
    edgesSvgEl.innerHTML = layout.edges
      .map(
        (edge) =>
          `<path d="${edge.path}" fill="none" stroke="${edge.color}" stroke-width="${edge.strokeWidth}" stroke-linecap="round" opacity="0.88" />`
      )
      .join('')
  }

  function applyNodeGeometry(el: HTMLDivElement, item: LayoutNode): void {
    const metrics = getNodeMetrics(item.depth)
    el.style.left = `${item.x}px`
    el.style.top = `${item.y}px`
    el.style.width = `${item.width}px`
    el.style.minHeight = `${item.height}px`
    el.style.padding = `${metrics.padY}px ${metrics.padX}px`
    el.style.fontSize = `${item.fontSize}px`
    el.style.fontWeight = `${item.fontWeight}`

    const collapseBtn = el.querySelector<HTMLButtonElement>('.mm-collapse-btn')
    if (collapseBtn) {
      const sideClass =
        item.side === 'left' ? 'side-left' : item.side === 'down' ? 'side-down' : 'side-right'
      collapseBtn.className = `mm-collapse-btn ${sideClass}`
    }
  }

  function render(): void {
    const doc = history.value
    applyThemeVars()

    selectLayout.value = doc.layout
    selectTheme.value = doc.theme
    btnUndo.disabled = !history.canUndo || sync.readOnly
    btnRedo.disabled = !history.canRedo || sync.readOnly

    if (!findNodeById(doc.root, selectedId)) {
      selectedId = doc.root.id
    }

    const measureText = createActiveTextMeasurer()
    currentLayout = computeLayout(doc, colorScheme, { measureText })
    searchMatches = searchQuery.trim() ? searchNodes(doc.root, searchQuery) : new Set<string>()

    if (searchQuery.trim()) {
      searchCountEl.hidden = false
      searchCountEl.textContent = `${searchMatches.size}`
      btnSearchClear.hidden = false
    } else {
      searchCountEl.hidden = true
      btnSearchClear.hidden = true
    }

    statusNodesEl.textContent = `${countNodes(doc.root)} nodes`

    // Pass 1: render edges and DOM nodes
    renderEdges(currentLayout)
    nodesLayerEl.innerHTML = ''
    const hasSearch = searchQuery.trim().length > 0
    const renderedElements = new Map<string, HTMLDivElement>()

    for (const item of currentLayout.nodes) {
      const nodeEl = createNodeElement(item, hasSearch)
      renderedElements.set(item.id, nodeEl)
      nodesLayerEl.appendChild(nodeEl)
    }

    // Pass 2 (synchronous DOM reconciliation): measure real rendered border-box dimensions
    // (offsetWidth/offsetHeight are in unscaled stage coordinates, unaffected by CSS zoom or
    // absolutely-positioned collapse pills). If any OS font/emoji/tag wrap pushed a node taller
    // or wider than Pass 1 predicted, re-run layout with real measured sizes and reposition in place.
    const measuredSizes = new Map<string, NodeMeasuredSize>()
    let needsRelayout = false
    for (const item of currentLayout.nodes) {
      const el = renderedElements.get(item.id)
      if (!el) continue
      const actualW = Math.ceil(el.offsetWidth)
      const actualH = Math.ceil(el.offsetHeight)
      if (actualW > 0 && actualH > 0) {
        measuredSizes.set(item.id, { width: actualW, height: actualH })
        if (actualW > item.width || actualH > item.height) {
          needsRelayout = true
        }
      }
    }

    if (needsRelayout) {
      currentLayout = computeLayout(doc, colorScheme, { measureText, measuredSizes })
      renderEdges(currentLayout)
      for (const item of currentLayout.nodes) {
        const el = renderedElements.get(item.id)
        if (el) applyNodeGeometry(el, item)
      }
    }

    applyCameraTransform()
    refreshInspector()
  }

  function createNodeElement(item: LayoutNode, hasSearch: boolean): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'mm-node'
    el.dataset.nodeId = item.id
    if (item.depth === 0) el.classList.add('is-root')
    else if (item.depth === 1) el.classList.add('is-primary')
    if (item.id === selectedId) el.classList.add('is-selected')
    if (aiHighlightedIds.has(item.id)) el.classList.add('is-ai-updated')
    if (hasSearch) {
      if (searchMatches.has(item.id)) el.classList.add('is-search-match')
      else el.classList.add('is-dimmed')
    }

    applyNodeGeometry(el, item)

    if (item.depth === 1) {
      el.style.borderColor = item.branchColor
    }

    if (item.depth >= 2) {
      const bar = document.createElement('span')
      bar.className = 'mm-node-accent-bar'
      bar.style.background = item.branchColor
      el.appendChild(bar)
    }

    const row = document.createElement('div')
    row.className = 'mm-node-row'

    if (item.node.icon) {
      const iconEl = document.createElement('span')
      iconEl.className = 'mm-node-icon'
      iconEl.textContent = item.node.icon
      row.appendChild(iconEl)
    }

    if (editingNodeId === item.id) {
      const input = document.createElement('input')
      input.type = 'text'
      input.className = 'mm-node-inline-input'
      input.value = item.node.text
      let settled = false
      const finishEdit = (save: boolean): void => {
        if (settled) return
        settled = true
        editingNodeId = null
        if (save) {
          const nextText = input.value.trim() || item.node.text
          if (nextText !== item.node.text) {
            const updated = updateNodeFields(history.value, item.id, { text: nextText })
            if (updated) {
              commitDocument(updated, item.id)
              return
            }
          }
        }
        render()
        viewportEl.focus()
      }
      input.addEventListener('keydown', (ev) => {
        ev.stopPropagation()
        if (ev.key === 'Enter') {
          ev.preventDefault()
          finishEdit(true)
        } else if (ev.key === 'Escape') {
          ev.preventDefault()
          finishEdit(false)
        }
      })
      input.addEventListener('blur', () => finishEdit(true))
      row.appendChild(input)
      window.setTimeout(() => {
        input.focus()
        input.select()
      }, 0)
    } else {
      const textEl = document.createElement('span')
      textEl.className = 'mm-node-text'
      textEl.style.lineHeight = `${item.lineHeight}px`
      textEl.textContent = item.node.text
      row.appendChild(textEl)
    }

    if (item.node.note) {
      const noteEl = document.createElement('span')
      noteEl.className = 'mm-node-note-dot'
      noteEl.title = item.node.note
      noteEl.textContent = '📝'
      row.appendChild(noteEl)
    }

    el.appendChild(row)

    if (item.node.tags && item.node.tags.length > 0) {
      const tagsEl = document.createElement('div')
      tagsEl.className = 'mm-node-tags'
      for (const tag of item.node.tags.slice(0, 4)) {
        const pill = document.createElement('span')
        pill.className = 'mm-node-tag'
        pill.textContent = tag
        tagsEl.appendChild(pill)
      }
      el.appendChild(tagsEl)
    }

    // Collapse / Expand pill
    if (item.node.children.length > 0 && item.depth > 0) {
      const collapseBtn = document.createElement('button')
      const sideClass =
        item.side === 'left' ? 'side-left' : item.side === 'down' ? 'side-down' : 'side-right'
      collapseBtn.className = `mm-collapse-btn ${sideClass}`
      collapseBtn.style.background = item.branchColor
      collapseBtn.textContent = item.hiddenCount > 0 ? `+${item.hiddenCount}` : '−'
      collapseBtn.title = item.hiddenCount > 0 ? 'Expand branch' : 'Collapse branch'
      collapseBtn.addEventListener('mousedown', (ev) => ev.stopPropagation())
      collapseBtn.addEventListener('click', (ev) => {
        ev.stopPropagation()
        const next = toggleCollapseNode(history.value, item.id)
        if (next) commitDocument(next, item.id)
      })
      el.appendChild(collapseBtn)
    }

    // Selection & Inline Edit
    el.addEventListener('mousedown', (ev) => {
      ev.stopPropagation()
      if (editingNodeId && editingNodeId !== item.id) {
        editingNodeId = null
      }
      if (selectedId !== item.id) {
        selectedId = item.id
        render()
      }
    })

    el.addEventListener('dblclick', (ev) => {
      ev.stopPropagation()
      if (sync.readOnly) return
      selectedId = item.id
      editingNodeId = item.id
      render()
    })

    // Drag & Drop reparenting/reordering
    if (item.depth > 0 && !sync.readOnly) {
      el.draggable = editingNodeId !== item.id
      el.addEventListener('dragstart', (ev) => {
        dragSourceId = item.id
        ev.dataTransfer?.setData('text/plain', item.id)
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
      })
      el.addEventListener('dragend', () => {
        dragSourceId = null
        clearDropClasses()
      })
    }

    el.addEventListener('dragover', (ev) => {
      if (!dragSourceId || dragSourceId === item.id || sync.readOnly) return
      ev.preventDefault()
      const rect = el.getBoundingClientRect()
      const relY = (ev.clientY - rect.top) / Math.max(1, rect.height)
      clearDropClasses()
      if (item.depth > 0 && relY < 0.25) {
        el.classList.add('is-drop-before')
      } else if (item.depth > 0 && relY > 0.75) {
        el.classList.add('is-drop-after')
      } else {
        el.classList.add('is-drop-inside')
      }
    })

    el.addEventListener('dragleave', () => {
      el.classList.remove('is-drop-inside', 'is-drop-before', 'is-drop-after')
    })

    el.addEventListener('drop', (ev) => {
      ev.preventDefault()
      const sourceId = dragSourceId ?? ev.dataTransfer?.getData('text/plain') ?? null
      dragSourceId = null
      const mode: 'inside' | 'before' | 'after' = el.classList.contains('is-drop-before')
        ? 'before'
        : el.classList.contains('is-drop-after')
          ? 'after'
          : 'inside'
      clearDropClasses()
      if (!sourceId || sourceId === item.id) return
      const next = reparentNode(history.value, sourceId, item.id, mode)
      if (next) {
        commitDocument(next, sourceId)
        showToast(mode === 'inside' ? 'Node moved under branch' : 'Node reordered')
      }
    })

    return el
  }

  function clearDropClasses(): void {
    for (const el of nodesLayerEl.querySelectorAll('.mm-node')) {
      el.classList.remove('is-drop-inside', 'is-drop-before', 'is-drop-after')
    }
  }

  // Build quick icon & color pickers
  for (const icon of QUICK_ICONS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'mm-icon-choice'
    btn.dataset.icon = icon
    btn.textContent = icon
    btn.addEventListener('click', () => {
      const updated = updateNodeFields(history.value, selectedId, { icon })
      if (updated) commitDocument(updated, selectedId)
    })
    iconPickerEl.appendChild(btn)
  }

  for (const color of COLOR_SWATCHES) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'mm-color-swatch'
    btn.dataset.color = color
    btn.style.background = color
    btn.title = color
    btn.addEventListener('click', () => {
      const updated = updateNodeFields(history.value, selectedId, { color })
      if (updated) commitDocument(updated, selectedId)
    })
    colorPickerEl.appendChild(btn)
  }

  // Canvas panning & zooming
  viewportEl.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return
    closePopovers()
    isPanning = true
    panStartX = ev.clientX - panX
    panStartY = ev.clientY - panY
    viewportEl.classList.add('is-panning')
  })

  window.addEventListener('mousemove', (ev) => {
    if (!isPanning) return
    panX = ev.clientX - panStartX
    panY = ev.clientY - panStartY
    applyCameraTransform()
  })

  window.addEventListener('mouseup', () => {
    if (!isPanning) return
    isPanning = false
    viewportEl.classList.remove('is-panning')
  })

  viewportEl.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault()
      const rect = viewportEl.getBoundingClientRect()
      const mouseX = ev.clientX - rect.left
      const mouseY = ev.clientY - rect.top

      if (ev.ctrlKey || ev.metaKey || Math.abs(ev.deltaX) < 1) {
        const factor = ev.deltaY < 0 ? 1.09 : 0.92
        const nextZoom = Math.max(0.2, Math.min(2.6, zoom * factor))
        const worldX = (mouseX - panX) / zoom
        const worldY = (mouseY - panY) / zoom
        zoom = nextZoom
        panX = mouseX - worldX * zoom
        panY = mouseY - worldY * zoom
      } else {
        panX -= ev.deltaX
        panY -= ev.deltaY
      }
      applyCameraTransform()
    },
    { passive: false }
  )

  // Popover & modal overlay controller (hidden by default, mutual exclusion, outside click/mousedown & Escape)
  const overlays = createOverlayController({
    popovers: [
      { id: 'ai', trigger: btnAiMenu, popover: popoverAi },
      { id: 'export', trigger: btnExportMenu, popover: popoverExport }
    ],
    modals: [{ id: 'markdown', backdrop: modalMarkdown }]
  })

  function closePopovers(): void {
    overlays.closePopovers()
  }

  // Undo / Redo
  function handleUndo(): void {
    const prev = history.undo()
    if (!prev) return
    sync.change(prev)
    render()
  }

  function handleRedo(): void {
    const next = history.redo()
    if (!next) return
    sync.change(next)
    render()
  }

  btnUndo.addEventListener('click', handleUndo)
  btnRedo.addEventListener('click', handleRedo)

  // Layout & Theme controls
  selectLayout.addEventListener('change', () => {
    if (!isLayoutId(selectLayout.value)) return
    const next = touchDocument({ ...cloneDocument(history.value), layout: selectLayout.value })
    commitDocument(next, selectedId)
    window.setTimeout(fitToView, 20)
  })

  selectTheme.addEventListener('change', () => {
    if (!isThemeId(selectTheme.value)) return
    const next = touchDocument({ ...cloneDocument(history.value), theme: selectTheme.value })
    commitDocument(next, selectedId)
  })

  // Search controls
  inputSearch.addEventListener('input', () => {
    searchQuery = inputSearch.value
    searchMatchIndex = 0
    render()
  })

  inputSearch.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && searchMatches.size > 0) {
      ev.preventDefault()
      const ids = Array.from(searchMatches)
      const target = ids[searchMatchIndex % ids.length]
      searchMatchIndex++
      selectedId = target
      render()
      focusNode(target)
    } else if (ev.key === 'Escape') {
      searchQuery = ''
      inputSearch.value = ''
      render()
      viewportEl.focus()
    }
  })

  btnSearchClear.addEventListener('click', () => {
    searchQuery = ''
    inputSearch.value = ''
    render()
  })

  // Inspector live bindings
  inspText.addEventListener('input', () => {
    const updated = updateNodeFields(history.value, selectedId, { text: inspText.value })
    if (updated) commitDocument(updated, selectedId)
  })

  inspIcon.addEventListener('input', () => {
    const updated = updateNodeFields(history.value, selectedId, { icon: inspIcon.value })
    if (updated) commitDocument(updated, selectedId)
  })

  btnClearIcon.addEventListener('click', () => {
    const updated = updateNodeFields(history.value, selectedId, { icon: '' })
    if (updated) commitDocument(updated, selectedId)
  })

  btnClearColor.addEventListener('click', () => {
    const updated = updateNodeFields(history.value, selectedId, { color: '' })
    if (updated) commitDocument(updated, selectedId)
  })

  inspTags.addEventListener('change', () => {
    const tags = inspTags.value
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean)
    const updated = updateNodeFields(history.value, selectedId, { tags })
    if (updated) commitDocument(updated, selectedId)
  })

  inspNote.addEventListener('change', () => {
    const updated = updateNodeFields(history.value, selectedId, { note: inspNote.value })
    if (updated) commitDocument(updated, selectedId)
  })

  // Quick actions
  const triggerAddChild = (): void => {
    const res = addChildNode(history.value, selectedId, 'New Idea')
    if (!res) return
    editingNodeId = res.newNodeId
    commitDocument(res.doc, res.newNodeId)
  }

  const triggerAddSibling = (): void => {
    const res = addSiblingNode(history.value, selectedId, 'New Idea')
    if (!res) return
    editingNodeId = res.newNodeId
    commitDocument(res.doc, res.newNodeId)
  }

  const triggerDelete = (): void => {
    const res = deleteNodeById(history.value, selectedId)
    if (!res) return
    commitDocument(res.doc, res.nextSelectedId)
  }

  actAddChild.addEventListener('click', triggerAddChild)
  actAddSibling.addEventListener('click', triggerAddSibling)
  actMoveUp.addEventListener('click', () => {
    const next = reorderSiblingNode(history.value, selectedId, 'up')
    if (next) commitDocument(next, selectedId)
  })
  actMoveDown.addEventListener('click', () => {
    const next = reorderSiblingNode(history.value, selectedId, 'down')
    if (next) commitDocument(next, selectedId)
  })
  actToggleCollapse.addEventListener('click', () => {
    const next = toggleCollapseNode(history.value, selectedId)
    if (next) commitDocument(next, selectedId)
  })
  actDelete.addEventListener('click', triggerDelete)

  btnToggleInspector.addEventListener('click', () => {
    const isHidden = inspectorEl.classList.toggle('is-hidden')
    btnToggleInspector.setAttribute('aria-pressed', String(!isHidden))
  })

  // Zoom controls
  btnZoomIn.addEventListener('click', () => {
    zoom = Math.min(2.6, zoom * 1.15)
    applyCameraTransform()
  })
  btnZoomOut.addEventListener('click', () => {
    zoom = Math.max(0.2, zoom / 1.15)
    applyCameraTransform()
  })
  btnZoomReset.addEventListener('click', () => {
    zoom = 1
    applyCameraTransform()
  })
  btnFit.addEventListener('click', fitToView)
  btnFocus.addEventListener('click', () => focusNode(selectedId))

  // AI Collaborate actions
  async function dispatchAiAction(action: AiActionKind, customInstruction?: string): Promise<void> {
    closePopovers()
    statusSyncEl.textContent = 'Dispatching to Orca AI...'
    try {
      await sync.flush()
      const res = await orca.plugin.request('ai.collaborate', {
        action,
        selectedNodeId: selectedId,
        customInstruction,
        document: history.value
      })
      statusSyncEl.textContent = 'Synced'
      if (res.dispatched) {
        showToast(res.message, 'success')
      } else {
        showToast(res.message, 'error')
      }
    } catch (error) {
      statusSyncEl.textContent = 'Synced'
      showToast(
        `AI request failed: ${error instanceof Error ? error.message : String(error)}`,
        'error'
      )
    }
  }

  for (const btn of popoverAi.querySelectorAll<HTMLButtonElement>('[data-ai-action]')) {
    btn.addEventListener('click', () => {
      const action = btn.dataset.aiAction as AiActionKind
      void dispatchAiAction(action)
    })
  }

  btnAiCustomRun.addEventListener('click', () => {
    const text = inputAiCustom.value.trim()
    if (!text) {
      inputAiCustom.focus()
      return
    }
    inputAiCustom.value = ''
    void dispatchAiAction('custom', text)
  })

  inputAiCustom.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault()
      btnAiCustomRun.click()
    }
  })

  btnLocalBeautify.addEventListener('click', () => {
    closePopovers()
    const { doc: polished, summary } = localInstantBeautify(history.value)
    commitDocument(polished, selectedId)
    fitToView()
    showToast(
      `Instant Beautify: ${summary.theme} · ${summary.layout} · ${summary.iconsAssigned} icons`,
      'success'
    )
  })

  // Markdown Import modal
  const closeMdModal = (): void => {
    overlays.closeModal('markdown')
  }

  btnImportMd.addEventListener('click', (ev) => {
    ev.stopPropagation()
    overlays.openModal('markdown')
    textareaMdImport.focus()
  })
  btnMdClose.addEventListener('click', closeMdModal)
  btnMdCancel.addEventListener('click', closeMdModal)

  btnMdReplace.addEventListener('click', () => {
    const md = textareaMdImport.value.trim()
    if (!md) return
    const imported = importMarkdownAsDocument(md, {
      theme: history.value.theme,
      layout: history.value.layout
    })
    closeMdModal()
    textareaMdImport.value = ''
    commitDocument(imported, imported.root.id)
    fitToView()
    showToast('Imported Markdown as new mind map', 'success')
  })

  btnMdAppend.addEventListener('click', () => {
    const md = textareaMdImport.value.trim()
    if (!md) return
    const parsed = parseMarkdownOutline(md)
    if (parsed.length === 0) return
    const next = cloneDocument(history.value)
    const target = findNodeById(next.root, selectedId) ?? next.root
    delete target.collapsed
    target.children.push(...parsed)
    closeMdModal()
    textareaMdImport.value = ''
    commitDocument(touchDocument(next), parsed[0].id)
    showToast(`Appended ${parsed.length} branch(es) from Markdown`, 'success')
  })

  // Multi-format Export (user-gesture clicks calling orca.files.saveAs)
  async function handleExport(format: 'xmind' | 'mm' | 'md' | 'svg' | 'png'): Promise<void> {
    closePopovers()
    if (!orca.files) {
      showToast('Export requires Orca desktop isolated frame', 'error')
      return
    }
    const doc = history.value
    const base = slugifyFilename(doc.title || doc.root.text)

    try {
      if (format === 'xmind') {
        const data = exportMindMapToXMind(doc, colorScheme)
        const res = await orca.files.saveAs({
          suggestedName: `${base}.xmind`,
          mimeType: 'application/vnd.xmind.workbook',
          data
        })
        if (res.status === 'saved') showToast(`Exported ${base}.xmind`, 'success')
      } else if (format === 'mm') {
        const data = exportMindMapToFreeMind(doc)
        const res = await orca.files.saveAs({
          suggestedName: `${base}.mm`,
          mimeType: 'application/xml',
          data
        })
        if (res.status === 'saved') showToast(`Exported ${base}.mm`, 'success')
      } else if (format === 'md') {
        const data = exportMindMapToMarkdown(doc)
        const res = await orca.files.saveAs({
          suggestedName: `${base}.md`,
          mimeType: 'text/markdown',
          data
        })
        if (res.status === 'saved') showToast(`Exported ${base}.md`, 'success')
      } else if (format === 'svg') {
        const data = exportMindMapToSvg(doc, colorScheme)
        const res = await orca.files.saveAs({
          suggestedName: `${base}.svg`,
          mimeType: 'image/svg+xml',
          data
        })
        if (res.status === 'saved') showToast(`Exported ${base}.svg`, 'success')
      } else if (format === 'png') {
        const svg = exportMindMapToSvg(doc, colorScheme)
        const pngBuffer = await svgToPngArrayBuffer(svg, 2)
        const res = await orca.files.saveAs({
          suggestedName: `${base}.png`,
          mimeType: 'image/png',
          data: pngBuffer
        })
        if (res.status === 'saved') showToast(`Exported ${base}.png (2× HiDPI)`, 'success')
      }
    } catch (error) {
      showToast(`Export failed: ${error instanceof Error ? error.message : String(error)}`, 'error')
    }
  }

  for (const btn of popoverExport.querySelectorAll<HTMLButtonElement>('[data-export-format]')) {
    btn.addEventListener('click', () => {
      const fmt = btn.dataset.exportFormat as 'xmind' | 'mm' | 'md' | 'svg' | 'png'
      void handleExport(fmt)
    })
  }

  // Global keyboard shortcuts (canvas-scoped when not typing in an input/textarea)
  window.addEventListener('keydown', (ev) => {
    const isMod = ev.metaKey || ev.ctrlKey
    const active = document.activeElement
    const isTextField =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement

    if (isMod && ev.key.toLowerCase() === 'f') {
      ev.preventDefault()
      inputSearch.focus()
      inputSearch.select()
      return
    }

    if (isMod && ev.key === '0') {
      ev.preventDefault()
      fitToView()
      return
    }

    if (isMod && ev.key.toLowerCase() === 'z' && !isTextField) {
      ev.preventDefault()
      if (ev.shiftKey) handleRedo()
      else handleUndo()
      return
    }

    if (isMod && ev.key.toLowerCase() === 'y' && !isTextField) {
      ev.preventDefault()
      handleRedo()
      return
    }

    if (ev.key === 'Escape' && !editingNodeId && overlays.handleEscape()) {
      ev.preventDefault()
      viewportEl.focus()
      return
    }

    if (isTextField || editingNodeId) return

    if (ev.key === 'Tab') {
      ev.preventDefault()
      triggerAddChild()
    } else if (ev.key === 'Enter') {
      ev.preventDefault()
      triggerAddSibling()
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      ev.preventDefault()
      triggerDelete()
    } else if (ev.key === ' ') {
      ev.preventDefault()
      const next = toggleCollapseNode(history.value, selectedId)
      if (next) commitDocument(next, selectedId)
    } else if (ev.key === 'F2') {
      ev.preventDefault()
      if (!sync.readOnly) {
        editingNodeId = selectedId
        render()
      }
    } else if (ev.altKey && ev.key === 'ArrowUp') {
      ev.preventDefault()
      const next = reorderSiblingNode(history.value, selectedId, 'up')
      if (next) commitDocument(next, selectedId)
    } else if (ev.altKey && ev.key === 'ArrowDown') {
      ev.preventDefault()
      const next = reorderSiblingNode(history.value, selectedId, 'down')
      if (next) commitDocument(next, selectedId)
    } else if (ev.key === 'Escape') {
      overlays.closeAll()
    }
  })

  // Listen to Orca live theme switches
  orca.on('theme', (theme) => {
    colorScheme = theme.colorScheme
    render()
  })

  // Listen to external document updates (e.g. Orca AI agent edited .mindmap.json)
  sync.onExternalUpdate((incoming, changedIds) => {
    history.pushExternal(incoming)
    aiHighlightedIds = changedIds
    if (aiHighlightTimer !== undefined) window.clearTimeout(aiHighlightTimer)
    aiHighlightTimer = window.setTimeout(() => {
      aiHighlightedIds = new Set<string>()
      render()
    }, 4400)
    statusSyncEl.textContent = 'Synced'
    render()
    if (changedIds.size > 0) {
      showToast(`Live sync: ${changedIds.size} node(s) updated externally`, 'success')
    }
  })

  // Fetch preferred agent info from worker (best effort)
  orca.plugin
    .request('workspace.info')
    .then((info) => {
      aiAgentPill.textContent = info.settings.preferredAgent
    })
    .catch(() => {
      aiAgentPill.textContent = 'Orca Agent'
    })

  // Initial render & fit
  render()
  window.requestAnimationFrame(() => fitToView())
  if (document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (!editingNodeId) render()
    })
  }
}

void main()

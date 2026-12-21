import * as fs from 'node:fs'
import * as path from 'node:path'
import { assert, describe, test } from 'orca/testing'
import {
  computePopoverViewportAdjustment,
  createOverlayController,
  type OverlayElementLike,
  type OverlayEnvironment,
  type RectLike,
  type TriggerElementLike
} from '../editor/overlays.ts'

const rawFilePath = decodeURIComponent(new URL(import.meta.url).pathname)
const normalizedFilePath = /^\/[A-Za-z]:\//.test(rawFilePath) ? rawFilePath.slice(1) : rawFilePath
const TESTS_DIR = path.dirname(normalizedFilePath)
const REPO_ROOT = path.join(TESTS_DIR, '..')
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'editor/index.html')
const STYLES_CSS_PATH = path.join(REPO_ROOT, 'editor/styles.css')

interface FakeNode {
  id: string
  children: FakeNode[]
}

function makeFakeTrigger(id: string): TriggerElementLike & {
  attrs: Record<string, string>
  childNode: FakeNode
  click: (target?: unknown) => void
} {
  const childNode: FakeNode = { id: `${id}-child`, children: [] }
  const attrs: Record<string, string> = {}
  const listeners = new Map<string, Array<(ev: { stopPropagation?: () => void }) => void>>()

  const trigger: TriggerElementLike & {
    attrs: Record<string, string>
    childNode: FakeNode
    click: (target?: unknown) => void
  } = {
    attrs,
    childNode,
    contains(target: unknown): boolean {
      return target === trigger || target === childNode
    },
    setAttribute(name: string, value: string): void {
      attrs[name] = value
    },
    addEventListener(type, listener): void {
      const list = listeners.get(type) ?? []
      list.push(listener)
      listeners.set(type, list)
    },
    removeEventListener(type, listener): void {
      const list = listeners.get(type) ?? []
      listeners.set(
        type,
        list.filter((fn) => fn !== listener)
      )
    },
    click(): void {
      for (const fn of listeners.get('click') ?? []) {
        fn({ stopPropagation: () => {} })
      }
    }
  }
  return trigger
}

function makeFakeOverlay(
  id: string,
  initialHidden: boolean,
  rect: RectLike = { left: 200, right: 456, top: 52, bottom: 320, width: 256, height: 268 }
): OverlayElementLike & {
  innerNode: FakeNode
  style: { right: string; maxHeight: string }
  dispatchClick: (target: unknown) => void
  setRect: (next: RectLike) => void
} {
  let currentRect = rect
  const innerNode: FakeNode = { id: `${id}-inner`, children: [] }
  const listeners = new Map<string, Array<(ev: { target: unknown }) => void>>()

  const overlay: OverlayElementLike & {
    innerNode: FakeNode
    style: { right: string; maxHeight: string }
    dispatchClick: (target: unknown) => void
    setRect: (next: RectLike) => void
  } = {
    hidden: initialHidden,
    innerNode,
    style: { right: '', maxHeight: '' },
    contains(target: unknown): boolean {
      return target === overlay || target === innerNode
    },
    getBoundingClientRect(): RectLike {
      return currentRect
    },
    setRect(next: RectLike): void {
      currentRect = next
    },
    addEventListener(type, listener): void {
      const list = listeners.get(type) ?? []
      list.push(listener)
      listeners.set(type, list)
    },
    removeEventListener(type, listener): void {
      const list = listeners.get(type) ?? []
      listeners.set(
        type,
        list.filter((fn) => fn !== listener)
      )
    },
    dispatchClick(target: unknown): void {
      for (const fn of listeners.get('click') ?? []) {
        fn({ target })
      }
    }
  }

  return overlay
}

function makeFakeEnv(viewport = { width: 1200, height: 800 }): {
  env: OverlayEnvironment
  dispatchDocument: (type: 'mousedown' | 'click', target: unknown) => void
  dispatchResize: () => void
} {
  const docListeners = new Map<string, Array<(ev: { target: unknown }) => void>>()
  const winListeners = new Map<string, Array<() => void>>()

  const env: OverlayEnvironment = {
    getViewportSize: () => viewport,
    addDocumentListener(type, listener): void {
      const list = docListeners.get(type) ?? []
      list.push(listener)
      docListeners.set(type, list)
    },
    removeDocumentListener(type, listener): void {
      const list = docListeners.get(type) ?? []
      docListeners.set(
        type,
        list.filter((fn) => fn !== listener)
      )
    },
    addWindowListener(type, listener): void {
      const list = winListeners.get(type) ?? []
      list.push(listener)
      winListeners.set(type, list)
    },
    removeWindowListener(type, listener): void {
      const list = winListeners.get(type) ?? []
      winListeners.set(
        type,
        list.filter((fn) => fn !== listener)
      )
    }
  }

  return {
    env,
    dispatchDocument(type, target): void {
      for (const fn of docListeners.get(type) ?? []) {
        fn({ target })
      }
    },
    dispatchResize(): void {
      for (const fn of winListeners.get('resize') ?? []) {
        fn()
      }
    }
  }
}

describe('Editor Popovers, Modals & Hidden CSS Regression Suite', () => {
  test('CSS enforces [hidden] display:none !important so display:flex popovers stay hidden', () => {
    const css = fs.readFileSync(STYLES_CSS_PATH, 'utf8')

    // Global [hidden] safeguard must exist and use !important
    assert.match(
      css,
      /(?:^|\n)\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important\s*;?/m,
      'styles.css must define global [hidden] { display: none !important; }'
    )

    // Explicit popover & modal [hidden] safeguards
    assert.match(
      css,
      /\.mm-popover\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important\s*;?/m,
      'styles.css must enforce .mm-popover[hidden] { display: none !important; }'
    )
    assert.match(
      css,
      /\.mm-modal-backdrop\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important\s*;?/m,
      'styles.css must enforce .mm-modal-backdrop[hidden] { display: none !important; }'
    )

    // Ensure no .mm-popover* or .mm-modal* open rule uses display: <non-none> !important
    // which would defeat [hidden] { display: none !important; }
    const ruleRegex = /([^{}]+)\{([^{}]+)\}/g
    let match: RegExpExecArray | null
    while ((match = ruleRegex.exec(css)) !== null) {
      const selector = match[1].trim()
      const body = match[2]
      if (!/\.mm-(popover|modal)/.test(selector)) continue
      if (selector.includes('[hidden]')) continue
      assert.equal(
        /display\s*:\s*(?!none\b)[^;]*!important/i.test(body),
        false,
        `Selector "${selector}" must not use !important on non-none display`
      )
    }

    // Popovers must bound themselves within the viewport
    const popoverBlock = css.match(/\.mm-popover\s*\{([^}]+)\}/)?.[1] ?? ''
    assert.match(popoverBlock, /max-width\s*:/)
    assert.match(popoverBlock, /max-height\s*:/)
    assert.match(popoverBlock, /overflow-y\s*:\s*auto/)
  })

  test('HTML marks every popover and modal hidden by default with accessible trigger attributes', () => {
    const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8')

    // Every element with exact class token mm-popover or mm-modal-backdrop must carry the hidden attribute
    const overlayTagRegex =
      /<div\b[^>]*class="(?:[^"]*\s)?(mm-popover|mm-modal-backdrop)(?:\s[^"]*)?"[^>]*>/g
    const tags = Array.from(html.matchAll(overlayTagRegex)).map((m) => m[0])
    assert.equal(tags.length, 3, 'Expected exactly 3 overlay containers (#popover-ai, #popover-export, #modal-markdown)')

    for (const tag of tags) {
      assert.match(tag, /\bhidden\b/, `Overlay tag must include hidden attribute: ${tag}`)
    }

    assert.match(html, /id="popover-ai"[^>]*\bhidden\b/)
    assert.match(html, /id="popover-export"[^>]*\bhidden\b/)
    assert.match(html, /id="modal-markdown"[^>]*\bhidden\b/)
    assert.match(html, /id="btn-ai-menu"[^>]*aria-expanded="false"/)
    assert.match(html, /id="btn-export-menu"[^>]*aria-expanded="false"/)
  })

  test('every popover and modal starts hidden and toggles, switches, and closes cleanly', () => {
    const btnAi = makeFakeTrigger('btn-ai')
    const btnExport = makeFakeTrigger('btn-export')
    // Intentionally pass initialHidden = false to verify controller enforces hidden-on-init
    const popAi = makeFakeOverlay('popover-ai', false)
    const popExport = makeFakeOverlay('popover-export', false)
    const modalMd = makeFakeOverlay('modal-md', false)
    const fakeEnv = makeFakeEnv({ width: 1200, height: 800 })
    const canvasNode: FakeNode = { id: 'canvas-node', children: [] }

    const controller = createOverlayController({
      popovers: [
        { id: 'ai', trigger: btnAi, popover: popAi },
        { id: 'export', trigger: btnExport, popover: popExport }
      ],
      modals: [{ id: 'markdown', backdrop: modalMd }],
      env: fakeEnv.env
    })

    // 1. All overlays hidden by default
    assert.equal(popAi.hidden, true)
    assert.equal(popExport.hidden, true)
    assert.equal(modalMd.hidden, true)
    assert.equal(btnAi.attrs['aria-expanded'], 'false')
    assert.equal(btnExport.attrs['aria-expanded'], 'false')
    assert.equal(controller.hasOpenOverlay(), false)

    // 2. Toggle Export popover open & closed (including clicking child icon inside trigger)
    fakeEnv.dispatchDocument('mousedown', btnExport.childNode)
    btnExport.click()
    assert.equal(popExport.hidden, false)
    assert.equal(popAi.hidden, true)
    assert.equal(btnExport.attrs['aria-expanded'], 'true')

    // Clicking inside Export popover keeps it open
    fakeEnv.dispatchDocument('mousedown', popExport.innerNode)
    fakeEnv.dispatchDocument('click', popExport.innerNode)
    assert.equal(popExport.hidden, false)

    // Clicking Export trigger child again toggles it closed
    fakeEnv.dispatchDocument('mousedown', btnExport.childNode)
    btnExport.click()
    assert.equal(popExport.hidden, true)
    assert.equal(btnExport.attrs['aria-expanded'], 'false')

    // 3. Opening one popover automatically closes any other open popover
    btnExport.click()
    assert.equal(popExport.hidden, false)
    fakeEnv.dispatchDocument('mousedown', btnAi.childNode)
    btnAi.click()
    assert.equal(popAi.hidden, false)
    assert.equal(popExport.hidden, true)
    assert.equal(btnAi.attrs['aria-expanded'], 'true')
    assert.equal(btnExport.attrs['aria-expanded'], 'false')

    // 4. Outside mousedown/click on canvas closes open popover
    fakeEnv.dispatchDocument('mousedown', canvasNode)
    assert.equal(popAi.hidden, true)
    assert.equal(btnAi.attrs['aria-expanded'], 'false')

    // 5. Escape closes open popover
    btnExport.click()
    assert.equal(popExport.hidden, false)
    assert.equal(controller.handleEscape(), true)
    assert.equal(popExport.hidden, true)
    assert.equal(controller.handleEscape(), false)

    // 6. Opening modal closes any open popover; clicking modal dialog keeps it open; backdrop click & Escape close it
    btnAi.click()
    assert.equal(popAi.hidden, false)
    controller.openModal('markdown')
    assert.equal(popAi.hidden, true)
    assert.equal(modalMd.hidden, false)

    // Click inside modal dialog body does not close it
    modalMd.dispatchClick(modalMd.innerNode)
    assert.equal(modalMd.hidden, false)

    // Click on backdrop closes modal
    modalMd.dispatchClick(modalMd)
    assert.equal(modalMd.hidden, true)

    // Escape closes modal even when focus is inside modal textarea
    controller.openModal('markdown')
    assert.equal(modalMd.hidden, false)
    assert.equal(controller.handleEscape(), true)
    assert.equal(modalMd.hidden, true)

    controller.dispose()
  })

  test('clamps popover horizontal and vertical bounds within narrow/short viewports', () => {
    // Popover anchored too far left on a narrow 420px pane (left = -40, right = 308)
    const leftOverflow = computePopoverViewportAdjustment(
      { left: -40, right: 308, top: 52, bottom: 480, width: 348, height: 428 },
      420,
      400,
      8
    )
    assert.equal(leftOverflow.rightOffsetPx, -48)
    assert.equal(leftOverflow.maxHeightPx, 336)

    // Popover overflowing right edge
    const rightOverflow = computePopoverViewportAdjustment(
      { left: 300, right: 556, top: 52, bottom: 320, width: 256, height: 268 },
      500,
      700,
      8
    )
    assert.equal(rightOverflow.rightOffsetPx, 64)
    assert.equal(rightOverflow.maxHeightPx, 636)

    // Popover already cleanly inside viewport -> no horizontal shift
    const fits = computePopoverViewportAdjustment(
      { left: 800, right: 1056, top: 52, bottom: 320, width: 256, height: 268 },
      1280,
      800,
      8
    )
    assert.equal(fits.rightOffsetPx, 0)
    assert.equal(fits.maxHeightPx, 736)

    // Integration: controller applies clamped style on open and resets on close
    const btnAi = makeFakeTrigger('btn-ai')
    const popAi = makeFakeOverlay('popover-ai', true, {
      left: -32,
      right: 316,
      top: 52,
      bottom: 420,
      width: 348,
      height: 368
    })
    const fakeEnv = makeFakeEnv({ width: 420, height: 360 })
    const controller = createOverlayController({
      popovers: [{ id: 'ai', trigger: btnAi, popover: popAi }],
      modals: [],
      env: fakeEnv.env
    })

    btnAi.click()
    assert.equal(popAi.style.right, '-40px')
    assert.equal(popAi.style.maxHeight, '296px')

    controller.closePopovers()
    assert.equal(popAi.style.right, '')
    assert.equal(popAi.style.maxHeight, '')
    controller.dispose()
  })
})

export interface RectLike {
  left: number
  right: number
  top: number
  bottom: number
  width: number
  height: number
}

export interface OverlayElementLike {
  hidden: boolean | string
  style?: {
    right?: string
    maxHeight?: string
  }
  contains(target: unknown): boolean
  getBoundingClientRect?: () => RectLike
  addEventListener?: (type: string, listener: (ev: { target: unknown }) => void) => void
  removeEventListener?: (type: string, listener: (ev: { target: unknown }) => void) => void
}

export interface TriggerElementLike {
  contains(target: unknown): boolean
  setAttribute?: (name: string, value: string) => void
  addEventListener?: (
    type: string,
    listener: (ev: { stopPropagation?: () => void }) => void
  ) => void
  removeEventListener?: (
    type: string,
    listener: (ev: { stopPropagation?: () => void }) => void
  ) => void
}

export interface PopoverEntry<K extends string = string> {
  id: K
  trigger: TriggerElementLike
  popover: OverlayElementLike
}

export interface ModalEntry<M extends string = string> {
  id: M
  backdrop: OverlayElementLike
  onClose?: () => void
}

export interface OverlayEnvironment {
  getViewportSize?: () => { width: number; height: number }
  addDocumentListener?: (
    type: string,
    listener: (ev: { target: unknown }) => void,
    capture?: boolean
  ) => void
  removeDocumentListener?: (
    type: string,
    listener: (ev: { target: unknown }) => void,
    capture?: boolean
  ) => void
  addWindowListener?: (type: string, listener: () => void) => void
  removeWindowListener?: (type: string, listener: () => void) => void
}

export interface OverlayController<K extends string, M extends string> {
  openPopover(id: K): void
  togglePopover(id: K): void
  closePopovers(): void
  openModal(id: M): void
  closeModal(id: M): void
  closeModals(): void
  closeAll(): void
  hasOpenPopover(): boolean
  hasOpenModal(): boolean
  hasOpenOverlay(): boolean
  handleOutsideInteraction(target: unknown): boolean
  handleEscape(): boolean
  repositionOpenPopover(): void
  dispose(): void
}

export function computePopoverViewportAdjustment(
  rect: RectLike,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8
): { rightOffsetPx: number; maxHeightPx: number | null } {
  let rightOffsetPx = 0
  if (rect.width > 0 && viewportWidth > 0) {
    if (rect.left < margin) {
      const neededShiftRight = margin - rect.left
      const maxShiftRight = Math.max(0, viewportWidth - margin - rect.right)
      const shiftRight = Math.min(neededShiftRight, maxShiftRight)
      rightOffsetPx = -Math.round(shiftRight)
    } else if (rect.right > viewportWidth - margin) {
      const neededShiftLeft = rect.right - (viewportWidth - margin)
      rightOffsetPx = Math.round(neededShiftLeft)
    }
  }

  let maxHeightPx: number | null = null
  if (viewportHeight > 0 && rect.top >= 0) {
    maxHeightPx = Math.max(160, Math.floor(viewportHeight - rect.top - Math.max(margin, 12)))
  }

  return { rightOffsetPx, maxHeightPx }
}

export function createOverlayController<K extends string, M extends string>(options: {
  popovers: ReadonlyArray<PopoverEntry<K>>
  modals: ReadonlyArray<ModalEntry<M>>
  env?: OverlayEnvironment
}): OverlayController<K, M> {
  const { popovers, modals } = options
  const env: OverlayEnvironment = options.env ?? {
    getViewportSize: () => ({
      width: typeof window !== 'undefined' ? window.innerWidth : 0,
      height: typeof window !== 'undefined' ? window.innerHeight : 0
    }),
    addDocumentListener: (type, listener, capture) => {
      if (typeof document !== 'undefined') {
        document.addEventListener(type, listener as EventListener, capture)
      }
    },
    removeDocumentListener: (type, listener, capture) => {
      if (typeof document !== 'undefined') {
        document.removeEventListener(type, listener as EventListener, capture)
      }
    },
    addWindowListener: (type, listener) => {
      if (typeof window !== 'undefined') {
        window.addEventListener(type, listener)
      }
    },
    removeWindowListener: (type, listener) => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(type, listener)
      }
    }
  }

  const popoverMap = new Map<K, PopoverEntry<K>>()
  for (const entry of popovers) {
    popoverMap.set(entry.id, entry)
  }

  const modalMap = new Map<M, ModalEntry<M>>()
  for (const entry of modals) {
    modalMap.set(entry.id, entry)
  }

  function resetPopoverPosition(popover: OverlayElementLike): void {
    if (!popover.style) return
    popover.style.right = ''
    popover.style.maxHeight = ''
  }

  function positionPopoverWithinViewport(popover: OverlayElementLike): void {
    if (popover.hidden || !popover.style || !popover.getBoundingClientRect) return
    resetPopoverPosition(popover)
    const viewport = env.getViewportSize?.()
    if (!viewport || viewport.width <= 0 || viewport.height <= 0) return

    const rect = popover.getBoundingClientRect()
    const { rightOffsetPx, maxHeightPx } = computePopoverViewportAdjustment(
      rect,
      viewport.width,
      viewport.height
    )
    if (rightOffsetPx !== 0) {
      popover.style.right = `${rightOffsetPx}px`
    }
    if (maxHeightPx !== null) {
      popover.style.maxHeight = `${maxHeightPx}px`
    }
  }

  function setPopoverOpen(entry: PopoverEntry<K>, open: boolean): void {
    entry.popover.hidden = !open
    entry.trigger.setAttribute?.('aria-expanded', String(open))
    if (open) {
      positionPopoverWithinViewport(entry.popover)
    } else {
      resetPopoverPosition(entry.popover)
    }
  }

  function closePopovers(): void {
    for (const entry of popovers) {
      setPopoverOpen(entry, false)
    }
  }

  function closeModal(id: M): void {
    const entry = modalMap.get(id)
    if (!entry) return
    const wasOpen = !entry.backdrop.hidden
    entry.backdrop.hidden = true
    if (wasOpen) entry.onClose?.()
  }

  function closeModals(): void {
    for (const entry of modals) {
      closeModal(entry.id)
    }
  }

  function closeAll(): void {
    closePopovers()
    closeModals()
  }

  function openPopover(id: K): void {
    const target = popoverMap.get(id)
    if (!target) return
    closeModals()
    closePopovers()
    setPopoverOpen(target, true)
  }

  function togglePopover(id: K): void {
    const target = popoverMap.get(id)
    if (!target) return
    const willOpen = Boolean(target.popover.hidden)
    closeModals()
    closePopovers()
    if (willOpen) {
      setPopoverOpen(target, true)
    }
  }

  function openModal(id: M): void {
    const target = modalMap.get(id)
    if (!target) return
    closePopovers()
    closeModals()
    target.backdrop.hidden = false
  }

  function hasOpenPopover(): boolean {
    return popovers.some((entry) => !entry.popover.hidden)
  }

  function hasOpenModal(): boolean {
    return modals.some((entry) => !entry.backdrop.hidden)
  }

  function hasOpenOverlay(): boolean {
    return hasOpenPopover() || hasOpenModal()
  }

  function handleOutsideInteraction(target: unknown): boolean {
    let closedAny = false
    for (const entry of popovers) {
      if (entry.popover.hidden) continue
      const insidePopover = entry.popover.contains(target)
      const insideTrigger = entry.trigger.contains(target)
      if (!insidePopover && !insideTrigger) {
        setPopoverOpen(entry, false)
        closedAny = true
      }
    }
    return closedAny
  }

  function handleEscape(): boolean {
    if (hasOpenModal()) {
      closeModals()
      return true
    }
    if (hasOpenPopover()) {
      closePopovers()
      return true
    }
    return false
  }

  function repositionOpenPopover(): void {
    for (const entry of popovers) {
      if (!entry.popover.hidden) {
        positionPopoverWithinViewport(entry.popover)
      }
    }
  }

  // Enforce hidden-by-default invariant on startup for all popovers and modals
  closeAll()

  const triggerHandlers: Array<{
    trigger: TriggerElementLike
    handler: (ev: { stopPropagation?: () => void }) => void
  }> = []

  for (const entry of popovers) {
    const handler = (ev: { stopPropagation?: () => void }): void => {
      ev.stopPropagation?.()
      togglePopover(entry.id)
    }
    entry.trigger.addEventListener?.('click', handler)
    triggerHandlers.push({ trigger: entry.trigger, handler })
  }

  const backdropHandlers: Array<{
    backdrop: OverlayElementLike
    handler: (ev: { target: unknown }) => void
  }> = []

  for (const entry of modals) {
    const handler = (ev: { target: unknown }): void => {
      if (ev.target === entry.backdrop) {
        closeModal(entry.id)
      }
    }
    entry.backdrop.addEventListener?.('click', handler)
    backdropHandlers.push({ backdrop: entry.backdrop, handler })
  }

  const onDocumentMouseDown = (ev: { target: unknown }): void => {
    handleOutsideInteraction(ev.target)
  }
  const onDocumentClick = (ev: { target: unknown }): void => {
    handleOutsideInteraction(ev.target)
  }
  const onWindowResize = (): void => {
    repositionOpenPopover()
  }

  env.addDocumentListener?.('mousedown', onDocumentMouseDown, true)
  env.addDocumentListener?.('click', onDocumentClick, false)
  env.addWindowListener?.('resize', onWindowResize)

  function dispose(): void {
    for (const { trigger, handler } of triggerHandlers) {
      trigger.removeEventListener?.('click', handler)
    }
    for (const { backdrop, handler } of backdropHandlers) {
      backdrop.removeEventListener?.('click', handler)
    }
    env.removeDocumentListener?.('mousedown', onDocumentMouseDown, true)
    env.removeDocumentListener?.('click', onDocumentClick, false)
    env.removeWindowListener?.('resize', onWindowResize)
  }

  return {
    openPopover,
    togglePopover,
    closePopovers,
    openModal,
    closeModal,
    closeModals,
    closeAll,
    hasOpenPopover,
    hasOpenModal,
    hasOpenOverlay,
    handleOutsideInteraction,
    handleEscape,
    repositionOpenPopover,
    dispose
  }
}

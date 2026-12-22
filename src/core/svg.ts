import { computeLayout, getNodeMetrics, LAYOUT_CONSTANTS } from './layout.ts'
import type { MindMapDocument } from './schema.ts'
import { resolveThemePalette } from './themes.ts'

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Generates a standalone, self-contained SVG string with resolved hex colors,
 * clean viewBox, dot grid, curved Bezier branches, icons, wrapped multi-line text,
 * multi-row tags, notes indicators, and collapsed branch count badges.
 * Opens cleanly in browsers, Figma, Illustrator, and renders to 2x PNG via Canvas.
 */
export function exportMindMapToSvg(
  doc: MindMapDocument,
  colorScheme: 'light' | 'dark' = 'dark',
  padding = 56
): string {
  const palette = resolveThemePalette(doc.theme, colorScheme)
  const layout = computeLayout(doc, colorScheme)

  const minX = Math.floor(layout.bounds.minX - padding)
  const minY = Math.floor(layout.bounds.minY - padding)
  const width = Math.ceil(layout.bounds.width + padding * 2)
  const height = Math.ceil(layout.bounds.height + padding * 2)

  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}">`
  )
  parts.push(`<title>${escapeXml(doc.title)}</title>`)
  parts.push(`<defs>`)
  parts.push(
    `<pattern id="mm-dot-grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="${escapeXml(palette.canvasDot)}" opacity="0.45" /></pattern>`
  )
  parts.push(
    `<filter id="mm-shadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000000" flood-opacity="${palette.isDark ? '0.35' : '0.1'}" /></filter>`
  )
  parts.push(`</defs>`)

  // Canvas background
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${escapeXml(palette.canvasBg)}" />`)
  parts.push(`<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="url(#mm-dot-grid)" />`)

  // Edges
  parts.push(`<g class="mm-edges" fill="none" stroke-linecap="round">`)
  for (const edge of layout.edges) {
    parts.push(
      `<path d="${edge.path}" stroke="${escapeXml(edge.color)}" stroke-width="${edge.strokeWidth}" opacity="0.88" />`
    )
  }
  parts.push(`</g>`)

  // Nodes
  parts.push(`<g class="mm-nodes" font-family="${escapeXml(palette.fontFamily)}">`)
  for (const item of layout.nodes) {
    const isRoot = item.depth === 0
    const isPrimary = item.depth === 1
    const metrics = getNodeMetrics(item.depth)
    const fill = isRoot ? palette.rootBg : palette.nodeBg
    const stroke = isRoot ? palette.rootBorder : isPrimary ? item.branchColor : palette.nodeBorder
    const textColor = isRoot ? palette.rootText : palette.nodeText
    const insetX = metrics.borderWidth + metrics.padX
    const insetY = metrics.borderWidth + metrics.padY

    parts.push(`<g data-node-id="${escapeXml(item.id)}">`)
    parts.push(
      `<rect x="${item.x.toFixed(1)}" y="${item.y.toFixed(1)}" width="${item.width}" height="${item.height}" rx="${metrics.borderRadius}" ry="${metrics.borderRadius}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${metrics.borderWidth}" filter="url(#mm-shadow)" />`
    )

    // Left accent bar for deeper nodes (depth >= 2)
    if (item.depth >= 2) {
      parts.push(
        `<rect x="${(item.x + 2).toFixed(1)}" y="${(item.y + 6).toFixed(1)}" width="3.5" height="${Math.max(8, item.height - 12)}" rx="2" fill="${escapeXml(item.branchColor)}" />`
      )
    }

    let textStartX = item.x + insetX
    const firstLineBaselineY = item.y + insetY + item.fontSize * 0.88
    if (item.node.icon) {
      parts.push(
        `<text x="${textStartX.toFixed(1)}" y="${firstLineBaselineY.toFixed(1)}" font-size="${item.fontSize + 1}">${escapeXml(item.node.icon)}</text>`
      )
      textStartX += metrics.iconSlotWidth
    }

    // Wrapped text lines
    for (let i = 0; i < item.lines.length; i++) {
      const ly = firstLineBaselineY + i * item.lineHeight
      parts.push(
        `<text x="${textStartX.toFixed(1)}" y="${ly.toFixed(1)}" fill="${escapeXml(textColor)}" font-size="${item.fontSize}" font-weight="${item.fontWeight}">${escapeXml(item.lines[i])}</text>`
      )
    }

    // Trailing note indicator
    if (item.node.note) {
      const noteX = item.x + item.width - insetX - 13
      parts.push(
        `<text x="${noteX.toFixed(1)}" y="${firstLineBaselineY.toFixed(1)}" font-size="11" opacity="0.72">📝</text>`
      )
    }

    // Multi-row tags (using exact rows computed by layout engine)
    if (item.tagRows.length > 0) {
      const tagsStartY =
        item.y + insetY + item.lines.length * item.lineHeight + LAYOUT_CONSTANTS.TAG_MARGIN_TOP
      const pillH = LAYOUT_CONSTANTS.TAG_PILL_HEIGHT - 2
      for (let rowIdx = 0; rowIdx < item.tagRows.length; rowIdx++) {
        const row = item.tagRows[rowIdx]
        let tagX = item.x + insetX
        const tagY =
          tagsStartY + rowIdx * (LAYOUT_CONSTANTS.TAG_PILL_HEIGHT + LAYOUT_CONSTANTS.TAG_GAP_Y)
        for (const pill of row) {
          const maxAvail = item.x + item.width - insetX - tagX
          const drawW = Math.min(pill.width, Math.max(24, maxAvail))
          parts.push(
            `<rect x="${tagX.toFixed(1)}" y="${tagY.toFixed(1)}" width="${drawW.toFixed(1)}" height="${pillH}" rx="${(pillH / 2).toFixed(1)}" fill="${escapeXml(palette.badgeBg)}" />`
          )
          parts.push(
            `<text x="${(tagX + 6).toFixed(1)}" y="${(tagY + pillH - 4.5).toFixed(1)}" fill="${escapeXml(palette.badgeText)}" font-size="10" font-weight="500">${escapeXml(pill.text)}</text>`
          )
          tagX += drawW + LAYOUT_CONSTANTS.TAG_GAP_X
        }
      }
    }

    // Collapsed children count badge (aligned cleanly with branch direction)
    if (item.hiddenCount > 0) {
      const bx =
        item.side === 'left'
          ? item.x - 16
          : item.side === 'down'
            ? item.x + item.width / 2
            : item.x + item.width + 16
      const by =
        item.side === 'down'
          ? item.y + item.height + 16
          : item.y + item.height / 2
      parts.push(
        `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="11" fill="${escapeXml(item.branchColor)}" />`
      )
      parts.push(
        `<text x="${bx.toFixed(1)}" y="${(by + 3.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="700">+${item.hiddenCount}</text>`
      )
    }

    parts.push(`</g>`)
  }
  parts.push(`</g>`)
  parts.push(`</svg>`)

  return parts.join('\n')
}

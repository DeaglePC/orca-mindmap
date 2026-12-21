import { computeLayout } from './layout.ts'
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
 * clean viewBox, dot grid, curved Bezier branches, icons, tags, and notes badges.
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
    const radius = isRoot ? 16 : isPrimary ? 12 : 9
    const fill = isRoot ? palette.rootBg : palette.nodeBg
    const stroke = isRoot ? palette.rootBorder : isPrimary ? item.branchColor : palette.nodeBorder
    const strokeWidth = isRoot ? 2.2 : isPrimary ? 2 : 1.3
    const textColor = isRoot ? palette.rootText : palette.nodeText
    const padX = isRoot ? 22 : isPrimary ? 16 : 13
    const padY = isRoot ? 14 : isPrimary ? 10 : 8
    const lineHeight = Math.round(item.fontSize * 1.42)

    parts.push(`<g data-node-id="${escapeXml(item.id)}">`)
    parts.push(
      `<rect x="${item.x.toFixed(1)}" y="${item.y.toFixed(1)}" width="${item.width}" height="${item.height}" rx="${radius}" ry="${radius}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${strokeWidth}" filter="url(#mm-shadow)" />`
    )

    // Left accent bar for deeper nodes (depth >= 2)
    if (item.depth >= 2) {
      parts.push(
        `<rect x="${(item.x + 2).toFixed(1)}" y="${(item.y + 6).toFixed(1)}" width="3.5" height="${Math.max(8, item.height - 12)}" rx="2" fill="${escapeXml(item.branchColor)}" />`
      )
    }

    let textStartX = item.x + padX
    if (item.node.icon) {
      const iconY = item.y + padY + item.fontSize * 0.92
      parts.push(
        `<text x="${textStartX.toFixed(1)}" y="${iconY.toFixed(1)}" font-size="${item.fontSize + 1}">${escapeXml(item.node.icon)}</text>`
      )
      textStartX += 24
    }

    // Text lines
    const fontWeight = isRoot ? 700 : isPrimary ? 600 : 500
    for (let i = 0; i < item.lines.length; i++) {
      const ly = item.y + padY + item.fontSize * 0.92 + i * lineHeight
      parts.push(
        `<text x="${textStartX.toFixed(1)}" y="${ly.toFixed(1)}" fill="${escapeXml(textColor)}" font-size="${item.fontSize}" font-weight="${fontWeight}">${escapeXml(item.lines[i])}</text>`
      )
    }

    // Tags row
    if (item.node.tags && item.node.tags.length > 0) {
      let tagX = item.x + padX
      const tagY = item.y + item.height - 20
      for (const tag of item.node.tags.slice(0, 4)) {
        const tagW = Math.max(30, Math.min(90, tag.length * 7.5 + 14))
        if (tagX + tagW > item.x + item.width - 8) break
        parts.push(
          `<rect x="${tagX.toFixed(1)}" y="${tagY.toFixed(1)}" width="${tagW.toFixed(1)}" height="15" rx="7.5" fill="${escapeXml(palette.badgeBg)}" />`
        )
        parts.push(
          `<text x="${(tagX + 7).toFixed(1)}" y="${(tagY + 11).toFixed(1)}" fill="${escapeXml(palette.badgeText)}" font-size="10" font-weight="500">${escapeXml(tag)}</text>`
        )
        tagX += tagW + 5
      }
    }

    // Collapsed children count badge
    if (item.hiddenCount > 0) {
      const bx = item.side === 'left' ? item.x - 16 : item.x + item.width + 16
      const by = item.y + item.height / 2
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

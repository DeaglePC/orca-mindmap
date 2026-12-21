import { exportMindMapToMarkdown } from './markdown.ts'
import type { MindMapDocument, MindMapNode } from './schema.ts'
import { exportMindMapToSvg } from './svg.ts'
import { resolveThemePalette } from './themes.ts'
import { buildZip } from './zip.ts'

export { exportMindMapToMarkdown, exportMindMapToSvg }

interface XMindTopic {
  id: string
  class: 'topic'
  title: string
  structureClass?: string
  branch?: 'folded'
  labels?: string[]
  notes?: {
    plain: {
      content: string
    }
  }
  style?: {
    id: string
    properties: Record<string, string>
  }
  children?: {
    attached: XMindTopic[]
  }
}

interface XMindSheet {
  id: string
  class: 'sheet'
  title: string
  rootTopic: XMindTopic
  topicPositioning: 'fixed'
  theme: {
    id: string
    map: {
      id: string
      properties: Record<string, string>
    }
    centralTopic: {
      id: string
      properties: Record<string, string>
    }
    mainTopic: {
      id: string
      properties: Record<string, string>
    }
  }
}

function mapLayoutToXMindStructure(layout: MindMapDocument['layout']): string {
  switch (layout) {
    case 'logical-right':
      return 'org.xmind.ui.logic.right'
    case 'org-down':
      return 'org.xmind.ui.org-chart.down'
    default:
      return 'org.xmind.ui.map.unbalanced'
  }
}

function toXMindTopic(node: MindMapNode, depth: number, layout: MindMapDocument['layout']): XMindTopic {
  const title = node.icon ? `${node.icon} ${node.text}` : node.text
  const topic: XMindTopic = {
    id: node.id,
    class: 'topic',
    title
  }

  if (depth === 0) {
    topic.structureClass = mapLayoutToXMindStructure(layout)
  }

  if (node.collapsed && node.children.length > 0) {
    topic.branch = 'folded'
  }

  if (node.tags && node.tags.length > 0) {
    topic.labels = [...node.tags]
  }

  if (node.note && node.note.trim().length > 0) {
    topic.notes = {
      plain: {
        content: node.note
      }
    }
  }

  if (node.color) {
    topic.style = {
      id: `style-${node.id}`,
      properties: {
        'line-color': node.color,
        'border-line-color': node.color
      }
    }
  }

  if (node.children.length > 0) {
    topic.children = {
      attached: node.children.map((child) => toXMindTopic(child, depth + 1, layout))
    }
  }

  return topic
}

/**
 * Exports a MindMapDocument as a standard XMind Zen / XMind 2020+ `.xmind` ZIP workbook.
 * Contains `content.json`, `manifest.json`, and `metadata.json`.
 */
export function exportMindMapToXMind(
  doc: MindMapDocument,
  colorScheme: 'light' | 'dark' = 'light'
): ArrayBuffer {
  const palette = resolveThemePalette(doc.theme, colorScheme)
  const sheetId = `sheet-${doc.root.id}`

  const sheet: XMindSheet = {
    id: sheetId,
    class: 'sheet',
    title: doc.title || doc.root.text,
    rootTopic: toXMindTopic(doc.root, 0, doc.layout),
    topicPositioning: 'fixed',
    theme: {
      id: `theme-${doc.theme}`,
      map: {
        id: `map-style-${doc.theme}`,
        properties: {
          'svg:fill': palette.canvasBg,
          'multi-line-colors': palette.branchColors.join(' ')
        }
      },
      centralTopic: {
        id: `central-style-${doc.theme}`,
        properties: {
          'svg:fill': palette.rootBg,
          'fo:color': palette.rootText
        }
      },
      mainTopic: {
        id: `main-style-${doc.theme}`,
        properties: {
          'svg:fill': palette.nodeBg,
          'fo:color': palette.nodeText
        }
      }
    }
  }

  const contentJson = JSON.stringify([sheet], null, 2)
  const manifestJson = JSON.stringify(
    {
      'file-entries': {
        'content.json': {},
        'metadata.json': {}
      }
    },
    null,
    2
  )
  const metadataJson = JSON.stringify(
    {
      creator: {
        name: 'MindMap Studio for Orca',
        version: '0.1.0'
      },
      activeSheetId: sheetId,
      dataStructureVersion: '2'
    },
    null,
    2
  )

  return buildZip([
    { name: 'content.json', data: contentJson },
    { name: 'manifest.json', data: manifestJson },
    { name: 'metadata.json', data: metadataJson }
  ])
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/\r?\n/g, '&#xa;')
}

function escapeHtmlBody(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Exports a MindMapDocument as a valid FreeMind `.mm` XML (`<map version="1.0.1">`).
 */
export function exportMindMapToFreeMind(doc: MindMapDocument): string {
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<map version="1.0.1">']

  const writeNode = (node: MindMapNode, depth: number, indent: string, position?: 'left' | 'right'): void => {
    const label = node.icon ? `${node.icon} ${node.text}` : node.text
    const attrs: string[] = [
      `ID="${escapeXmlAttr(node.id)}"`,
      `TEXT="${escapeXmlAttr(label)}"`
    ]
    if (position) attrs.push(`POSITION="${position}"`)
    if (node.color) attrs.push(`COLOR="${escapeXmlAttr(node.color)}"`)
    if (node.collapsed && node.children.length > 0) attrs.push(`FOLDED="true"`)

    const hasInner = Boolean(node.note || (node.tags && node.tags.length > 0) || node.children.length > 0)
    if (!hasInner) {
      lines.push(`${indent}<node ${attrs.join(' ')} />`)
      return
    }

    lines.push(`${indent}<node ${attrs.join(' ')}>`)

    if (node.color) {
      lines.push(`${indent}  <edge COLOR="${escapeXmlAttr(node.color)}" />`)
    }

    if (node.tags && node.tags.length > 0) {
      for (const tag of node.tags) {
        lines.push(`${indent}  <attribute NAME="tag" VALUE="${escapeXmlAttr(tag)}" />`)
      }
    }

    if (node.note && node.note.trim().length > 0) {
      const paragraphs = node.note
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => `<p>${escapeHtmlBody(line)}</p>`)
        .join('')
      lines.push(`${indent}  <richcontent TYPE="NOTE"><html><body>${paragraphs}</body></html></richcontent>`)
    }

    node.children.forEach((child, idx) => {
      const childPos =
        depth === 0 && doc.layout === 'balanced'
          ? idx % 2 === 0
            ? 'right'
            : 'left'
          : depth === 0
            ? 'right'
            : undefined
      writeNode(child, depth + 1, `${indent}  `, childPos)
    })

    lines.push(`${indent}</node>`)
  }

  writeNode(doc.root, 0, '  ')
  lines.push('</map>')
  return `${lines.join('\n')}\n`
}

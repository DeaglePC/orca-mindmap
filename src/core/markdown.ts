import {
  createNodeId,
  type MindMapDocument,
  type MindMapLayoutId,
  type MindMapNode,
  type MindMapThemeId
} from './schema.ts'

interface StackFrame {
  level: number
  node: MindMapNode
}

function stripInlineTags(raw: string): { text: string; tags?: string[] } {
  const tags: string[] = []
  const cleaned = raw
    .replace(/\s+#([A-Za-z0-9_\u4e00-\u9fff-]+)/g, (_m, tag: string) => {
      tags.push(tag)
      return ''
    })
    .trim()
  return tags.length > 0 ? { text: cleaned || raw.trim(), tags } : { text: raw.trim() }
}

/**
 * Parses a Markdown heading + bullet outline into a hierarchical list of MindMapNodes.
 * Supports `#` headings, nested `-` / `*` / `+` / `1.` lists, and `>` note lines.
 */
export function parseMarkdownOutline(markdown: string): MindMapNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const roots: MindMapNode[] = []
  const stack: StackFrame[] = []
  let lastHeadingLevel = 0
  let lastNode: MindMapNode | null = null

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    // Blockquote note attached to most recent node
    const noteMatch = trimmed.match(/^>\s?(.*)$/)
    if (noteMatch && lastNode) {
      const noteText = noteMatch[1].trim()
      if (noteText) {
        lastNode.note = lastNode.note ? `${lastNode.note}\n${noteText}` : noteText
      }
      continue
    }

    // Markdown heading: # .. ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const { text, tags } = stripInlineTags(headingMatch[2])
      const node: MindMapNode = { id: createNodeId(), text, children: [] }
      if (tags) node.tags = tags

      while (stack.length > 0 && stack[stack.length - 1].level >= level) {
        stack.pop()
      }
      if (stack.length === 0) {
        roots.push(node)
      } else {
        stack[stack.length - 1].node.children.push(node)
      }
      stack.push({ level, node })
      lastHeadingLevel = level
      lastNode = node
      continue
    }

    // Bullet or numbered list item
    const listMatch = rawLine.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/)
    if (listMatch) {
      const indentCols = listMatch[1].replace(/\t/g, '  ').length
      const listDepth = Math.floor(indentCols / 2) + 1
      const level = lastHeadingLevel + 10 + listDepth
      const { text, tags } = stripInlineTags(listMatch[2])
      const node: MindMapNode = { id: createNodeId(), text, children: [] }
      if (tags) node.tags = tags

      while (stack.length > 0 && stack[stack.length - 1].level >= level) {
        stack.pop()
      }
      if (stack.length === 0) {
        roots.push(node)
      } else {
        stack[stack.length - 1].node.children.push(node)
      }
      stack.push({ level, node })
      lastNode = node
      continue
    }

    // Plain fallback line: attach as a top-level topic or note
    const { text, tags } = stripInlineTags(trimmed)
    if (roots.length === 0) {
      const node: MindMapNode = { id: createNodeId(), text, children: [] }
      if (tags) node.tags = tags
      roots.push(node)
      stack.push({ level: 1, node })
      lastHeadingLevel = 1
      lastNode = node
    } else if (lastNode) {
      lastNode.note = lastNode.note ? `${lastNode.note}\n${trimmed}` : trimmed
    }
  }

  return roots
}

export function importMarkdownAsDocument(
  markdown: string,
  options?: {
    fallbackTitle?: string
    theme?: MindMapThemeId
    layout?: MindMapLayoutId
  }
): MindMapDocument {
  const nodes = parseMarkdownOutline(markdown)
  const theme = options?.theme ?? 'orca-adaptive'
  const layout = options?.layout ?? 'balanced'
  const fallbackTitle = options?.fallbackTitle ?? 'Imported Mind Map'

  let root: MindMapNode
  if (nodes.length === 0) {
    root = { id: 'root', text: fallbackTitle, children: [] }
  } else if (nodes.length === 1) {
    root = { ...nodes[0], id: 'root' }
  } else {
    root = {
      id: 'root',
      text: fallbackTitle,
      children: nodes
    }
  }

  return {
    schemaVersion: 1,
    title: root.text,
    theme,
    layout,
    updatedAt: new Date().toISOString(),
    root
  }
}

/**
 * Exports a MindMapDocument as a clean `#` / `-` Markdown outline compatible with
 * XMind Markdown import, Markmap, and Obsidian.
 */
export function exportMindMapToMarkdown(doc: MindMapDocument): string {
  const lines: string[] = []

  const formatLabel = (node: MindMapNode): string => {
    const parts: string[] = []
    if (node.icon) parts.push(node.icon)
    parts.push(node.text)
    if (node.tags && node.tags.length > 0) {
      parts.push(...node.tags.map((t) => `#${t.replace(/\s+/g, '-')}`))
    }
    return parts.join(' ')
  }

  const pushNotes = (note: string | undefined, prefix: string): void => {
    if (!note || !note.trim()) return
    for (const line of note.replace(/\r\n/g, '\n').split('\n')) {
      lines.push(`${prefix}> ${line}`)
    }
  }

  // Root as H1
  lines.push(`# ${formatLabel(doc.root)}`)
  pushNotes(doc.root.note, '')
  lines.push('')

  const walk = (node: MindMapNode, depth: number): void => {
    if (depth === 1) {
      lines.push(`## ${formatLabel(node)}`)
      pushNotes(node.note, '')
      for (const child of node.children) {
        walk(child, depth + 1)
      }
      lines.push('')
      return
    }

    const indent = '  '.repeat(Math.max(0, depth - 2))
    lines.push(`${indent}- ${formatLabel(node)}`)
    pushNotes(node.note, `${indent}  `)
    for (const child of node.children) {
      walk(child, depth + 1)
    }
  }

  for (const branch of doc.root.children) {
    walk(branch, 1)
  }

  return `${lines.join('\n').trimEnd()}\n`
}

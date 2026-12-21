import {
  cloneDocument,
  collectAllNodes,
  findNodeById,
  touchDocument,
  type MindMapDocument,
  type MindMapLayoutId,
  type MindMapNode,
  type MindMapThemeId
} from './schema.ts'
import { resolveThemePalette } from './themes.ts'

export type AiActionKind = 'expand' | 'critique' | 'tighten' | 'beautify' | 'custom'

export interface BeautifySummary {
  theme: MindMapThemeId
  layout: MindMapLayoutId
  nodesPolished: number
  iconsAssigned: number
  labelsTightened: number
}

const KEYWORD_ICON_RULES: Array<{ pattern: RegExp; icon: string }> = [
  { pattern: /(goal|objective|target|okr|vision|目标|愿景|核心)/i, icon: '🎯' },
  { pattern: /(risk|warn|blocker|issue|challenge|problem|风险|隐患|问题|挑战)/i, icon: '⚠️' },
  { pattern: /(arch|system|infra|tech|api|code|data|engine|架构|系统|技术|数据|接口)/i, icon: '⚙️' },
  { pattern: /(design|ui|ux|theme|style|visual|layout|设计|视觉|样式|主题|交互)/i, icon: '🎨' },
  { pattern: /(plan|roadmap|phase|milestone|launch|ship|step|计划|路线|里程碑|发布|落地)/i, icon: '🚀' },
  { pattern: /(ai|agent|llm|model|prompt|smart|智能|模型|协作)/i, icon: '✨' },
  { pattern: /(metric|kpi|growth|revenue|cost|budget|roi|指标|增长|成本|收益|数据)/i, icon: '📊' },
  { pattern: /(user|customer|persona|team|org|people|用户|客户|团队|组织|角色)/i, icon: '👥' },
  { pattern: /(idea|brainstorm|insight|research|discover|灵感|调研|洞察|创意|想法)/i, icon: '💡' },
  { pattern: /(test|qa|verify|security|audit|compliance|测试|验证|安全|质量|审计)/i, icon: '🛡️' },
  { pattern: /(export|doc|markdown|file|sync|share|导出|文档|同步|格式)/i, icon: '📦' },
  { pattern: /(time|schedule|deadline|sprint|timeline|时间|排期|周期)/i, icon: '⏱️' }
]

function pickSemanticIcon(text: string, depth: number, index: number): string {
  for (const rule of KEYWORD_ICON_RULES) {
    if (rule.pattern.test(text)) {
      return rule.icon
    }
  }
  if (depth === 0) return '🧠'
  const fallbacks = ['🔹', '🧭', '📌', '⚡', '🌱', '🔷']
  return fallbacks[index % fallbacks.length]
}

function pickBestTheme(doc: MindMapDocument): MindMapThemeId {
  const allText = collectAllNodes(doc.root)
    .map((n) => `${n.text} ${n.note ?? ''}`)
    .join(' ')

  if (/(arch|api|infra|kernel|protocol|system|database|kubernetes|架构|协议|系统|引擎)/i.test(allText)) {
    return 'tech-blueprint'
  }
  if (/(book|essay|article|story|research|history|editorial|写作|文章|书籍|调研|笔记)/i.test(allText)) {
    return 'editorial-paper'
  }
  if (/(strategy|executive|q1|q2|q3|q4|okr|board|revenue|战略|复盘|汇报|季度|营收)/i.test(allText)) {
    return 'executive-minimal'
  }
  if (/(ai|agent|creative|studio|game|launch|demo|创意|工作室|发布)/i.test(allText)) {
    return 'neon-dark'
  }
  return 'orca-adaptive'
}

function getTreeDepth(node: MindMapNode): number {
  if (node.children.length === 0) return 1
  return 1 + Math.max(...node.children.map(getTreeDepth))
}

function pickBestLayout(doc: MindMapDocument): MindMapLayoutId {
  const topCount = doc.root.children.length
  const maxDepth = getTreeDepth(doc.root)
  const rootText = doc.root.text

  if (/(org|architecture|hierarchy|team|部门|组织|架构图)/i.test(rootText) && topCount <= 5) {
    return 'org-down'
  }
  if (topCount <= 2 || maxDepth >= 5) {
    return 'logical-right'
  }
  return 'balanced'
}

function cleanLabel(raw: string): { label: string; overflowNote?: string } {
  const normalized = raw.replace(/\s+/g, ' ').replace(/^[-*•\d.)]+\s*/, '').trim()
  if (!normalized) return { label: 'Untitled' }

  // If label has a colon/dash explanation and is verbose, move detail into note
  const splitMatch = normalized.match(/^(.{4,36}?)[：:]\s+(.{14,})$/)
  if (splitMatch && normalized.length > 42) {
    return {
      label: splitMatch[1].trim(),
      overflowNote: splitMatch[2].trim()
    }
  }
  return { label: normalized }
}

/**
 * Deterministic instant local beautifier:
 * - Selects an appropriate theme & layout when requested or when using defaults
 * - Assigns coherent semantic branch colors from the resolved palette
 * - Adds clean semantic icons to root & top-level branches
 * - Cleans redundant bullets/whitespace and moves verbose colon explanations into `note`
 * - Deduplicates tags
 */
export function localInstantBeautify(
  doc: MindMapDocument,
  options?: { preserveTheme?: boolean; preserveLayout?: boolean }
): { doc: MindMapDocument; summary: BeautifySummary } {
  const next = cloneDocument(doc)
  const theme = options?.preserveTheme ? next.theme : pickBestTheme(next)
  const layout = options?.preserveLayout ? next.layout : pickBestLayout(next)
  next.theme = theme
  next.layout = layout

  const palette = resolveThemePalette(theme, 'dark')
  let nodesPolished = 0
  let iconsAssigned = 0
  let labelsTightened = 0

  const polishNode = (node: MindMapNode, depth: number, branchIndex: number): void => {
    nodesPolished++
    const cleaned = cleanLabel(node.text)
    if (cleaned.label !== node.text) {
      node.text = cleaned.label
      labelsTightened++
    }
    if (cleaned.overflowNote) {
      node.note = node.note ? `${cleaned.overflowNote}\n${node.note}` : cleaned.overflowNote
    }

    if (depth <= 1 && !node.icon) {
      node.icon = pickSemanticIcon(node.text, depth, branchIndex)
      iconsAssigned++
    }

    if (depth === 1) {
      node.color = palette.branchColors[branchIndex % palette.branchColors.length]
    } else if (depth > 1 && node.color) {
      // Let descendants inherit clean top-level branch hue unless explicitly contrasting
      delete node.color
    }

    if (node.tags && node.tags.length > 0) {
      const cleanTags = Array.from(new Set(node.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 4)
      if (cleanTags.length > 0) node.tags = cleanTags
      else delete node.tags
    }

    node.children.forEach((child, idx) => polishNode(child, depth + 1, depth === 0 ? idx : branchIndex))
  }

  polishNode(next.root, 0, 0)
  next.title = next.root.text
  const finalDoc = touchDocument(next)

  return {
    doc: finalDoc,
    summary: {
      theme,
      layout,
      nodesPolished,
      iconsAssigned,
      labelsTightened
    }
  }
}

export interface AiPromptContext {
  action: AiActionKind
  filePath: string
  language: 'zh-CN' | 'en'
  document: MindMapDocument
  selectedNodeId?: string
  customInstruction?: string
}

/**
 * Builds a strict, self-contained prompt for an Orca coding agent to edit
 * the target `.mindmap.json` file directly in the workspace.
 */
export function buildAiCollaborationPrompt(ctx: AiPromptContext): string {
  const isZh = ctx.language === 'zh-CN'
  const selected = ctx.selectedNodeId ? findNodeById(ctx.document.root, ctx.selectedNodeId) : null
  const targetDesc = selected
    ? `node id="${selected.id}" (text: "${selected.text}")`
    : `entire mind map (root id="${ctx.document.root.id}", title: "${ctx.document.title}")`

  const actionDirections: Record<AiActionKind, string> = {
    expand: isZh
      ? `针对目标节点 ${targetDesc} 扩写 3 到 6 个具体、有信息量、不空泛的子节点（children）。如果合适，可为关键子节点补充 1 句简明 note 或 1 个贴切 emoji icon，但不要删改其它无关分支。`
      : `Expand target ${targetDesc} with 3 to 6 concrete, non-generic child nodes. Add concise notes or fitting emoji icons where helpful, without altering unrelated branches.`,
    critique: isZh
      ? `对目标 ${targetDesc} 进行深度审视与查漏补缺：补充遗漏的关键维度、潜在风险、反例或具体落地案例（可加标签如 "风险"、"盲点"、"案例"），让思维导图更有批判性和可执行性。`
      : `Deepen and critique ${targetDesc}: add missing dimensions, risks, counterarguments, or concrete examples (tag them e.g. "risk", "gap", "example") so the map is thorough and actionable.`,
    tighten: isZh
      ? `精简提炼 ${targetDesc} 及其子树：把冗长节点标题改写为 4-14 字的干练短语，将原本的解释性细节沉淀到每个节点的 note 字段中，保持信息零丢失且扫读体验极佳。`
      : `Tighten copy for ${targetDesc} and its subtree: rewrite verbose node labels into crisp, scannable phrases (3-8 words) and move supporting detail into each node's "note" field without losing substance.`,
    beautify: isZh
      ? `对整张思维导图执行「一键深度美化加工」：
1. 根据主题与结构选择最契合的 theme（可选：orca-adaptive | executive-minimal | tech-blueprint | editorial-paper | neon-dark）与 layout（可选：balanced | logical-right | org-down）。
2. 为每个一级主分支分配和谐、语义一致的十六进制 color，并为根节点与主分支配置干净贴切的 emoji icon。
3. 精炼冗长节点标题（细节移入 note），为关键节点补充 1-2 个精炼 tags，保持所有现有节点 id 稳定不丢失。`
      : `Perform a full "One-Click Deep Beautify" on the entire mind map:
1. Choose the best matching "theme" (orca-adaptive | executive-minimal | tech-blueprint | editorial-paper | neon-dark) and "layout" (balanced | logical-right | org-down) for this topic and structure.
2. Assign coherent hex "color" values to top-level branches and clean emoji "icon" badges to the root and main branches.
3. Tighten verbose labels (moving detail to "note"), add 1-2 concise "tags" on key nodes, and preserve existing stable node IDs.`,
    custom: ctx.customInstruction?.trim()
      ? isZh
        ? `针对目标 ${targetDesc} 执行用户指令：${ctx.customInstruction.trim()}`
        : `Apply the user's instruction to ${targetDesc}: ${ctx.customInstruction.trim()}`
      : isZh
        ? `优化并完善目标 ${targetDesc} 的内容结构。`
        : `Improve and enrich ${targetDesc}.`
  }

  return [
    `[MindMap Studio AI Collaboration Task]`,
    `Target file: ${ctx.filePath}`,
    `Scope: ${targetDesc}`,
    `Language: ${isZh ? '简体中文 (zh-CN)' : 'English (en)'}`,
    ``,
    `## Task`,
    actionDirections[ctx.action],
    ``,
    `## Strict .mindmap.json Schema Contract`,
    `- Edit the file "${ctx.filePath}" directly on disk and save valid formatted JSON (2-space indent).`,
    `- Top-level fields: { "schemaVersion": 1, "title": string, "theme": "orca-adaptive" | "executive-minimal" | "tech-blueprint" | "editorial-paper" | "neon-dark", "layout": "balanced" | "logical-right" | "org-down", "updatedAt": ISO8601 string, "root": MindMapNode }.`,
    `- MindMapNode fields: { "id": unique string, "text": string, "note"?: string, "icon"?: string, "tags"?: string[], "color"?: "#rrggbb", "collapsed"?: boolean, "aiMeta"?: { "source": "ai", "lastAction": "${ctx.action}", "updatedAt": ISO8601 string }, "children": MindMapNode[] }.`,
    `- Preserve existing node "id" values for unchanged or edited nodes so Orca's live editor highlights only what changed.`,
    `- For every node you create or modify, set "aiMeta": { "source": "ai", "lastAction": "${ctx.action}", "updatedAt": "<ISO timestamp>" }.`,
    `- Update top-level "updatedAt" to the current ISO timestamp and keep "title" synced with "root.text".`,
    `- Do NOT create extra files or modify any other file.`
  ].join('\n')
}

import type { MindMapThemeId } from './schema.ts'

export interface ThemePalette {
  id: MindMapThemeId
  label: string
  description: string
  isDark: boolean
  canvasBg: string
  canvasDot: string
  rootBg: string
  rootText: string
  rootBorder: string
  nodeBg: string
  nodeText: string
  nodeBorder: string
  noteText: string
  badgeBg: string
  badgeText: string
  selectionRing: string
  aiHighlightRing: string
  branchColors: readonly string[]
  fontFamily: string
}

/**
 * Live CSS variable tokens used inside the Orca custom editor frame.
 * For `orca-adaptive`, colors bind directly to Orca's live `--orca-*` tokens
 * with paired fallbacks so it adapts automatically to light & dark Orca themes.
 */
export interface ThemeCssVars {
  '--mm-canvas-bg': string
  '--mm-canvas-dot': string
  '--mm-root-bg': string
  '--mm-root-text': string
  '--mm-root-border': string
  '--mm-node-bg': string
  '--mm-node-text': string
  '--mm-node-border': string
  '--mm-note-text': string
  '--mm-badge-bg': string
  '--mm-badge-text': string
  '--mm-selection-ring': string
  '--mm-ai-ring': string
}

const DEFAULT_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'

const MONO_FONT =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, "PingFang SC", monospace'

const SERIF_FONT =
  'Georgia, "Songti SC", "Noto Serif CJK SC", "Times New Roman", serif'

export const THEME_LIST: readonly { id: MindMapThemeId; label: string; description: string }[] = [
  {
    id: 'orca-adaptive',
    label: 'Orca Adaptive',
    description: 'Follows Orca live light & dark theme tokens seamlessly'
  },
  {
    id: 'executive-minimal',
    label: 'Executive Minimal',
    description: 'Crisp monochrome cards with disciplined executive accent'
  },
  {
    id: 'tech-blueprint',
    label: 'Tech Blueprint',
    description: 'Deep slate & architectural cyan drafting aesthetic'
  },
  {
    id: 'editorial-paper',
    label: 'Editorial Paper',
    description: 'Warm archival paper with rich ink & terracotta accents'
  },
  {
    id: 'neon-dark',
    label: 'Neon Dark',
    description: 'High-contrast obsidian studio palette with vibrant branches'
  }
]

const STATIC_PALETTES: Record<MindMapThemeId, { light: ThemePalette; dark: ThemePalette }> = {
  'orca-adaptive': {
    light: {
      id: 'orca-adaptive',
      label: 'Orca Adaptive',
      description: 'Follows Orca live light & dark theme tokens',
      isDark: false,
      canvasBg: '#f8fafc',
      canvasDot: '#cbd5e1',
      rootBg: '#1d4ed8',
      rootText: '#ffffff',
      rootBorder: '#1e40af',
      nodeBg: '#ffffff',
      nodeText: '#0f172a',
      nodeBorder: '#cbd5e1',
      noteText: '#475569',
      badgeBg: '#e2e8f0',
      badgeText: '#1e293b',
      selectionRing: '#2563eb',
      aiHighlightRing: '#8b5cf6',
      branchColors: ['#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48', '#0891b2'],
      fontFamily: DEFAULT_FONT
    },
    dark: {
      id: 'orca-adaptive',
      label: 'Orca Adaptive',
      description: 'Follows Orca live light & dark theme tokens',
      isDark: true,
      canvasBg: '#0f1117',
      canvasDot: '#272c3a',
      rootBg: '#4f46e5',
      rootText: '#f8fafc',
      rootBorder: '#818cf8',
      nodeBg: '#181c26',
      nodeText: '#e2e8f0',
      nodeBorder: '#2e3547',
      noteText: '#94a3b8',
      badgeBg: '#252b3b',
      badgeText: '#cbd5e1',
      selectionRing: '#60a5fa',
      aiHighlightRing: '#c084fc',
      branchColors: ['#60a5fa', '#34d399', '#fbbf24', '#c084fc', '#fb7185', '#22d3ee'],
      fontFamily: DEFAULT_FONT
    }
  },
  'executive-minimal': {
    light: {
      id: 'executive-minimal',
      label: 'Executive Minimal',
      description: 'Crisp monochrome deck style',
      isDark: false,
      canvasBg: '#ffffff',
      canvasDot: '#e5e7eb',
      rootBg: '#111827',
      rootText: '#ffffff',
      rootBorder: '#111827',
      nodeBg: '#f9fafb',
      nodeText: '#111827',
      nodeBorder: '#d1d5db',
      noteText: '#4b5563',
      badgeBg: '#eef2ff',
      badgeText: '#3730a3',
      selectionRing: '#2563eb',
      aiHighlightRing: '#4f46e5',
      branchColors: ['#1f2937', '#2563eb', '#0f766e', '#b45309', '#6d28d9', '#be123c'],
      fontFamily: DEFAULT_FONT
    },
    dark: {
      id: 'executive-minimal',
      label: 'Executive Minimal',
      description: 'Crisp monochrome deck style',
      isDark: false,
      canvasBg: '#ffffff',
      canvasDot: '#e5e7eb',
      rootBg: '#111827',
      rootText: '#ffffff',
      rootBorder: '#111827',
      nodeBg: '#f9fafb',
      nodeText: '#111827',
      nodeBorder: '#d1d5db',
      noteText: '#4b5563',
      badgeBg: '#eef2ff',
      badgeText: '#3730a3',
      selectionRing: '#2563eb',
      aiHighlightRing: '#4f46e5',
      branchColors: ['#1f2937', '#2563eb', '#0f766e', '#b45309', '#6d28d9', '#be123c'],
      fontFamily: DEFAULT_FONT
    }
  },
  'tech-blueprint': {
    light: {
      id: 'tech-blueprint',
      label: 'Tech Blueprint',
      description: 'Deep slate architectural blueprint',
      isDark: true,
      canvasBg: '#0b192c',
      canvasDot: '#1e3a5f',
      rootBg: '#0284c7',
      rootText: '#f0f9ff',
      rootBorder: '#38bdf8',
      nodeBg: '#10243e',
      nodeText: '#e0f2fe',
      nodeBorder: '#1e4976',
      noteText: '#7dd3fc',
      badgeBg: '#17365c',
      badgeText: '#bae6fd',
      selectionRing: '#38bdf8',
      aiHighlightRing: '#2dd4bf',
      branchColors: ['#38bdf8', '#2dd4bf', '#818cf8', '#fbbf24', '#f472b6', '#4ade80'],
      fontFamily: MONO_FONT
    },
    dark: {
      id: 'tech-blueprint',
      label: 'Tech Blueprint',
      description: 'Deep slate architectural blueprint',
      isDark: true,
      canvasBg: '#0b192c',
      canvasDot: '#1e3a5f',
      rootBg: '#0284c7',
      rootText: '#f0f9ff',
      rootBorder: '#38bdf8',
      nodeBg: '#10243e',
      nodeText: '#e0f2fe',
      nodeBorder: '#1e4976',
      noteText: '#7dd3fc',
      badgeBg: '#17365c',
      badgeText: '#bae6fd',
      selectionRing: '#38bdf8',
      aiHighlightRing: '#2dd4bf',
      branchColors: ['#38bdf8', '#2dd4bf', '#818cf8', '#fbbf24', '#f472b6', '#4ade80'],
      fontFamily: MONO_FONT
    }
  },
  'editorial-paper': {
    light: {
      id: 'editorial-paper',
      label: 'Editorial Paper',
      description: 'Warm archival paper and ink',
      isDark: false,
      canvasBg: '#faf6ef',
      canvasDot: '#e2d7c5',
      rootBg: '#2c2520',
      rootText: '#faf6ef',
      rootBorder: '#2c2520',
      nodeBg: '#fffdf9',
      nodeText: '#2c2520',
      nodeBorder: '#d6c7b2',
      noteText: '#6b5b4e',
      badgeBg: '#f0e6d6',
      badgeText: '#57473a',
      selectionRing: '#b45309',
      aiHighlightRing: '#9a3412',
      branchColors: ['#b45309', '#2f6f4e', '#2c5282', '#9b2c2c', '#6b46c1', '#8b5e3c'],
      fontFamily: SERIF_FONT
    },
    dark: {
      id: 'editorial-paper',
      label: 'Editorial Paper',
      description: 'Warm archival paper and ink',
      isDark: false,
      canvasBg: '#faf6ef',
      canvasDot: '#e2d7c5',
      rootBg: '#2c2520',
      rootText: '#faf6ef',
      rootBorder: '#2c2520',
      nodeBg: '#fffdf9',
      nodeText: '#2c2520',
      nodeBorder: '#d6c7b2',
      noteText: '#6b5b4e',
      badgeBg: '#f0e6d6',
      badgeText: '#57473a',
      selectionRing: '#b45309',
      aiHighlightRing: '#9a3412',
      branchColors: ['#b45309', '#2f6f4e', '#2c5282', '#9b2c2c', '#6b46c1', '#8b5e3c'],
      fontFamily: SERIF_FONT
    }
  },
  'neon-dark': {
    light: {
      id: 'neon-dark',
      label: 'Neon Dark',
      description: 'High-contrast dark studio palette',
      isDark: true,
      canvasBg: '#09090f',
      canvasDot: '#26263a',
      rootBg: '#6d28d9',
      rootText: '#ffffff',
      rootBorder: '#c084fc',
      nodeBg: '#131320',
      nodeText: '#f4f4f8',
      nodeBorder: '#2d2d45',
      noteText: '#a1a1bb',
      badgeBg: '#1f1f33',
      badgeText: '#e9d5ff',
      selectionRing: '#22d3ee',
      aiHighlightRing: '#f472b6',
      branchColors: ['#22d3ee', '#a855f7', '#34d399', '#f59e0b', '#fb7185', '#60a5fa'],
      fontFamily: DEFAULT_FONT
    },
    dark: {
      id: 'neon-dark',
      label: 'Neon Dark',
      description: 'High-contrast dark studio palette',
      isDark: true,
      canvasBg: '#09090f',
      canvasDot: '#26263a',
      rootBg: '#6d28d9',
      rootText: '#ffffff',
      rootBorder: '#c084fc',
      nodeBg: '#131320',
      nodeText: '#f4f4f8',
      nodeBorder: '#2d2d45',
      noteText: '#a1a1bb',
      badgeBg: '#1f1f33',
      badgeText: '#e9d5ff',
      selectionRing: '#22d3ee',
      aiHighlightRing: '#f472b6',
      branchColors: ['#22d3ee', '#a855f7', '#34d399', '#f59e0b', '#fb7185', '#60a5fa'],
      fontFamily: DEFAULT_FONT
    }
  }
}

export function resolveThemePalette(
  themeId: MindMapThemeId,
  colorScheme: 'light' | 'dark' = 'dark'
): ThemePalette {
  const entry = STATIC_PALETTES[themeId] ?? STATIC_PALETTES['orca-adaptive']
  return colorScheme === 'light' ? entry.light : entry.dark
}

export function getThemeCssVars(
  themeId: MindMapThemeId,
  colorScheme: 'light' | 'dark' = 'dark'
): ThemeCssVars {
  const resolved = resolveThemePalette(themeId, colorScheme)
  if (themeId === 'orca-adaptive') {
    return {
      '--mm-canvas-bg': `var(--orca-background, var(--background, ${resolved.canvasBg}))`,
      '--mm-canvas-dot': `var(--orca-border, var(--border, ${resolved.canvasDot}))`,
      '--mm-root-bg': `var(--orca-primary, var(--primary, ${resolved.rootBg}))`,
      '--mm-root-text': `var(--orca-primary-foreground, var(--primary-foreground, ${resolved.rootText}))`,
      '--mm-root-border': `var(--orca-ring, var(--ring, ${resolved.rootBorder}))`,
      '--mm-node-bg': `var(--orca-card, var(--card, ${resolved.nodeBg}))`,
      '--mm-node-text': `var(--orca-card-foreground, var(--foreground, ${resolved.nodeText}))`,
      '--mm-node-border': `var(--orca-border, var(--border, ${resolved.nodeBorder}))`,
      '--mm-note-text': `var(--orca-muted-foreground, var(--muted-foreground, ${resolved.noteText}))`,
      '--mm-badge-bg': `var(--orca-muted, var(--muted, ${resolved.badgeBg}))`,
      '--mm-badge-text': `var(--orca-foreground, var(--foreground, ${resolved.badgeText}))`,
      '--mm-selection-ring': `var(--orca-ring, var(--chart-1, ${resolved.selectionRing}))`,
      '--mm-ai-ring': `var(--chart-4, ${resolved.aiHighlightRing})`
    }
  }

  return {
    '--mm-canvas-bg': resolved.canvasBg,
    '--mm-canvas-dot': resolved.canvasDot,
    '--mm-root-bg': resolved.rootBg,
    '--mm-root-text': resolved.rootText,
    '--mm-root-border': resolved.rootBorder,
    '--mm-node-bg': resolved.nodeBg,
    '--mm-node-text': resolved.nodeText,
    '--mm-node-border': resolved.nodeBorder,
    '--mm-note-text': resolved.noteText,
    '--mm-badge-bg': resolved.badgeBg,
    '--mm-badge-text': resolved.badgeText,
    '--mm-selection-ring': resolved.selectionRing,
    '--mm-ai-ring': resolved.aiHighlightRing
  }
}

export const COLOR_SWATCHES: readonly string[] = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#f43f5e',
  '#06b6d4',
  '#6366f1',
  '#ec4899'
]

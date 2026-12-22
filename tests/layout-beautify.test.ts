import { assert, describe, test } from 'orca/testing'
import { buildAiCollaborationPrompt, localInstantBeautify } from '../src/core/beautify.ts'
import {
  computeLayout,
  estimateTextWidth,
  getNodeMetrics,
  wrapNodeText,
  type LayoutNode,
  type NodeMeasuredSize
} from '../src/core/layout.ts'
import {
  addChildNode,
  createDefaultDocument,
  deleteNodeById,
  reorderSiblingNode,
  reparentNode,
  searchNodes,
  toggleCollapseNode,
  VALID_LAYOUTS,
  VALID_THEMES,
  type MindMapDocument
} from '../src/core/schema.ts'
import { resolveThemePalette } from '../src/core/themes.ts'

function assertPairwiseNonOverlap(nodes: LayoutNode[], minClearance = 8, context = ''): void {
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j]
      const horizGap = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width))
      const vertGap = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height))
      const separated = horizGap >= minClearance || vertGap >= minClearance
      assert.ok(
        separated,
        `${context}Nodes "${a.id}" (${a.x},${a.y},${a.width}x${a.height}) and "${b.id}" (${b.x},${b.y},${b.width}x${b.height}) overlap or violate ${minClearance}px clearance (horizGap=${horizGap.toFixed(1)}, vertGap=${vertGap.toFixed(1)})`
      )
    }
  }
}

function assertCollapseClearance(nodes: LayoutNode[], context = ''): void {
  for (const owner of nodes) {
    if (owner.depth === 0) continue
    const hasToggle = owner.node.children.length > 0
    if (!hasToggle) continue

    // DOM collapse pill sticks out 13px (20px diameter); SVG collapsed badge sticks out 27px (r=11 at +16px).
    const protrusion = owner.hiddenCount > 0 ? 27 : 13
    const radius = owner.hiddenCount > 0 ? 11 : 10
    const badgeBox =
      owner.side === 'left'
        ? {
            x: owner.x - protrusion,
            y: owner.y + owner.height / 2 - radius,
            w: protrusion,
            h: radius * 2
          }
        : owner.side === 'down'
          ? {
              x: owner.x + owner.width / 2 - radius,
              y: owner.y + owner.height,
              w: radius * 2,
              h: protrusion
            }
          : {
              x: owner.x + owner.width,
              y: owner.y + owner.height / 2 - radius,
              w: protrusion,
              h: radius * 2
            }

    for (const other of nodes) {
      if (other.id === owner.id) continue
      const overlapsX = badgeBox.x < other.x + other.width && badgeBox.x + badgeBox.w > other.x
      const overlapsY = badgeBox.y < other.y + other.height && badgeBox.y + badgeBox.h > other.y
      assert.equal(
        overlapsX && overlapsY,
        false,
        `${context}Collapse badge of "${owner.id}" (${owner.side}) collides with node "${other.id}"`
      )
    }
  }
}

describe('Layout Engine, Tree Ops & Beautifier', () => {
  test('computes valid non-empty geometry for all 3 layouts (balanced, logical-right, org-down)', () => {
    const base = createDefaultDocument('System Architecture')
    for (const layoutId of ['balanced', 'logical-right', 'org-down'] as const) {
      const doc: MindMapDocument = { ...base, layout: layoutId }
      const result = computeLayout(doc, 'dark')

      assert.equal(result.layout, layoutId)
      assert.equal(result.nodes.length, 8)
      assert.equal(result.edges.length, 7)
      assert.ok(result.bounds.width > 200)
      assert.ok(result.bounds.height > 60)

      const root = result.nodeMap.get('root')!
      assert.ok(root)

      if (layoutId === 'balanced') {
        const sides = new Set(
          result.nodes.filter((n) => n.depth === 1).map((n) => n.side)
        )
        assert.ok(sides.has('right'))
        assert.ok(sides.has('left'))
      } else if (layoutId === 'logical-right') {
        for (const n of result.nodes.filter((x) => x.depth > 0)) {
          assert.equal(n.side, 'right')
          assert.ok(n.x > root.x + root.width)
        }
      } else if (layoutId === 'org-down') {
        for (const n of result.nodes.filter((x) => x.depth > 0)) {
          assert.equal(n.side, 'down')
          assert.ok(n.y > root.y + root.height)
        }
      }
    }
  })

  test('hides descendants of collapsed branches and computes accurate hiddenCount', () => {
    const doc = createDefaultDocument('Collapse Check')
    const folded = toggleCollapseNode(doc, 'n-goals')
    assert.ok(folded)

    const layout = computeLayout(folded, 'light')
    const goals = layout.nodeMap.get('n-goals')
    assert.ok(goals)
    assert.equal(goals.hiddenCount, 2)
    assert.equal(layout.nodeMap.has('n-goals-1'), false)
    assert.equal(layout.nodeMap.has('n-goals-2'), false)
  })

  test('estimates CJK + Latin + Emoji widths accurately and wraps long labels cleanly', () => {
    const cjkWidth = estimateTextWidth('人工智能思维导图', 14)
    const latinWidth = estimateTextWidth('mindmap', 14)
    assert.ok(cjkWidth > latinWidth)

    const lines = wrapNodeText(
      '构建支持人机协同与一键美化加工的高质量思维导图可视化插件并兼容多种主流格式导出',
      14,
      160
    )
    assert.ok(lines.length >= 2)
    for (const line of lines) {
      assert.ok(line.length > 0)
    }
  })

  test('supports reparenting, reordering, deletion, and search', () => {
    const doc = createDefaultDocument('Tree Ops')
    const reordered = reorderSiblingNode(doc, 'n-plan', 'up')
    assert.ok(reordered)
    assert.equal(reordered.root.children[0].id, 'n-plan')

    const reparented = reparentNode(reordered, 'n-risks-1', 'n-goals', 'inside')
    assert.ok(reparented)
    const goals = reparented.root.children.find((c) => c.id === 'n-goals')
    assert.ok(goals?.children.some((c) => c.id === 'n-risks-1'))

    // Prevent circular reparenting into own descendant
    assert.equal(reparentNode(reparented, 'n-goals', 'n-goals-1', 'inside'), null)

    const hits = searchNodes(reparented.root, 'assumption')
    assert.ok(hits.has('n-risks-1'))

    const deleted = deleteNodeById(reparented, 'n-risks-1')
    assert.ok(deleted)
    assert.equal(searchNodes(deleted.doc.root, 'assumption').size, 0)
  })

  test('Local Instant Beautify polishes theme, layout, icons, colors, and verbose labels', () => {
    const raw: MindMapDocument = {
      schemaVersion: 1,
      title: 'Kernel API Architecture',
      theme: 'orca-adaptive',
      layout: 'logical-right',
      updatedAt: '2026-01-01T00:00:00.000Z',
      root: {
        id: 'root',
        text: '  Kernel API Architecture  ',
        children: [
          {
            id: 'b1',
            text: '- Core Goals: Establish low-latency streaming pipelines across distributed nodes',
            children: []
          },
          {
            id: 'b2',
            text: 'Security Risks',
            tags: ['p0', 'p0', 'audit'],
            children: []
          },
          {
            id: 'b3',
            text: 'Launch Plan',
            children: []
          }
        ]
      }
    }

    const { doc: polished, summary } = localInstantBeautify(raw)
    assert.equal(summary.theme, 'tech-blueprint')
    assert.equal(polished.theme, 'tech-blueprint')
    assert.equal(polished.layout, 'org-down')
    assert.equal(polished.root.text, 'Kernel API Architecture')
    assert.ok(polished.root.icon)
    assert.equal(polished.root.children[0].text, 'Core Goals')
    assert.match(polished.root.children[0].note ?? '', /low-latency streaming/)
    assert.ok(polished.root.children[0].color)
    assert.deepEqual(polished.root.children[1].tags, ['p0', 'audit'])

    const general = createDefaultDocument('Q2 Growth Brainstorm')
    const { doc: generalPolished } = localInstantBeautify(general)
    assert.equal(generalPolished.layout, 'balanced')
  })

  test('builds self-contained AI collaboration prompt with file path, node ID, and schema contract', () => {
    const base = createDefaultDocument('Roadmap')
    const added = addChildNode(base, 'root', 'Phase 1')
    assert.ok(added)

    const prompt = buildAiCollaborationPrompt({
      action: 'beautify',
      filePath: 'examples/demo.mindmap.json',
      language: 'zh-CN',
      document: added.doc,
      selectedNodeId: added.newNodeId
    })

    assert.match(prompt, /examples\/demo\.mindmap\.json/)
    assert.match(prompt, /schemaVersion/)
    assert.match(prompt, /一键深度美化加工/)
    assert.match(prompt, new RegExp(added.newNodeId))
  })

  test('repro: depth-1 "New Idea" siblings stay single-line and never overlap vertically on either side', () => {
    const reproDoc: MindMapDocument = {
      schemaVersion: 1,
      title: 'Central Topic',
      theme: 'orca-adaptive',
      layout: 'balanced',
      updatedAt: '2026-12-22T12:00:00.000Z',
      root: {
        id: 'root',
        text: 'Central Topic',
        icon: '✨',
        children: [
          {
            id: 'n-goals',
            text: 'Core Goals',
            icon: '🎯',
            color: '#3b82f6',
            children: [
              { id: 'n-goals-1', text: 'Define key outcome', children: [] },
              { id: 'n-goals-2', text: 'Identify success metrics', children: [] }
            ]
          },
          {
            id: 'n-left-new-1',
            text: 'New Idea',
            color: '#10b981',
            children: [
              {
                id: 'n-left-new-1-1',
                text: 'New Idea',
                children: [{ id: 'n-left-new-1-1-1', text: 'New Idea', children: [] }]
              }
            ]
          },
          {
            id: 'n-right-new-1',
            text: 'New Idea',
            color: '#8b5cf6',
            children: []
          },
          {
            id: 'n-left-new-2',
            text: 'New Idea',
            color: '#f59e0b',
            children: []
          },
          {
            id: 'n-right-new-2',
            text: 'New Idea',
            color: '#06b6d4',
            children: []
          },
          {
            id: 'n-plan',
            text: 'Action Plan',
            icon: '🚀',
            color: '#10b981',
            children: [{ id: 'n-plan-1', text: 'Next concrete step', children: [] }]
          },
          {
            id: 'n-risks',
            text: 'Open Questions',
            icon: '💡',
            color: '#f59e0b',
            children: [{ id: 'n-risks-1', text: 'Key assumption to validate', children: [] }]
          }
        ]
      }
    }

    for (const theme of VALID_THEMES) {
      const palette = resolveThemePalette(theme, 'dark')
      const result = computeLayout({ ...reproDoc, theme }, 'dark')

      // Every "New Idea" node at depth 1 and depth 2 must remain strictly single-line
      // and reserve enough inner content width (after border-box border + padding) to avoid CSS wrapping.
      const newIdeaNodes = result.nodes.filter((n) => n.node.text === 'New Idea')
      assert.equal(newIdeaNodes.length, 6)
      for (const item of newIdeaNodes) {
        assert.equal(
          item.lines.length,
          1,
          `Theme "${theme}" node "${item.id}" (depth=${item.depth}) should stay single-line`
        )
        const metrics = getNodeMetrics(item.depth)
        const innerContentWidth = item.width - metrics.padX * 2 - metrics.borderBoxExtra
        const neededWidth = estimateTextWidth('New Idea', metrics.fontSize, {
          fontWeight: metrics.fontWeight,
          fontFamily: palette.fontFamily
        })
        assert.ok(
          innerContentWidth >= neededWidth + 6,
          `Theme "${theme}" node "${item.id}" inner width ${innerContentWidth}px is too tight for "New Idea" (${neededWidth.toFixed(1)}px)`
        )
      }

      // Must have depth-1 nodes on both left and right sides with >= 20px vertical clearance
      const leftPrimary = result.nodes.filter((n) => n.depth === 1 && n.side === 'left')
      const rightPrimary = result.nodes.filter((n) => n.depth === 1 && n.side === 'right')
      assert.ok(leftPrimary.length >= 2)
      assert.ok(rightPrimary.length >= 2)

      assertPairwiseNonOverlap(result.nodes, 8, `[repro theme=${theme}] `)
      assertCollapseClearance(result.nodes, `[repro theme=${theme}] `)
    }
  })

  test('stress: zero pairwise overlap (>= 8px clearance) and collapse clearance across all 3 layouts', () => {
    const stressDoc: MindMapDocument = {
      schemaVersion: 1,
      title: 'Global Multi-Platform Architecture 架构总览',
      theme: 'orca-adaptive',
      layout: 'balanced',
      updatedAt: '2026-12-22T12:00:00.000Z',
      root: {
        id: 'root',
        text: 'Global Multi-Platform Architecture 架构总览',
        icon: '🧠',
        note: 'Root executive summary',
        tags: ['2026', 'roadmap', 'global', 'platform'],
        children: [
          {
            id: 'b-short',
            text: 'New Idea',
            children: [
              { id: 'b-short-1', text: 'OK', tags: ['tag-one', 'tag-two', 'tag-three', 'tag-four'], children: [] },
              {
                id: 'b-short-2',
                text: 'Cross-platform Windows Segoe UI & macOS SF Pro multi-line wrapping collision stress test',
                icon: '⚙️',
                note: 'Verify exact line height',
                tags: ['windows', 'macos', 'typography', 'qa'],
                children: [
                  { id: 'b-short-2-1', text: 'Sub-item Alpha with long descriptive details that wrap cleanly', children: [] },
                  { id: 'b-short-2-2', text: 'Sub-item Beta', children: [] }
                ]
              }
            ]
          },
          {
            id: 'b-cjk',
            text: '构建支持人机协同与一键美化加工的高质量思维导图可视化插件并兼容多种主流格式导出',
            icon: '🎨',
            note: '包含中文长文本与多标签换行测试',
            tags: ['中文标签一', '中文标签二', '长标签测试三', 'P0'],
            children: [
              {
                id: 'b-cjk-1',
                text: '中文短句',
                children: [
                  {
                    id: 'b-cjk-1-1',
                    text: '深层节点：混合 English + 中文 + Emoji 🚀 文本换行压力测试验证零重叠',
                    icon: '🚀',
                    note: 'Deep note',
                    children: [
                      { id: 'b-cjk-1-1-1', text: 'Depth 4 Leaf A', children: [] },
                      { id: 'b-cjk-1-1-2', text: 'Depth 4 Leaf B\nExplicit Second Line\nThird Line', children: [] }
                    ]
                  }
                ]
              },
              {
                id: 'b-cjk-2',
                text: 'Collapsed Branch With Descendants',
                collapsed: true,
                children: [
                  { id: 'b-cjk-2-hidden-1', text: 'Hidden 1', children: [] },
                  { id: 'b-cjk-2-hidden-2', text: 'Hidden 2', children: [] }
                ]
              }
            ]
          },
          {
            id: 'b-multiline',
            text: 'Line One\nLine Two\nLine Three',
            icon: '📊',
            tags: ['metrics', 'kpi'],
            children: []
          },
          {
            id: 'b-unbroken',
            text: 'https://github.com/DeaglePC/orca-mindmap/releases/tag/v0.1.2',
            note: 'Long URL without spaces',
            children: [
              { id: 'b-unbroken-1', text: 'New Idea', children: [] },
              { id: 'b-unbroken-2', text: 'New Idea', children: [] },
              { id: 'b-unbroken-3', text: 'New Idea', children: [] }
            ]
          },
          {
            id: 'b-fifth',
            text: 'Security & Reliability Safeguards',
            icon: '🛡️',
            collapsed: true,
            children: [{ id: 'b-fifth-hidden', text: 'Audit', children: [] }]
          }
        ]
      }
    }

    for (const layoutId of VALID_LAYOUTS) {
      for (const themeId of ['orca-adaptive', 'tech-blueprint', 'editorial-paper'] as const) {
        const result = computeLayout({ ...stressDoc, layout: layoutId, theme: themeId }, 'dark')
        assert.ok(result.nodes.length >= 14)

        // Ensure multi-row tags actually expanded node height
        const multiTagNode = result.nodeMap.get('b-cjk')!
        assert.ok(multiTagNode.tagRows.length >= 1)
        assert.ok(multiTagNode.lines.length >= 2)

        const multiLineNode = result.nodeMap.get('b-multiline')!
        assert.equal(multiLineNode.lines.length, 3)

        assertPairwiseNonOverlap(result.nodes, 8, `[stress layout=${layoutId} theme=${themeId}] `)
        assertCollapseClearance(result.nodes, `[stress layout=${layoutId} theme=${themeId}] `)
      }
    }
  })

  test('propagates real DOM measuredSizes and custom measureText cleanly without overlap in all 3 layouts', () => {
    const base = createDefaultDocument('Measured Layout Verification')
    const added1 = addChildNode(base, 'root', 'New Idea')!
    const added2 = addChildNode(added1.doc, 'root', 'New Idea')!

    for (const layoutId of VALID_LAYOUTS) {
      const doc: MindMapDocument = { ...added2.doc, layout: layoutId }

      // Simulate a real browser measuring significantly taller & wider rendered boxes
      const measuredSizes = new Map<string, NodeMeasuredSize>([
        ['n-goals', { width: 210, height: 96 }],
        ['n-plan', { width: 240, height: 118 }],
        [added1.newNodeId, { width: 145, height: 84 }],
        [added2.newNodeId, { width: 160, height: 78 }]
      ])

      const withMeasured = computeLayout(doc, 'dark', {
        measuredSizes,
        // Simulate wider Windows font metrics (+20%)
        measureText: (text, fontSize, fontWeight, fontFamily) =>
          estimateTextWidth(text, fontSize, { fontWeight, fontFamily }) * 1.2
      })

      assert.ok(withMeasured.nodeMap.get('n-goals')!.height >= 96)
      assert.ok(withMeasured.nodeMap.get('n-goals')!.width >= 210)
      assert.ok(withMeasured.nodeMap.get('n-plan')!.height >= 118)
      assert.ok(withMeasured.nodeMap.get(added1.newNodeId)!.height >= 84)
      assert.ok(withMeasured.nodeMap.get(added2.newNodeId)!.height >= 78)

      assertPairwiseNonOverlap(withMeasured.nodes, 8, `[measured layout=${layoutId}] `)
      assertCollapseClearance(withMeasured.nodes, `[measured layout=${layoutId}] `)
    }
  })
})

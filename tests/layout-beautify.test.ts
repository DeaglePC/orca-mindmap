import { assert, describe, test } from 'orca/testing'
import { buildAiCollaborationPrompt, localInstantBeautify } from '../src/core/beautify.ts'
import { computeLayout, estimateTextWidth, wrapNodeText } from '../src/core/layout.ts'
import {
  addChildNode,
  createDefaultDocument,
  deleteNodeById,
  reorderSiblingNode,
  reparentNode,
  searchNodes,
  toggleCollapseNode,
  type MindMapDocument
} from '../src/core/schema.ts'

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
})

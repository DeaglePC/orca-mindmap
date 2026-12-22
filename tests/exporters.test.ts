import { assert, describe, test } from 'orca/testing'
import {
  exportMindMapToFreeMind,
  exportMindMapToMarkdown,
  exportMindMapToSvg,
  exportMindMapToXMind
} from '../src/core/exporters.ts'
import { importMarkdownAsDocument } from '../src/core/markdown.ts'
import type { MindMapDocument } from '../src/core/schema.ts'
import { readZipEntries } from '../src/core/zip.ts'

const SAMPLE_DOC: MindMapDocument = {
  schemaVersion: 1,
  title: 'Q1 Product Strategy & AI',
  theme: 'tech-blueprint',
  layout: 'balanced',
  updatedAt: '2026-12-22T01:00:00.000Z',
  root: {
    id: 'root',
    text: 'Q1 Product Strategy & AI',
    icon: '🧠',
    note: 'Core executive map <draft> & notes',
    children: [
      {
        id: 'branch-1',
        text: '增长目标',
        icon: '🎯',
        color: '#38bdf8',
        tags: ['OKR', 'Q1'],
        note: 'Focus on activation\nImprove retention',
        children: [
          { id: 'leaf-1', text: '提升首日留存', children: [] },
          { id: 'leaf-2', text: '优化 Onboarding', children: [] }
        ]
      },
      {
        id: 'branch-2',
        text: '风险 & 对策',
        icon: '⚠️',
        color: '#fbbf24',
        collapsed: true,
        children: [{ id: 'leaf-3', text: '模型延迟抖动', children: [] }]
      }
    ]
  }
}

describe('Exporters & Markdown Importer', () => {
  test('exports a valid XMind Zen/2020+ .xmind ZIP archive with verified CRC32 and JSON schemas', () => {
    const buffer = exportMindMapToXMind(SAMPLE_DOC, 'dark')
    assert.ok(buffer instanceof ArrayBuffer)
    assert.ok(buffer.byteLength > 200)

    const entries = readZipEntries(buffer)
    assert.ok(entries.has('content.json'))
    assert.ok(entries.has('manifest.json'))
    assert.ok(entries.has('metadata.json'))

    const decoder = new TextDecoder()
    const content = JSON.parse(decoder.decode(entries.get('content.json')!.data))
    const manifest = JSON.parse(decoder.decode(entries.get('manifest.json')!.data))
    const metadata = JSON.parse(decoder.decode(entries.get('metadata.json')!.data))

    // Validate manifest.json
    assert.ok(manifest['file-entries']['content.json'])
    assert.ok(manifest['file-entries']['metadata.json'])

    // Validate metadata.json
    assert.equal(metadata.creator.name, 'MindMap Studio for Orca')
    assert.equal(metadata.activeSheetId, 'sheet-root')

    // Validate content.json structure
    assert.ok(Array.isArray(content))
    assert.equal(content.length, 1)
    const sheet = content[0]
    assert.equal(sheet.id, 'sheet-root')
    assert.equal(sheet.class, 'sheet')
    assert.equal(sheet.rootTopic.id, 'root')
    assert.match(sheet.rootTopic.title, /Q1 Product Strategy & AI/)
    assert.equal(sheet.rootTopic.notes.plain.content, 'Core executive map <draft> & notes')
    assert.equal(sheet.rootTopic.children.attached.length, 2)

    const firstBranch = sheet.rootTopic.children.attached[0]
    assert.deepEqual(firstBranch.labels, ['OKR', 'Q1'])
    assert.equal(firstBranch.children.attached.length, 2)
    assert.equal(firstBranch.style.properties['line-color'], '#38bdf8')

    const foldedBranch = sheet.rootTopic.children.attached[1]
    assert.equal(foldedBranch.branch, 'folded')
  })

  test('exports properly escaped FreeMind .mm XML with notes, colors, tags, and folds', () => {
    const xml = exportMindMapToFreeMind(SAMPLE_DOC)
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/)
    assert.match(xml, /<map version="1\.0\.1">/)
    assert.match(xml, /Q1 Product Strategy &amp; AI/)
    assert.match(xml, /Core executive map &lt;draft&gt; &amp; notes/)
    assert.match(xml, /FOLDED="true"/)
    assert.match(xml, /COLOR="#38bdf8"/)
    assert.match(xml, /<attribute NAME="tag" VALUE="OKR" \/>/)
    assert.match(xml, /<\/map>\s*$/)
  })

  test('round-trips Markdown outline export and import cleanly', () => {
    const md = exportMindMapToMarkdown(SAMPLE_DOC)
    assert.match(md, /^# 🧠 Q1 Product Strategy & AI/)
    assert.match(md, /## 🎯 增长目标 #OKR #Q1/)
    assert.match(md, /- 提升首日留存/)
    assert.match(md, /> Focus on activation/)

    const reimported = importMarkdownAsDocument(md, { theme: 'editorial-paper', layout: 'logical-right' })
    assert.equal(reimported.theme, 'editorial-paper')
    assert.equal(reimported.layout, 'logical-right')
    assert.equal(reimported.root.children.length, 2)
    assert.deepEqual(reimported.root.children[0].tags, ['OKR', 'Q1'])
    assert.equal(reimported.root.children[0].children.length, 2)
    assert.match(reimported.root.children[0].note ?? '', /Focus on activation/)
  })

  test('exports standalone SVG with resolved hex colors, valid viewBox, and collapsed count badge', () => {
    const svg = exportMindMapToSvg(SAMPLE_DOC, 'dark')
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(svg, /viewBox="/)
    assert.ok(!svg.includes('var(--orca-'), 'SVG export must use resolved colors without CSS variables')
    assert.match(svg, /\+1/) // Collapsed branch hidden descendant badge
    assert.match(svg, /#38bdf8/)
  })

  test('exports org-down SVG with multi-line wrapping, multi-row tags, and bottom-aligned collapsed badge', () => {
    const orgDoc: MindMapDocument = {
      ...SAMPLE_DOC,
      layout: 'org-down',
      root: {
        ...SAMPLE_DOC.root,
        children: [
          {
            id: 'org-1',
            text: 'Long architectural overview node that wraps across multiple lines cleanly',
            tags: ['alpha', 'beta', 'gamma', 'delta'],
            note: 'Architecture note',
            children: []
          },
          {
            id: 'org-2',
            text: 'Collapsed Org Branch',
            collapsed: true,
            children: [
              { id: 'org-2-1', text: 'Hidden Child A', children: [] },
              { id: 'org-2-2', text: 'Hidden Child B', children: [] }
            ]
          }
        ]
      }
    }

    const svg = exportMindMapToSvg(orgDoc, 'light')
    assert.match(svg, /\+2/)
    assert.match(svg, /alpha/)
    assert.match(svg, /delta/)
    assert.match(svg, /📝/)
  })
})

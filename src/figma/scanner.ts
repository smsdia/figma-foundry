import type { ColorRecord, ScanResult, ScanScope, TextRecord } from '../core/model'
import { readCollections, readColorTokens, readTextStyles } from './tokens'

import { OWNER_KEY } from '../shared/owner'

const YIELD_EVERY = 500
const tick = () => new Promise<void>((r) => setTimeout(r, 0))

interface Hooks {
  onProgress: (done: number, total: number) => void
  isCancelled: () => boolean
  /** 숨겨진 Paint도 읽는다. 미사용 판정처럼 사용처를 빠짐없이 찾아야 할 때 쓴다. */
  includeHidden?: boolean
}

async function roots(scope: ScanScope): Promise<readonly SceneNode[]> {
  if (scope === 'selection') return figma.currentPage.selection
  const pages = scope === 'page' ? [figma.currentPage] : figma.root.children
  const out: SceneNode[] = []
  for (const p of pages) {
    await p.loadAsync() // dynamic-page: 다른 페이지는 읽기 전에 로드해야 한다.
    out.push(...p.children)
  }
  return out
}

function readPaints(node: SceneNode, inInstance: boolean, out: ColorRecord[], includeHidden: boolean) {
  if (!('fills' in node && 'strokes' in node)) return
  for (const kind of ['fill', 'stroke'] as const) {
    const paints = kind === 'fill' ? node.fills : node.strokes
    if (!Array.isArray(paints)) continue // figma.mixed 등
    const styleId = kind === 'fill' ? node.fillStyleId : node.strokeStyleId
    paints.forEach((p: Paint, index: number) => {
      if (p.type !== 'SOLID' || (p.visible === false && !includeHidden)) return
      out.push({
        nodeId: node.id,
        kind,
        index,
        r: p.color.r,
        g: p.color.g,
        b: p.color.b,
        paintOpacity: p.opacity ?? 1,
        blendMode: p.blendMode ?? 'NORMAL',
        boundVariableId: p.boundVariables?.color?.id,
        paintStyleId: typeof styleId === 'string' && styleId ? styleId : undefined,
        inInstance,
      })
    })
  }
}

function readText(node: TextNode, inInstance: boolean, out: TextRecord[]) {
  const segs = node.getStyledTextSegments([
    'fontName',
    'fontSize',
    'lineHeight',
    'letterSpacing',
    'textCase',
    'textDecoration',
    'textStyleId',
  ])
  for (const s of segs) {
    out.push({
      nodeId: node.id,
      start: s.start,
      end: s.end,
      fontFamily: s.fontName.family,
      fontStyle: s.fontName.style,
      fontSize: s.fontSize,
      lineHeight: s.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: s.lineHeight.unit, value: s.lineHeight.value },
      letterSpacing: { unit: s.letterSpacing.unit, value: s.letterSpacing.value },
      textCase: s.textCase,
      textDecoration: s.textDecoration,
      textStyleId: s.textStyleId || undefined,
      inInstance,
      mixed: segs.length > 1,
      paragraph: [
        node.getRangeParagraphSpacing(s.start, s.end),
        node.getRangeParagraphIndent(s.start, s.end),
        node.getRangeListSpacing(s.start, s.end),
      ].some((v) => v !== 0),
    })
  }
}

/** 읽기 전용 스캔. 일정 노드마다 제어권을 양보하고 진행률을 보고하며, 취소를 지원한다. */
export async function scan(scope: ScanScope, { onProgress, isCancelled, includeHidden = false }: Hooks): Promise<ScanResult> {
  const result: ScanResult = { colors: [], texts: [], skipped: [], nodeCount: 0, tokens: { colors: [], textStyles: [], collections: [] } }
  const stack = (await roots(scope)).map((node) => ({ node, inInstance: false }))
  let total = stack.length

  while (stack.length) {
    if (isCancelled()) throw new Error('cancelled')
    const { node, inInstance } = stack.pop()!
    if (node.getPluginData(OWNER_KEY)) continue

    result.nodeCount++
    readPaints(node, inInstance, result.colors, includeHidden)
    if (node.type === 'TEXT') {
      if (node.hasMissingFont) result.skipped.push({ nodeId: node.id, reason: '누락된 폰트' })
      else readText(node, inInstance, result.texts)
    }
    if ('children' in node) {
      const nested = inInstance || node.type === 'INSTANCE'
      for (const c of node.children) stack.push({ node: c, inInstance: nested })
      total += node.children.length
    }
    if (result.nodeCount % YIELD_EVERY === 0) {
      onProgress(result.nodeCount, total)
      await tick()
    }
  }
  onProgress(result.nodeCount, result.nodeCount)
  result.tokens = { colors: await readColorTokens(), textStyles: await readTextStyles(), collections: await readCollections() }
  return result
}

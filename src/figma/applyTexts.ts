import { textKey, type TextProps } from '../core/typography'
import { diffSnapshots } from '../core/verify'
import type { ApplyReport, ApplyTextItem } from '../shared/messages'
import { OWNER_KEY } from '../shared/owner'

const YIELD_EVERY = 100
const tick = () => new Promise<void>((r) => setTimeout(r, 0))

/** figma.mixed(symbol)까지 문자열로 바꿔서 비교할 수 있게 한다. */
const ser = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'symbol' ? 'mixed' : x)) ?? 'undefined'
const isMixed = (v: unknown) => typeof v === 'symbol'

/** 구간의 7개 속성을 읽는다. 구간 안에서 값이 섞여 있으면 null. */
function readProps(node: TextNode, s: number, e: number): TextProps | null {
  const font = node.getRangeFontName(s, e)
  const size = node.getRangeFontSize(s, e)
  const lh = node.getRangeLineHeight(s, e)
  const ls = node.getRangeLetterSpacing(s, e)
  const tc = node.getRangeTextCase(s, e)
  const td = node.getRangeTextDecoration(s, e)
  if (isMixed(font) || isMixed(size) || isMixed(lh) || isMixed(ls) || isMixed(tc) || isMixed(td)) return null
  return {
    fontFamily: font.family,
    fontStyle: font.style,
    fontSize: size,
    lineHeight: lh.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: lh.unit, value: lh.value },
    letterSpacing: { unit: ls.unit, value: ls.value },
    textCase: tc,
    textDecoration: td,
  }
}

/** 연결 전후로 그대로여야 하는 서식. 스타일이 정하는 7개 속성은 readProps로 따로 비교한다. */
function capture(node: TextNode, s: number, e: number): Record<string, string> {
  return {
    fills: ser(node.getRangeFills(s, e)),
    fillStyleId: ser(node.getRangeFillStyleId(s, e)),
    hyperlink: ser(node.getRangeHyperlink(s, e)),
    paragraphSpacing: ser(node.getRangeParagraphSpacing(s, e)),
    paragraphIndent: ser(node.getRangeParagraphIndent(s, e)),
    listSpacing: ser(node.getRangeListSpacing(s, e)),
    decorationStyle: ser(node.getRangeTextDecorationStyle(s, e)),
    decorationOffset: ser(node.getRangeTextDecorationOffset(s, e)),
    decorationThickness: ser(node.getRangeTextDecorationThickness(s, e)),
    decorationColor: ser(node.getRangeTextDecorationColor(s, e)),
    decorationSkipInk: ser(node.getRangeTextDecorationSkipInk(s, e)),
  }
}

/** 스타일이 덮어쓸 수 있는 단락·장식 속성을 원래 값으로 되돌린다. 값이 섞여 있어서 되돌릴 수 없는 항목은 건너뛴다. */
function restoreExtras(node: TextNode, s: number, e: number, before: { paragraphSpacing: number | symbol; paragraphIndent: number | symbol; listSpacing: number | symbol }) {
  if (typeof before.paragraphSpacing === 'number') node.setRangeParagraphSpacing(s, e, before.paragraphSpacing)
  if (typeof before.paragraphIndent === 'number') node.setRangeParagraphIndent(s, e, before.paragraphIndent)
  if (typeof before.listSpacing === 'number') node.setRangeListSpacing(s, e, before.listSpacing)
}

async function applyProps(style: TextStyle, p: TextProps) {
  style.fontName = { family: p.fontFamily, style: p.fontStyle }
  style.fontSize = p.fontSize
  style.lineHeight = p.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: p.lineHeight.unit, value: p.lineHeight.value ?? 0 }
  style.letterSpacing = { unit: p.letterSpacing.unit, value: p.letterSpacing.value }
  style.textCase = p.textCase as TextCase
  style.textDecoration = p.textDecoration as TextDecoration
}

/**
 * 승인된 토큰으로 Text Style을 만들거나 재사용하고, 텍스트 구간 단위로 연결한다.
 * 이름과 기존 스타일을 먼저 검사해서 문제가 있으면 아무것도 변경하지 않는다.
 * 폰트를 불러오지 못하거나, 분석 이후 서식이 바뀌었거나, 연결 후 서식이 달라지면 해당 구간은 원본으로 두고 사유를 보고한다.
 */
export async function applyTexts(items: ApplyTextItem[], onProgress: (done: number, total: number) => void): Promise<ApplyReport> {
  const report: ApplyReport = { errors: [], created: 0, reused: 0, bound: 0, failed: [] }

  // 사전 검사
  const local = await figma.getLocalTextStylesAsync()
  const taken = new Set(local.map((s) => s.name))
  const reusable = new Map<string, TextStyle>()
  for (const item of items) {
    if (item.existingId) {
      const s = local.find((x) => x.id === item.existingId)
      const same =
        s &&
        textKey({
          fontFamily: s.fontName.family,
          fontStyle: s.fontName.style,
          fontSize: s.fontSize,
          lineHeight: s.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: s.lineHeight.unit, value: s.lineHeight.value },
          letterSpacing: { unit: s.letterSpacing.unit, value: s.letterSpacing.value },
          textCase: s.textCase,
          textDecoration: s.textDecoration,
        }) === textKey(item.props)
      if (!s || !same) report.errors.push(`기존 Text Style을 재사용할 수 없습니다(삭제되었거나 값이 바뀜): ${item.name}`)
      else reusable.set(item.existingId, s)
    } else {
      const name = item.name.trim()
      if (!name) report.errors.push('이름이 비어 있는 Text Style이 있습니다.')
      else if (taken.has(name)) report.errors.push(`이미 있는 이름입니다: ${name}`)
      else taken.add(name)
    }
  }
  if (report.errors.length) return report

  const total = items.reduce((n, i) => n + i.targets.length, 0)
  let done = 0
  const failAll = (item: ApplyTextItem, reason: string) => {
    for (const t of item.targets) report.failed.push({ nodeId: t.nodeId, reason })
    done += item.targets.length
  }

  for (const item of items) {
    // 스타일에 쓸 폰트를 먼저 불러온다. 없으면 스타일을 만들지 않고 이 항목 전체를 제외한다.
    try {
      await figma.loadFontAsync({ family: item.props.fontFamily, style: item.props.fontStyle })
    } catch {
      failAll(item, `폰트를 불러올 수 없음: ${item.props.fontFamily} ${item.props.fontStyle}`)
      continue
    }

    let style: TextStyle
    if (item.existingId) {
      style = reusable.get(item.existingId)!
      report.reused++
    } else {
      style = figma.createTextStyle()
      style.name = item.name.trim()
      await applyProps(style, item.props)
      style.setPluginData(OWNER_KEY, '1')
      report.created++
    }

    for (const t of item.targets) {
      if (++done % YIELD_EVERY === 0) {
        onProgress(done, total)
        await tick()
      }
      const node = await figma.getNodeByIdAsync(t.nodeId)
      if (!node || node.removed || node.type !== 'TEXT') {
        report.failed.push({ nodeId: t.nodeId, reason: '노드를 찾을 수 없음' })
        continue
      }
      if (node.hasMissingFont) {
        report.failed.push({ nodeId: t.nodeId, reason: '누락된 폰트' })
        continue
      }
      if (t.end > node.characters.length) {
        report.failed.push({ nodeId: t.nodeId, reason: '분석 이후 텍스트가 바뀜' })
        continue
      }

      try {
        // 구간에 쓰인 폰트를 모두 불러와야 서식을 바꿀 수 있다.
        for (const f of node.getRangeAllFontNames(0, node.characters.length)) await figma.loadFontAsync(f)

        const current = readProps(node, t.start, t.end)
        const styleId = node.getRangeTextStyleId(t.start, t.end)
        if (!current || textKey(current) !== textKey(item.props) || (styleId !== '' && styleId !== figma.mixed)) {
          report.failed.push({ nodeId: t.nodeId, reason: '분석 이후 서식이 바뀜' })
          continue
        }

        const before = capture(node, t.start, t.end)
        const spacing = {
          paragraphSpacing: node.getRangeParagraphSpacing(t.start, t.end),
          paragraphIndent: node.getRangeParagraphIndent(t.start, t.end),
          listSpacing: node.getRangeListSpacing(t.start, t.end),
        }

        // 연결 후에 단락 속성을 다시 쓰면 Figma가 스타일 연결을 풀어버린다. 여기서는 복원하지 않고 검증만 한다.
        await node.setRangeTextStyleIdAsync(t.start, t.end, style.id)

        const after = readProps(node, t.start, t.end)
        const changed = diffSnapshots(before, capture(node, t.start, t.end))
        if (!after || textKey(after) !== textKey(item.props)) changed.push('textStyle')
        const gotId = node.getRangeTextStyleId(t.start, t.end)
        if (gotId !== style.id) changed.push(`textStyleId(기대 ${style.id} / 실제 ${ser(gotId)})`)

        if (changed.length) {
          // 원본으로 되돌린다: 스타일 연결을 풀고 7개 속성을 원래 값으로 쓴다.
          await node.setRangeTextStyleIdAsync(t.start, t.end, '')
          node.setRangeFontName(t.start, t.end, { family: current.fontFamily, style: current.fontStyle })
          node.setRangeFontSize(t.start, t.end, current.fontSize)
          node.setRangeLineHeight(t.start, t.end, current.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: current.lineHeight.unit, value: current.lineHeight.value ?? 0 })
          node.setRangeLetterSpacing(t.start, t.end, { unit: current.letterSpacing.unit, value: current.letterSpacing.value })
          node.setRangeTextCase(t.start, t.end, current.textCase as TextCase)
          node.setRangeTextDecoration(t.start, t.end, current.textDecoration as TextDecoration)
          restoreExtras(node, t.start, t.end, spacing)
          report.failed.push({ nodeId: t.nodeId, reason: `연결 후 서식 변경으로 원본 복원: ${changed.join(', ')}` })
        } else {
          report.bound++
        }
      } catch (e) {
        report.failed.push({ nodeId: t.nodeId, reason: e instanceof Error ? e.message : String(e) })
      }
    }
  }
  onProgress(total, total)
  return report
}

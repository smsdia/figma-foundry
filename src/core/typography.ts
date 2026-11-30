import type { TextRecord } from './model'

export interface TextGroup {
  key: string
  label: string
  fontFamily: string
  fontStyle: string
  fontSize: number
  lineHeight: string
  letterSpacing: string
  textCase: string
  textDecoration: string
  /** 구간 수. */
  count: number
  /** 단일 서식 노드에서 나온 구간 수. */
  plain: number
  /** 혼합 서식 노드에서 나온 구간 수. */
  mixed: number
  linked: number
  nodeIds: string[]
}

const num = (v: number) => String(Math.round(v * 100) / 100)

export const lineHeightLabel = (l: TextRecord['lineHeight']) =>
  l.unit === 'AUTO' ? 'Auto' : `${num(l.value ?? 0)}${l.unit === 'PERCENT' ? '%' : 'px'}`

export const letterSpacingLabel = (l: TextRecord['letterSpacing']) => `${num(l.value)}${l.unit === 'PERCENT' ? '%' : 'px'}`

export type TextProps = Pick<
  TextRecord,
  'fontFamily' | 'fontStyle' | 'fontSize' | 'lineHeight' | 'letterSpacing' | 'textCase' | 'textDecoration'
>

/** 질문 4에서 정한 7개 속성으로 만든 동일성 키. 기존 Text Style과의 매칭에도 쓴다. */
export const textKey = (r: TextProps) =>
  [r.fontFamily, r.fontStyle, r.fontSize, lineHeightLabel(r.lineHeight), letterSpacingLabel(r.letterSpacing), r.textCase, r.textDecoration].join('|')

/** 정확 일치: 질문 4에서 정한 7개 속성이 모두 같을 때만 같은 스타일로 본다. 사용 빈도 내림차순. */
export function groupTexts(records: TextRecord[]): TextGroup[] {
  const map = new Map<string, TextGroup>()
  for (const r of records) {
    const lineHeight = lineHeightLabel(r.lineHeight)
    const letterSpacing = letterSpacingLabel(r.letterSpacing)
    const key = textKey(r)
    let g = map.get(key)
    if (!g) {
      g = {
        key,
        label: `${r.fontFamily} ${r.fontStyle} ${num(r.fontSize)}/${lineHeight}`,
        fontFamily: r.fontFamily,
        fontStyle: r.fontStyle,
        fontSize: r.fontSize,
        lineHeight,
        letterSpacing,
        textCase: r.textCase,
        textDecoration: r.textDecoration,
        count: 0,
        plain: 0,
        mixed: 0,
        linked: 0,
        nodeIds: [],
      }
      map.set(key, g)
    }
    g.count++
    if (!g.nodeIds.includes(r.nodeId)) g.nodeIds.push(r.nodeId)
    if (r.mixed) g.mixed++
    else g.plain++
    if (r.textStyleId) g.linked++
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}

import { toHex } from './color'
import type { ColorRecord, ColorTarget, ExistingColorToken, ExistingTextStyle, TextRecord, TextTarget } from './model'
import { groupTexts, textKey, type TextProps } from './typography'

/** 연결 대상에서 빠지는 이유별 건수. 검증 리포트의 기초 자료가 된다. */
export interface Excluded {
  /** 인스턴스 내부(오버라이드 여부 판별 전까지 보류). */
  instance: number
  /** 이미 변수나 스타일에 연결되어 있어 그대로 둔다. */
  alreadyLinked: number
  /** Paint blendMode가 NORMAL이 아니라 외형 보존을 보장할 수 없다(MVP 제외). */
  blendMode: number
}

export interface PlanItem {
  key: string
  /** 새로 만들 때 쓸 이름. UI에서 편집한다. 재사용 항목에서는 쓰지 않는다. */
  name: string
  /** 연결 대상 건수(이미 연결되었거나 인스턴스 내부인 항목은 제외). */
  bindCount: number
  /** 연결 대상이 있는 노드 ID(중복 없음). 사용처 이동에 쓴다. */
  nodeIds: string[]
  /** 재사용할 기존 토큰. 없으면 새로 만든다. */
  existing?: { id: string; name: string }
  /** 값이 같은 기존 토큰이 여럿이라 사용자가 골라야 한다. */
  candidates: { id: string; name: string }[]
  enabled: boolean
}

export interface ColorPlanItem extends PlanItem {
  hex: string
  r: number
  g: number
  b: number
  /** 토큰의 알파. Figma는 변수를 연결하면 Paint opacity를 변수 알파로 정하므로 원래 Paint opacity와 같아야 한다. */
  alpha: number
  /** 연결할 Paint 위치 목록. 적용 단계가 이 위치를 다시 읽어서 검사한 뒤 연결한다. */
  targets: ColorTarget[]
}

export interface TextPlanItem extends PlanItem {
  label: string
  /** Text Style을 만들 때 쓰는 7개 속성. */
  props: TextProps
  /** 연결할 텍스트 구간. 적용 단계가 다시 읽어서 검사한 뒤 연결한다. */
  targets: TextTarget[]
  /** 단락 간격·들여쓰기·목록 간격이 있는 구간 수. 스타일이 이 값을 덮어쓰면 적용에서 제외될 수 있다. */
  paragraphWarn: number
}

export interface Plan<T> {
  items: T[]
  excluded: Excluded
}

const byte = (v: number) => Math.round(v * 255)
const sameRgba = (a: ExistingColorToken, r: ColorRecord) =>
  byte(a.r) === byte(r.r) && byte(a.g) === byte(r.g) && byte(a.b) === byte(r.b) && Math.abs(a.a - r.paintOpacity) < 0.001

const alphaSuffix = (a: number) => (a >= 0.9995 ? '' : `-a${Math.round(a * 100)}`)

/** 이름이 겹치면 숫자를 붙여 유일하게 만든다. */
function uniqueName(base: string, taken: Set<string>) {
  let name = base
  for (let i = 2; taken.has(name); i++) name = `${base}-${i}`
  taken.add(name)
  return name
}

/** 값이 같은 후보가 여럿이면 플러그인 소유 토큰이 하나일 때만 자동 선택하고, 아니면 사용자가 고른다(질문 2). */
function choose<T extends { id: string; name: string; owned: boolean }>(matches: T[]) {
  const candidates = matches.map(({ id, name }) => ({ id, name }))
  const owned = matches.filter((m) => m.owned)
  const pick = matches.length === 1 ? matches[0] : owned.length === 1 ? owned[0] : undefined
  return { candidates, existing: pick && { id: pick.id, name: pick.name } }
}

export function planColors(records: ColorRecord[], existing: ExistingColorToken[]): Plan<ColorPlanItem> {
  const excluded: Excluded = { instance: 0, alreadyLinked: 0, blendMode: 0 }
  const groups = new Map<string, { sample: ColorRecord; bindCount: number; nodeIds: string[]; targets: ColorTarget[] }>()

  for (const r of records) {
    if (r.boundVariableId || r.paintStyleId) { excluded.alreadyLinked++; continue }
    if (r.inInstance) { excluded.instance++; continue }
    if (r.blendMode !== 'NORMAL') { excluded.blendMode++; continue }
    // 질문 13-A: 토큰은 RGBA 단위다. RGB가 같아도 opacity가 다르면 별도 토큰이다.
    const key = `${toHex(r)}@${Math.round(r.paintOpacity * 1000)}`
    const g = groups.get(key) ?? { sample: r, bindCount: 0, nodeIds: [], targets: [] }
    g.bindCount++
    g.targets.push({ nodeId: r.nodeId, kind: r.kind, index: r.index })
    if (!g.nodeIds.includes(r.nodeId)) g.nodeIds.push(r.nodeId)
    groups.set(key, g)
  }

  const taken = new Set(existing.map((t) => t.name))
  const items = [...groups.entries()]
    .sort((a, b) => b[1].bindCount - a[1].bindCount)
    .map(([key, { sample, bindCount, nodeIds, targets }]): ColorPlanItem => {
      // RGBA가 정확히 같은 기존 변수만 재사용한다(의미가 부여된 반투명 토큰을 임의로 통합하지 않는다).
      const { candidates, existing: found } = choose(existing.filter((t) => sameRgba(t, sample)))
      const hex = toHex(sample)
      return {
        key, hex, r: sample.r, g: sample.g, b: sample.b, alpha: sample.paintOpacity, bindCount, nodeIds, targets, candidates, existing: found,
        name: found ? found.name : uniqueName(`color/${hex.slice(1)}${alphaSuffix(sample.paintOpacity)}`, taken),
        enabled: !(candidates.length > 1 && !found),
      }
    })
  return { items, excluded }
}

/**
 * 그룹 접두사를 붙인다. 자동 이름의 첫 구간('color', 'text')은 접두사로 바꾸고,
 * 이미 사용자가 지은 이름이면 앞에 붙인다. 접두사의 앞뒤 슬래시와 공백은 무시한다.
 */
export function withPrefix(name: string, prefix: string) {
  const p = prefix.trim().replace(/^\/+|\/+$/g, '')
  if (!p) return name
  const parts = name.split('/')
  return parts.length > 1 && (parts[0] === 'color' || parts[0] === 'text') ? [p, ...parts.slice(1)].join('/') : `${p}/${name}`
}

const slug = (s: string) => s.replace(/\s+/g, '-').replace(/%/g, 'pct').replace(/\//g, '')

export function planTexts(records: TextRecord[], existing: ExistingTextStyle[]): Plan<TextPlanItem> {
  const excluded: Excluded = { instance: 0, alreadyLinked: 0, blendMode: 0 }
  const bindable: TextRecord[] = []
  for (const r of records) {
    if (r.textStyleId) excluded.alreadyLinked++
    else if (r.inInstance) excluded.instance++
    else bindable.push(r)
  }

  const taken = new Set(existing.map((t) => t.name))
  const byKey = new Map<string, ExistingTextStyle[]>()
  for (const t of existing) byKey.set(textKey(t), [...(byKey.get(textKey(t)) ?? []), t])

  const samples = new Map<string, { props: TextProps; targets: TextTarget[]; paragraphWarn: number }>()
  for (const r of bindable) {
    const key = textKey(r)
    const s = samples.get(key) ?? {
      props: {
        fontFamily: r.fontFamily, fontStyle: r.fontStyle, fontSize: r.fontSize, lineHeight: r.lineHeight,
        letterSpacing: r.letterSpacing, textCase: r.textCase, textDecoration: r.textDecoration,
      },
      targets: [],
      paragraphWarn: 0,
    }
    s.targets.push({ nodeId: r.nodeId, start: r.start, end: r.end })
    if (r.paragraph) s.paragraphWarn++
    samples.set(key, s)
  }

  const items = groupTexts(bindable).map((g): TextPlanItem => {
    const { candidates, existing: found } = choose(byKey.get(g.key) ?? [])
    const base = `text/${slug(`${g.fontFamily}-${g.fontStyle}-${g.fontSize}-${g.lineHeight}`)}`
    const { props, targets, paragraphWarn } = samples.get(g.key)!
    return {
      key: g.key, label: g.label, props, targets, paragraphWarn, bindCount: g.count, nodeIds: g.nodeIds, candidates, existing: found,
      name: found ? found.name : uniqueName(base, taken),
      enabled: !(candidates.length > 1 && !found),
    }
  })
  return { items, excluded }
}

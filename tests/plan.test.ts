import { describe, expect, it } from 'vitest'
import { planColors, planTexts } from '../src/core/plan'
import type { ColorRecord, ExistingColorToken, ExistingTextStyle, TextRecord } from '../src/core/model'

const c = (over: Partial<ColorRecord> = {}): ColorRecord => ({
  nodeId: '1:1', kind: 'fill', index: 0, r: 1, g: 0, b: 0, paintOpacity: 1, blendMode: 'NORMAL', inInstance: false, ...over,
})
const tok = (over: Partial<ExistingColorToken> = {}): ExistingColorToken => ({
  id: 'V:1', name: 'brand/red', r: 1, g: 0, b: 0, a: 1, owned: false, ...over,
})
const t = (over: Partial<TextRecord> = {}): TextRecord => ({
  nodeId: '1:1', start: 0, end: 1, fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16,
  lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PERCENT', value: 0 },
  textCase: 'ORIGINAL', textDecoration: 'NONE', inInstance: false, mixed: false, paragraph: false, ...over,
})

describe('planColors', () => {
  it('RGB가 같아도 opacity가 다르면 별도 RGBA 토큰이고, 알파가 토큰에 담긴다', () => {
    const p = planColors([c(), c(), c({ paintOpacity: 0.5 })], [])
    expect(p.items.map((i) => [i.name, i.alpha, i.bindCount])).toEqual([
      ['color/FF0000', 1, 2],
      ['color/FF0000-a50', 0.5, 1],
    ])
  })

  it('Fill과 Stroke는 같은 RGBA면 같은 토큰을 공유한다', () => {
    const p = planColors([c({ nodeId: 'a' }), c({ nodeId: 'a', kind: 'stroke' })], [])
    expect([p.items.length, p.items[0].bindCount]).toEqual([1, 2])
  })

  it('값이 같은 기존 변수를 재사용하고, 새 이름을 만들지 않는다', () => {
    const [i] = planColors([c()], [tok()]).items
    expect(i.existing).toEqual({ id: 'V:1', name: 'brand/red' })
  })

  it('이미 연결되었거나 인스턴스 내부인 항목은 연결 대상에서 제외하고 건수를 센다', () => {
    const p = planColors([c({ boundVariableId: 'V:9' }), c({ paintStyleId: 'S:1' }), c({ inInstance: true })], [])
    expect(p.items).toEqual([])
    expect(p.excluded).toEqual({ instance: 1, alreadyLinked: 2, blendMode: 0 })
  })

  it('NORMAL이 아닌 Paint blendMode는 연결 대상에서 제외하고 건수를 센다', () => {
    const p = planColors([c({ blendMode: 'OVERLAY' }), c()], [])
    expect([p.items[0].bindCount, p.excluded.blendMode]).toEqual([1, 1])
  })

  it('기존 변수는 RGBA가 정확히 같을 때만 재사용한다(알파가 다르면 통합하지 않는다)', () => {
    expect(planColors([c()], [tok({ a: 0.5 })]).items[0].existing).toBeUndefined()
    expect(planColors([c({ paintOpacity: 0.5 })], [tok({ a: 0.5 })]).items[0].existing?.id).toBe('V:1')
  })

  it('후보가 여럿이면 소유 토큰이 하나일 때만 자동 선택하고, 아니면 비활성으로 사용자 선택을 기다린다', () => {
    const two = [tok({ id: 'V:1' }), tok({ id: 'V:2', name: 'x' })]
    const [a] = planColors([c()], two).items
    expect([a.existing, a.enabled, a.candidates.length]).toEqual([undefined, false, 2])
    const [b] = planColors([c()], [tok({ id: 'V:1' }), tok({ id: 'V:2', name: 'x', owned: true })]).items
    expect(b.existing?.id).toBe('V:2')
  })

  it('새 이름이 기존 이름과 겹치면 숫자를 붙인다', () => {
    const [i] = planColors([c({ g: 1 })], [tok({ name: 'color/FFFF00', g: 0.5 })]).items
    expect(i.name).toBe('color/FFFF00-2')
  })
})

describe('planTexts', () => {
  const style = (over: Partial<ExistingTextStyle> = {}): ExistingTextStyle => ({
    id: 'S:1', name: 'Body', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16,
    lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PERCENT', value: 0 },
    textCase: 'ORIGINAL', textDecoration: 'NONE', owned: false, ...over,
  })

  it('7개 속성이 모두 같은 기존 Text Style만 재사용한다', () => {
    expect(planTexts([t()], [style()]).items[0].existing?.name).toBe('Body')
    expect(planTexts([t()], [style({ textCase: 'UPPER' })]).items[0].existing).toBeUndefined()
  })

  it('이미 Text Style이 있는 구간과 인스턴스 내부 구간은 제외한다', () => {
    const p = planTexts([t({ textStyleId: 'S:1' }), t({ inInstance: true }), t()], [])
    expect([p.items[0].bindCount, p.excluded]).toEqual([1, { instance: 1, alreadyLinked: 1, blendMode: 0 }])
  })
})

describe('사용처 노드 ID', () => {
  it('같은 노드가 여러 번 쓰여도 ID는 한 번만 담는다', () => {
    const [i] = planColors([c({ nodeId: 'a' }), c({ nodeId: 'a', kind: 'stroke' }), c({ nodeId: 'b' })], []).items
    expect([i.bindCount, i.nodeIds]).toEqual([3, ['a', 'b']])
  })
})

describe('단락 간격 경고', () => {
  it('단락 속성이 있는 구간 수를 항목별로 센다', () => {
    const [i] = planTexts([t({ paragraph: true }), t(), t({ paragraph: true })], []).items
    expect([i.bindCount, i.paragraphWarn]).toEqual([3, 2])
  })
})

describe('planTexts 적용 정보', () => {
  it('스타일 속성과 연결 대상 구간을 함께 담는다', () => {
    const [i] = planTexts([t({ nodeId: 'a', start: 0, end: 2 }), t({ nodeId: 'a', start: 2, end: 5 })], []).items
    expect(i.props.fontSize).toBe(16)
    expect(i.targets).toEqual([
      { nodeId: 'a', start: 0, end: 2 },
      { nodeId: 'a', start: 2, end: 5 },
    ])
  })
})

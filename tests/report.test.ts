import { describe, expect, it } from 'vitest'
import { buildStatus } from '../src/core/report'
import { withPrefix } from '../src/core/plan'
import type { ColorRecord, ScanResult, TextRecord } from '../src/core/model'

const c = (over: Partial<ColorRecord> = {}): ColorRecord => ({
  nodeId: '1:1', kind: 'fill', index: 0, r: 1, g: 0, b: 0, paintOpacity: 1, blendMode: 'NORMAL', inInstance: false, ...over,
})
const t = (over: Partial<TextRecord> = {}): TextRecord => ({
  nodeId: '1:1', start: 0, end: 1, fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16,
  lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 },
  textCase: 'ORIGINAL', textDecoration: 'NONE', inInstance: false, mixed: false, paragraph: false, ...over,
})
const scan = (over: Partial<ScanResult>): ScanResult => ({
  colors: [], texts: [], skipped: [], nodeCount: 0, tokens: { colors: [], textStyles: [], collections: [] }, ...over,
})
const count = (rows: { key: string; count: number }[], key: string) => rows.find((r) => r.key === key)!.count

describe('buildStatus', () => {
  it('색상: 각 항목이 한 범주에만 들어가서 합계가 전체와 같다', () => {
    const s = buildStatus(scan({
      colors: [
        c({ boundVariableId: 'V:1' }),
        c({ paintStyleId: 'S:1', inInstance: true }), // 연결이 인스턴스보다 우선
        c({ inInstance: true }),
        c({ blendMode: 'OVERLAY' }),
        c(),
      ],
    })).colors
    expect(['linked', 'instance', 'blend', 'todo'].map((k) => count(s.rows, k))).toEqual([2, 1, 1, 1])
    expect([s.total, s.coverage]).toEqual([5, 0.4])
  })

  it('텍스트: 누락 폰트 노드는 전체에 포함하고, 연결 비율을 계산한다', () => {
    const s = buildStatus(scan({
      texts: [t({ textStyleId: 'S:1' }), t({ nodeId: '1:2' })],
      skipped: [{ nodeId: '1:3', reason: '누락된 폰트' }],
    })).texts
    expect(['linked', 'todo', 'missing'].map((k) => count(s.rows, k))).toEqual([1, 1, 1])
    expect([s.total, s.rows.find((r) => r.key === 'missing')!.nodeIds]).toEqual([3, ['1:3']])
  })

  it('비어 있으면 비율은 0이다', () => {
    expect(buildStatus(scan({})).colors.coverage).toBe(0)
  })
})

describe('withPrefix', () => {
  it('자동 이름의 첫 구간은 접두사로 바꾸고, 직접 지은 이름 앞에는 붙인다', () => {
    expect(withPrefix('color/FF0000', 'primary')).toBe('primary/FF0000')
    expect(withPrefix('text/Inter-Regular-16-Auto', 'body')).toBe('body/Inter-Regular-16-Auto')
    expect(withPrefix('brand/red', 'primary')).toBe('primary/brand/red')
  })

  it('접두사의 슬래시와 공백은 무시하고, 비어 있으면 그대로 둔다', () => {
    expect(withPrefix('color/FF0000', ' /system/ ')).toBe('system/FF0000')
    expect(withPrefix('color/FF0000', '  ')).toBe('color/FF0000')
  })
})

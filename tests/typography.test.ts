import { describe, expect, it } from 'vitest'
import { groupTexts } from '../src/core/typography'
import type { TextRecord } from '../src/core/model'

const rec = (over: Partial<TextRecord>): TextRecord => ({
  nodeId: '1:1',
  start: 0,
  end: 3,
  fontFamily: 'Inter',
  fontStyle: 'Regular',
  paragraph: false,
  fontSize: 16,
  lineHeight: { unit: 'PIXELS', value: 24 },
  letterSpacing: { unit: 'PERCENT', value: 0 },
  textCase: 'ORIGINAL',
  textDecoration: 'NONE',
  inInstance: false,
  mixed: false,
  ...over,
})

describe('groupTexts', () => {
  it('textCase·textDecoration이 다르면 다른 스타일로 본다', () => {
    const g = groupTexts([rec({}), rec({}), rec({ textCase: 'UPPER' }), rec({ textDecoration: 'UNDERLINE' })])
    expect(g.map((x) => x.count)).toEqual([2, 1, 1])
  })

  it('일반 텍스트와 혼합 서식 텍스트, 연결 건수를 구분해서 센다', () => {
    const [g] = groupTexts([rec({}), rec({ mixed: true }), rec({ textStyleId: 'S:1' })])
    expect([g.count, g.plain, g.mixed, g.linked]).toEqual([3, 2, 1, 1])
  })

  it('Auto 줄 높이와 값이 있는 줄 높이를 구분한다', () => {
    const g = groupTexts([rec({ lineHeight: { unit: 'AUTO' } }), rec({})])
    expect(g.map((x) => x.lineHeight).sort()).toEqual(['24px', 'Auto'])
  })
})

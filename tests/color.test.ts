import { describe, expect, it } from 'vitest'
import { groupColors, toHex } from '../src/core/color'
import type { ColorRecord } from '../src/core/model'

const rec = (over: Partial<ColorRecord>): ColorRecord => ({
  nodeId: '1:1',
  kind: 'fill',
  index: 0,
  r: 1,
  g: 0,
  b: 0,
  paintOpacity: 1,
  blendMode: 'NORMAL',
  inInstance: false,
  ...over,
})

describe('groupColors', () => {
  it('toHex', () => expect(toHex({ r: 1, g: 0.5, b: 0 })).toBe('#FF8000'))

  it('RGB와 Paint opacity가 같을 때만 묶고 빈도순으로 정렬한다', () => {
    const g = groupColors([rec({}), rec({}), rec({ paintOpacity: 0.5 }), rec({ boundVariableId: 'v' })])
    expect(g.map((x) => [x.hex, x.paintOpacity, x.count, x.linked])).toEqual([
      ['#FF0000', 1, 3, 1],
      ['#FF0000', 0.5, 1, 0],
    ])
  })
})

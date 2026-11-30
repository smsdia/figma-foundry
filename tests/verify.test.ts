import { describe, expect, it } from 'vitest'
import { diffSnapshots, verifyPaint, type PaintSnapshot } from '../src/core/verify'

const paint = (over: Partial<PaintSnapshot> = {}): PaintSnapshot => ({
  r: 0.2, g: 0.4, b: 0.8, opacity: 1, blendMode: 'NORMAL', visible: true, ...over,
})

describe('verifyPaint: 연결 전후 외형 동일성', () => {
  // Fill과 Stroke는 같은 Paint 구조이므로 두 경로에 같은 검증을 적용한다.
  for (const kind of ['Fill', 'Stroke']) {
    it(`${kind}: 색상, 실효 알파, blendMode, visible이 같으면 통과한다`, () => {
      expect(verifyPaint(paint({ opacity: 0.5 }), paint({ opacity: 0.5 }))).toEqual([])
    })

    it(`${kind}: 변수 알파가 원래 opacity와 다르면 실효 알파 변경으로 잡는다`, () => {
      expect(verifyPaint(paint({ opacity: 0.5 }), paint({ opacity: 1 }))).toEqual(['실효 알파 변경 (0.5 → 1)'])
    })
  }

  it('연결 후 blendMode가 NORMAL로 초기화되면 잡는다', () => {
    expect(verifyPaint(paint({ blendMode: 'OVERLAY' }), paint())).toEqual(['blendMode 변경 (OVERLAY → NORMAL)'])
  })

  it('색상이나 visible이 달라지면 잡고, 8비트 이하의 부동소수 오차는 무시한다', () => {
    expect(verifyPaint(paint(), paint({ r: 0.2 + 1e-6 }))).toEqual([])
    expect(verifyPaint(paint(), paint({ b: 0.5, visible: false }))).toHaveLength(2)
  })
})

describe('diffSnapshots: 텍스트 서식 보존', () => {
  const base = { fills: '[red]', hyperlink: 'link', paragraphSpacing: '0', fontSize: '16' }

  it('모든 속성이 같으면 빈 배열이다', () => {
    expect(diffSnapshots(base, { ...base })).toEqual([])
  })

  it('달라진 속성의 이름만 돌려준다', () => {
    expect(diffSnapshots(base, { ...base, fills: '[blue]', paragraphSpacing: '8' })).toEqual(['fills', 'paragraphSpacing'])
  })
})

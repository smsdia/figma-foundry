import { verifyPaint, type PaintSnapshot } from '../core/verify'

type PaintKind = 'fill' | 'stroke'
type Painted = MinimalFillsMixin & MinimalStrokesMixin

export const snapshot = (p: SolidPaint): PaintSnapshot => ({
  r: p.color.r,
  g: p.color.g,
  b: p.color.b,
  opacity: p.opacity ?? 1,
  blendMode: p.blendMode ?? 'NORMAL',
  visible: p.visible ?? true,
})

/**
 * Solid Paint 하나에 Color 변수를 연결한다.
 * Figma는 연결하면 Paint opacity를 변수 알파로 정하고 blendMode를 NORMAL로 되돌리므로,
 * 연결 후 다시 읽어서 원본과 비교하고 어긋나면 원본 Paint로 복원한다.
 */
export function bindPaint(node: Painted, kind: PaintKind, index: number, variable: Variable): { ok: true } | { ok: false; reasons: string[] } {
  const field = kind === 'fill' ? 'fills' : 'strokes'
  const original = node[field]
  if (!Array.isArray(original)) return { ok: false, reasons: ['혼합 Paint'] }
  const paint = original[index]
  if (!paint || paint.type !== 'SOLID') return { ok: false, reasons: ['Solid Paint가 아님'] }

  const next = [...original]
  next[index] = figma.variables.setBoundVariableForPaint(paint, 'color', variable)
  node[field] = next

  const after = node[field]
  const applied = Array.isArray(after) ? after[index] : undefined
  const reasons = applied && applied.type === 'SOLID' ? verifyPaint(snapshot(paint), snapshot(applied)) : ['연결 후 Paint를 읽을 수 없음']
  if (applied?.type === 'SOLID' && applied.boundVariables?.color?.id !== variable.id) reasons.push('변수 연결이 유지되지 않음')

  if (reasons.length) {
    node[field] = original // 불일치하면 원본으로 복원하고 제외 사유로 보고한다.
    return { ok: false, reasons }
  }
  return { ok: true }
}

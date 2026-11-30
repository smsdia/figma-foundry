/** 연결 전후 비교용 Paint 스냅샷. Figma API 타입에 의존하지 않는다. */
export interface PaintSnapshot {
  r: number
  g: number
  b: number
  opacity: number
  blendMode: string
  visible: boolean
}

const byte = (v: number) => Math.round(v * 255)

/**
 * 연결 후에도 외형이 같은지 비교하고 어긋난 항목을 돌려준다. 빈 배열이면 동일하다.
 * 변수를 연결하면 Figma가 opacity를 변수 알파로 정하므로, 연결 후 opacity가 원래 값과 같은지가 실효 알파 검증이다.
 */
export function verifyPaint(before: PaintSnapshot, after: PaintSnapshot): string[] {
  const reasons: string[] = []
  if (byte(before.r) !== byte(after.r) || byte(before.g) !== byte(after.g) || byte(before.b) !== byte(after.b)) {
    reasons.push(`색상 변경 (${byte(before.r)},${byte(before.g)},${byte(before.b)} → ${byte(after.r)},${byte(after.g)},${byte(after.b)})`)
  }
  if (Math.abs(before.opacity - after.opacity) >= 0.001) reasons.push(`실효 알파 변경 (${before.opacity} → ${after.opacity})`)
  if (before.blendMode !== after.blendMode) reasons.push(`blendMode 변경 (${before.blendMode} → ${after.blendMode})`)
  if (before.visible !== after.visible) reasons.push(`visible 변경 (${before.visible} → ${after.visible})`)
  return reasons
}

/**
 * 텍스트 구간의 서식 스냅샷(속성 이름 → 직렬화한 값)을 비교하고, 값이 달라진 속성 이름을 돌려준다.
 * Text Style 연결 전후에 글자색, 링크, 단락 간격 같은 서식이 그대로인지 확인하는 데 쓴다.
 */
export function diffSnapshots(before: Record<string, string>, after: Record<string, string>): string[] {
  return Object.keys(before).filter((k) => before[k] !== after[k])
}

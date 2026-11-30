import type { ColorRecord } from './model'

const hex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0').toUpperCase()

export const toHex = (c: Pick<ColorRecord, 'r' | 'g' | 'b'>) => `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`

export interface ColorGroup {
  hex: string
  paintOpacity: number
  count: number
  linked: number
  nodeIds: string[]
}

/** RGB와 Paint opacity가 모두 같은 항목만 한 그룹으로 묶는다(정확 일치). 사용 빈도 내림차순. */
export function groupColors(records: ColorRecord[]): ColorGroup[] {
  const map = new Map<string, ColorGroup>()
  for (const r of records) {
    const key = `${toHex(r)}@${r.paintOpacity}`
    const g = map.get(key) ?? { hex: toHex(r), paintOpacity: r.paintOpacity, count: 0, linked: 0, nodeIds: [] }
    g.count++
    if (!g.nodeIds.includes(r.nodeId)) g.nodeIds.push(r.nodeId)
    if (r.boundVariableId || r.paintStyleId) g.linked++
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}

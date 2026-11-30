import type { ScanResult } from './model'

/** 현황 한 줄: 건수와 사용처 이동에 쓸 노드 ID(중복 없음). */
export interface Row {
  key: string
  label: string
  count: number
  nodeIds: string[]
}

export interface Section {
  total: number
  /** 이미 변수나 스타일에 연결된 비율(0~1). 전체가 0이면 0. */
  coverage: number
  rows: Row[]
}

export interface Status {
  colors: Section
  texts: Section
}

function rows(defs: [string, string][]) {
  const map = new Map(defs.map(([key, label]) => [key, { key, label, count: 0, nodeIds: [] as string[] }]))
  const add = (key: string, nodeId: string) => {
    const r = map.get(key)!
    r.count++
    if (!r.nodeIds.includes(nodeId)) r.nodeIds.push(nodeId)
  }
  return { map, add }
}

/**
 * 분석 결과를 연결 현황으로 요약한다. 모든 항목은 정확히 한 범주에만 들어가므로 합계가 전체와 같다.
 * 범주 우선순위는 계획(plan)의 제외 규칙과 같다: 이미 연결 → 인스턴스 내부 → 블렌드 모드 → 연결 대상.
 */
export function buildStatus(scan: ScanResult): Status {
  const c = rows([
    ['linked', '변수 또는 Paint Style에 연결됨'],
    ['instance', '인스턴스 내부(보류)'],
    ['blend', '블렌드 모드가 NORMAL이 아님(제외)'],
    ['todo', '연결 대상(미연결)'],
  ])
  for (const r of scan.colors) {
    c.add(r.boundVariableId || r.paintStyleId ? 'linked' : r.inInstance ? 'instance' : r.blendMode !== 'NORMAL' ? 'blend' : 'todo', r.nodeId)
  }

  const t = rows([
    ['linked', 'Text Style에 연결됨'],
    ['instance', '인스턴스 내부(보류)'],
    ['missing', '누락된 폰트로 분석하지 못한 텍스트 노드'],
    ['todo', '연결 대상(미연결)'],
  ])
  for (const r of scan.texts) t.add(r.textStyleId ? 'linked' : r.inInstance ? 'instance' : 'todo', r.nodeId)
  for (const s of scan.skipped) t.add('missing', s.nodeId)

  const section = (m: ReturnType<typeof rows>): Section => {
    const list = [...m.map.values()]
    const total = list.reduce((n, r) => n + r.count, 0)
    return { total, coverage: total ? m.map.get('linked')!.count / total : 0, rows: list }
  }
  return { colors: section(c), texts: section(t) }
}

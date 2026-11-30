import type { DeleteReport, UnusedItem, UnusedReport } from '../shared/messages'
import { OWNER_KEY } from '../shared/owner'
import { scan } from './scanner'

const GUIDE_PAGE = 'Foundry Guide'

/**
 * 플러그인이 만든 Variable과 Text Style 중 파일 어디에도 쓰이지 않는 항목을 찾는다.
 * 전체 파일을 숨겨진 Paint까지 읽어서 사용처를 센다. 가이드 페이지의 견본은 소유 표시 때문에 세지 않는다.
 */
export async function findUnused(): Promise<UnusedReport> {
  const result = await scan('file', { onProgress: () => {}, isCancelled: () => false, includeHidden: true })
  const usedVars = new Set(result.colors.map((c) => c.boundVariableId).filter(Boolean))
  const usedStyles = new Set(result.texts.map((t) => t.textStyleId).filter(Boolean))

  const items: UnusedReport['items'] = []
  for (const v of await figma.variables.getLocalVariablesAsync('COLOR')) {
    if (v.getPluginData(OWNER_KEY) && !usedVars.has(v.id)) items.push({ kind: 'variable', id: v.id, name: v.name })
  }
  for (const s of await figma.getLocalTextStylesAsync()) {
    if (s.getPluginData(OWNER_KEY) && !usedStyles.has(s.id)) items.push({ kind: 'textStyle', id: s.id, name: s.name })
  }
  return {
    items,
    unchecked: result.skipped.length,
    guideExists: figma.root.children.some((p) => p.name === GUIDE_PAGE && !!p.getPluginData(OWNER_KEY)),
  }
}

/** 승인된 항목만 삭제한다. 삭제 직전에 플러그인이 만든 항목인지 다시 확인하고, 비어 버린 플러그인 Collection은 함께 지운다. */
export async function deleteUnused(items: Pick<UnusedItem, 'kind' | 'id'>[]): Promise<DeleteReport> {
  const report: DeleteReport = { removed: 0, errors: [] }
  const touched = new Set<string>()
  for (const { kind, id } of items) {
    if (kind === 'variable') {
      const v = await figma.variables.getVariableByIdAsync(id)
      if (!v || !v.getPluginData(OWNER_KEY)) { report.errors.push(`삭제하지 않음(없거나 플러그인이 만든 변수가 아님): ${id}`); continue }
      touched.add(v.variableCollectionId)
      v.remove()
    } else {
      const s = await figma.getStyleByIdAsync(id)
      if (!s || s.type !== 'TEXT' || !s.getPluginData(OWNER_KEY)) { report.errors.push(`삭제하지 않음(없거나 플러그인이 만든 스타일이 아님): ${id}`); continue }
      s.remove()
    }
    report.removed++
  }
  const vars = await figma.variables.getLocalVariablesAsync()
  for (const cid of touched) {
    const col = await figma.variables.getVariableCollectionByIdAsync(cid)
    if (col && col.getPluginData(OWNER_KEY) && !vars.some((v) => v.variableCollectionId === cid)) col.remove()
  }
  return report
}

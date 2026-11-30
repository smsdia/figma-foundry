import type { ApplyColorItem, ApplyReport, CollectionChoice } from '../shared/messages'
import { OWNER_KEY } from '../shared/owner'
import { bindPaint } from './binding'

const YIELD_EVERY = 200
const tick = () => new Promise<void>((r) => setTimeout(r, 0))
const byte = (v: number) => Math.round(v * 255)

/**
 * 승인된 토큰으로 Color Variable을 만들거나 재사용하고, 노드의 Paint를 연결한다.
 * 이름과 기존 변수를 먼저 검사해서 문제가 있으면 아무것도 변경하지 않는다.
 * 각 Paint는 적용 직전에 다시 읽어서 스캔 이후 바뀌지 않았을 때만 연결하고, 연결 후 외형을 재검증한다.
 */
export async function applyColors(items: ApplyColorItem[], choice: CollectionChoice, onProgress: (done: number, total: number) => void): Promise<ApplyReport> {
  const report: ApplyReport = { errors: [], created: 0, reused: 0, bound: 0, failed: [] }

  // 사전 검사: 변경 전에 모두 확인한다.
  // 대상 Collection: id가 있으면 그 Collection(Mode가 하나여야 함), 없으면 같은 이름의 Collection을 쓰거나 새로 만든다.
  const collections = await figma.variables.getLocalVariableCollectionsAsync()
  const newName = choice.name.trim()
  let target: VariableCollection | undefined
  if (choice.id) {
    target = collections.find((c) => c.id === choice.id)
    if (!target) report.errors.push('선택한 Collection을 찾을 수 없습니다.')
  } else if (!newName) {
    report.errors.push('새 Collection의 이름이 비어 있습니다.')
  } else {
    target = collections.find((c) => c.name === newName)
  }
  if (target && target.modes.length !== 1) {
    report.errors.push(`Mode가 여러 개인 Collection에는 추가할 수 없습니다: ${target.name}`)
    target = undefined
  }
  const takenNames = new Set<string>()
  if (target) {
    for (const v of await figma.variables.getLocalVariablesAsync('COLOR')) if (v.variableCollectionId === target.id) takenNames.add(v.name)
  }
  const reusable = new Map<string, Variable>()
  for (const item of items) {
    if (item.existingId) {
      const v = await figma.variables.getVariableByIdAsync(item.existingId)
      const col = v && (await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId))
      const value = v && col && v.valuesByMode[col.defaultModeId]
      const ok =
        v && col && col.modes.length === 1 && typeof value === 'object' && value !== null && 'r' in value &&
        byte(value.r) === byte(item.r) && byte(value.g) === byte(item.g) && byte(value.b) === byte(item.b) &&
        Math.abs(('a' in value ? value.a : 1) - item.alpha) < 0.001
      if (!ok || !v) report.errors.push(`기존 변수를 재사용할 수 없습니다(삭제되었거나 값이 바뀜): ${item.name}`)
      else reusable.set(item.existingId, v)
    } else {
      const name = item.name.trim()
      if (!name) report.errors.push('이름이 비어 있는 토큰이 있습니다.')
      else if (takenNames.has(name)) report.errors.push(`이미 있는 이름입니다: ${name}`)
      else takenNames.add(name)
    }
  }
  if (report.errors.length) return report

  let collection = target
  if (!collection) {
    collection = figma.variables.createVariableCollection(newName)
    collection.setPluginData(OWNER_KEY, '1')
  }
  const modeId = collection.modes[0].modeId
  const total = items.reduce((n, i) => n + i.targets.length, 0)
  let done = 0

  for (const item of items) {
    let variable: Variable
    if (item.existingId) {
      variable = reusable.get(item.existingId)!
      report.reused++
    } else {
      variable = figma.variables.createVariable(item.name.trim(), collection, 'COLOR')
      variable.setValueForMode(modeId, { r: item.r, g: item.g, b: item.b, a: item.alpha })
      variable.setPluginData(OWNER_KEY, '1')
      report.created++
    }

    for (const t of item.targets) {
      if (++done % YIELD_EVERY === 0) {
        onProgress(done, total)
        await tick()
      }
      const node = await figma.getNodeByIdAsync(t.nodeId)
      if (!node || node.removed || !('fills' in node && 'strokes' in node)) {
        report.failed.push({ nodeId: t.nodeId, reason: '노드를 찾을 수 없음' })
        continue
      }
      const paints = t.kind === 'fill' ? node.fills : node.strokes
      const paint = Array.isArray(paints) ? paints[t.index] : undefined
      if (!paint || paint.type !== 'SOLID') {
        report.failed.push({ nodeId: t.nodeId, reason: '분석 이후 Paint가 바뀜' })
        continue
      }
      if (paint.boundVariables?.color) {
        report.failed.push({ nodeId: t.nodeId, reason: '이미 변수에 연결됨' })
        continue
      }
      const result = bindPaint(node, t.kind, t.index, variable)
      if (result.ok) report.bound++
      else report.failed.push({ nodeId: t.nodeId, reason: result.reasons.join(', ') })
    }
  }
  onProgress(total, total)
  return report
}

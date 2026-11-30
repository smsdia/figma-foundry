import type { ProbeCheck } from '../shared/messages'
import { bindPaint } from './binding'

const close = (a: number, b: number) => Math.abs(a - b) < 1e-3
const probeFont: FontName = { family: 'Inter', style: 'Regular' }
const BLUE = { r: 0.2, g: 0.4, b: 0.8 }

/**
 * 연결 전후 외형 보존 여부를 임시 노드로 검증한다(질문 7, 11, 13의 전제).
 * 만든 노드·변수·스타일은 항상 삭제하므로 파일에 남지 않는다.
 */
export async function runProbe(): Promise<ProbeCheck[]> {
  const checks: ProbeCheck[] = []
  const check = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail })
  const nodes: SceneNode[] = []
  const variables: Variable[] = []
  let collection: VariableCollection | undefined
  let style: TextStyle | undefined

  try {
    collection = figma.variables.createVariableCollection('foundry-probe')
    const modeId = collection.modes[0].modeId
    const make = (name: string, a: number) => {
      const v = figma.variables.createVariable(name, collection!, 'COLOR')
      v.setValueForMode(modeId, { ...BLUE, a })
      variables.push(v)
      return v
    }
    const opaque = make('probe/opaque', 1)
    const half = make('probe/half', 0.5)

    // 1) 변수 알파를 원래 Paint opacity와 같게 두면 외형이 유지되는가(질문 13-A). Fill·Stroke 모두 확인한다.
    try {
      const rect = figma.createRectangle()
      nodes.push(rect)
      rect.opacity = 0.8
      rect.blendMode = 'MULTIPLY'
      rect.fills = [{ type: 'SOLID', color: BLUE, opacity: 0.5 }]
      rect.strokes = [{ type: 'SOLID', color: BLUE, opacity: 0.5 }]
      const fillResult = bindPaint(rect, 'fill', 0, half)
      const strokeResult = bindPaint(rect, 'stroke', 0, half)
      const fill = rect.fills[0] as SolidPaint
      const stroke = rect.strokes[0] as SolidPaint

      check('Fill 연결(변수 알파 0.5 = Paint opacity 0.5)', fillResult.ok, fillResult.ok ? 'ok' : fillResult.reasons.join(', '))
      check('Stroke 연결(변수 알파 0.5 = Paint opacity 0.5)', strokeResult.ok, strokeResult.ok ? 'ok' : strokeResult.reasons.join(', '))
      check('Fill 변수 연결 유지 및 실효 알파 0.5', fill.boundVariables?.color?.id === half.id && close(fill.opacity ?? 1, 0.5), `opacity=${fill.opacity}`)
      check('Stroke 변수 연결 유지 및 실효 알파 0.5', stroke.boundVariables?.color?.id === half.id && close(stroke.opacity ?? 1, 0.5), `opacity=${stroke.opacity}`)
      check('노드 opacity 유지', close(rect.opacity, 0.8), `opacity=${rect.opacity}`)
      check('노드 blendMode 유지', rect.blendMode === 'MULTIPLY', `blendMode=${rect.blendMode}`)
    } catch (e) {
      check('RGBA 변수 연결', false, String(e))
    }

    // 2) 알파가 맞지 않으면 bindPaint가 불일치를 잡고 원본으로 복원하는가
    try {
      const rect = figma.createRectangle()
      nodes.push(rect)
      rect.fills = [{ type: 'SOLID', color: BLUE, opacity: 0.3 }]
      const result = bindPaint(rect, 'fill', 0, opaque)
      const fill = rect.fills[0] as SolidPaint
      check('알파 불일치는 거부하고 원본 복원', !result.ok && !fill.boundVariables?.color && close(fill.opacity ?? 1, 0.3), JSON.stringify(result))
    } catch (e) {
      check('불일치 복원', false, String(e))
    }

    // 3) blendMode: 연결 전 기준값을 읽고, 연결 시도 후에도 원본이 유지되는지 확인한다(NORMAL이 아니면 MVP에서 제외하는 근거).
    try {
      const rect = figma.createRectangle()
      nodes.push(rect)
      rect.fills = [{ type: 'SOLID', color: BLUE, blendMode: 'OVERLAY' }]
      const baseline = (rect.fills[0] as SolidPaint).blendMode
      const result = bindPaint(rect, 'fill', 0, opaque)
      check('연결 전 Paint blendMode 기준값(OVERLAY)이 저장됨', baseline === 'OVERLAY', `baseline=${baseline}`)
      check('blendMode가 NORMAL이 아닌 Paint는 연결 시 불일치로 거부되거나 유지됨', result.ok ? (rect.fills[0] as SolidPaint).blendMode === 'OVERLAY' : (rect.fills[0] as SolidPaint).blendMode === 'OVERLAY', JSON.stringify(result))
    } catch (e) {
      check('blendMode 확인', false, String(e))
    }

    // 4) 혼합 서식 텍스트: 구간에 Text Style을 적용해도 글자색·링크·다른 구간이 유지되는가
    try {
      await figma.loadFontAsync(probeFont)
      style = figma.createTextStyle()
      style.name = 'foundry-probe/style'
      style.fontName = probeFont
      style.fontSize = 20

      const text = figma.createText()
      nodes.push(text)
      text.fontName = probeFont
      text.characters = 'abcd'
      text.fontSize = 14
      text.fills = [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }]
      text.setRangeHyperlink(0, 2, { type: 'URL', value: 'https://example.com' })

      await text.setRangeTextStyleIdAsync(0, 2, style.id)

      check('구간 Text Style 적용', text.getRangeTextStyleId(0, 2) === style.id, `styleId=${String(text.getRangeTextStyleId(0, 2))}`)
      check('적용 구간 크기가 스타일 값으로 바뀜(의도된 변화)', close(text.getRangeFontSize(0, 2) as number, 20), `size=${String(text.getRangeFontSize(0, 2))}`)
      check('다른 구간 크기 유지', close(text.getRangeFontSize(2, 4) as number, 14), `size=${String(text.getRangeFontSize(2, 4))}`)
      const fills = text.getRangeFills(0, 2)
      check('글자색 유지', Array.isArray(fills) && fills[0].type === 'SOLID' && close(fills[0].color.r, 1), JSON.stringify(fills))
      const link = text.getRangeHyperlink(0, 2)
      check('링크 유지', typeof link === 'object' && link !== null && link.value === 'https://example.com', JSON.stringify(link))
    } catch (e) {
      check('Text Style 구간 적용', false, String(e))
    }
  } catch (e) {
    check('검증 준비', false, String(e))
  } finally {
    for (const n of nodes) n.remove()
    for (const v of variables) v.remove()
    collection?.remove()
    style?.remove()
  }
  return checks
}

import type { CollectionInfo, ExistingColorToken, ExistingTextStyle } from '../core/model'
import { OWNER_KEY } from '../shared/owner'

/** 단일 Mode Collection의 별칭이 아닌 Color 값만 읽는다(질문 3-C: 다중 Mode는 MVP 제외). */
export async function readColorTokens(): Promise<ExistingColorToken[]> {
  const collections = new Map((await figma.variables.getLocalVariableCollectionsAsync()).map((c) => [c.id, c]))
  const out: ExistingColorToken[] = []
  for (const v of await figma.variables.getLocalVariablesAsync('COLOR')) {
    const col = collections.get(v.variableCollectionId)
    if (!col || col.modes.length !== 1) continue
    const value = v.valuesByMode[col.defaultModeId]
    if (typeof value !== 'object' || !('r' in value)) continue // 별칭(VariableAlias)은 제외
    out.push({ id: v.id, name: v.name, r: value.r, g: value.g, b: value.b, a: 'a' in value ? value.a : 1, owned: !!v.getPluginData(OWNER_KEY) })
  }
  return out
}

/** 변수를 추가할 수 있는 Collection: Mode가 하나인 것만(질문 3-C). */
export async function readCollections(): Promise<CollectionInfo[]> {
  return (await figma.variables.getLocalVariableCollectionsAsync())
    .filter((c) => c.modes.length === 1)
    .map((c) => ({ id: c.id, name: c.name }))
}

export async function readTextStyles(): Promise<ExistingTextStyle[]> {
  return (await figma.getLocalTextStylesAsync()).map((s) => ({
    id: s.id,
    name: s.name,
    fontFamily: s.fontName.family,
    fontStyle: s.fontName.style,
    fontSize: s.fontSize,
    lineHeight: s.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: s.lineHeight.unit, value: s.lineHeight.value },
    letterSpacing: { unit: s.letterSpacing.unit, value: s.letterSpacing.value },
    textCase: s.textCase,
    textDecoration: s.textDecoration,
    owned: !!s.getPluginData(OWNER_KEY),
  }))
}

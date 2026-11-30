import { toHex } from '../core/color'
import type { GuideReport } from '../shared/messages'
import { OWNER_KEY } from '../shared/owner'

const PAGE_NAME = 'Foundry Guide'
const LABEL_FONT: FontName = { family: 'Inter', style: 'Regular' }
const BLACK: Paint[] = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }]
const GRAY: Paint[] = [{ type: 'SOLID', color: { r: 0.4, g: 0.4, b: 0.4 } }]
const WHITE: Paint[] = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]

function label(text: string, size = 12, fills: Paint[] = GRAY) {
  const t = figma.createText()
  t.fontName = LABEL_FONT
  t.fontSize = size
  t.characters = text
  t.fills = fills
  return t
}

function frame(name: string, dir: 'HORIZONTAL' | 'VERTICAL', gap: number) {
  const f = figma.createFrame()
  f.name = name
  f.layoutMode = dir
  f.itemSpacing = gap
  f.primaryAxisSizingMode = 'AUTO'
  f.counterAxisSizingMode = 'AUTO'
  f.fills = []
  return f
}

const ORDER = ['primary', 'neutral', 'system', 'alpha']
const rank = (g: string) => {
  const i = ORDER.indexOf(g.toLowerCase())
  return i < 0 ? ORDER.length : i
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * 그룹 결정: 반투명이면 Alpha. 이름이 'primary/...'처럼 폴더 형태이면 첫 구간을 그룹으로 쓴다(자동 이름 'color/'는 제외).
 * 그 외에는 채도가 낮으면 Neutral, 아니면 Colors로 나눈다. 의미가 필요한 Primary/System은 이름으로 지정해야 한다.
 */
function groupOf(name: string, c: RGB | null, a: number) {
  if (a < 1) return 'Alpha'
  const parts = name.split('/')
  if (parts.length > 1 && parts[0].toLowerCase() !== 'color') return cap(parts[0])
  if (!c) return 'Colors'
  const max = Math.max(c.r, c.g, c.b)
  const min = Math.min(c.r, c.g, c.b)
  return max - min < 0.1 ? 'Neutral' : 'Colors'
}

function findOrCreatePage() {
  const page = figma.root.children.find((p) => p.name === PAGE_NAME && p.getPluginData(OWNER_KEY))
  if (page) return { page, replaced: true }
  const created = figma.createPage()
  created.name = PAGE_NAME
  created.setPluginData(OWNER_KEY, '1')
  return { page: created, replaced: false }
}

/**
 * 플러그인이 만든 Variable과 Text Style을 모아 'Foundry Guide' 페이지에 샘플로 그린다.
 * 다시 실행하면 이전에 그린 프레임만 지우고 새로 그린다. 직접 추가한 노드는 건드리지 않는다.
 */
export async function createGuide(): Promise<GuideReport> {
  const collections = new Map((await figma.variables.getLocalVariableCollectionsAsync()).map((c) => [c.id, c]))
  const variables = (await figma.variables.getLocalVariablesAsync('COLOR'))
    .filter((v) => v.getPluginData(OWNER_KEY))
    .sort((a, b) => a.name.localeCompare(b.name))
  const styles = (await figma.getLocalTextStylesAsync())
    .filter((s) => s.getPluginData(OWNER_KEY))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!variables.length && !styles.length) return { colors: 0, texts: 0, replaced: false, skipped: [], empty: true }

  const skipped: string[] = []
  await figma.loadFontAsync(LABEL_FONT)
  const { page, replaced } = findOrCreatePage()
  await page.loadAsync()
  for (const c of [...page.children]) if (c.getPluginData(OWNER_KEY)) c.remove()

  // 색상과 타이포그래피는 각각 독립된 최상위 프레임으로 만든다. 소유 표시가 있어서 스캐너가 건너뛴다.
  const section = (name: string, gap: number) => {
    const f = frame(name, 'VERTICAL', gap)
    f.setPluginData(OWNER_KEY, '1')
    f.paddingLeft = f.paddingRight = f.paddingTop = f.paddingBottom = 64
    f.fills = WHITE
    f.cornerRadius = 16
    page.appendChild(f)
    return f
  }

  // 색상
  const colors = section('Foundry Guide / Colors', 40)
  colors.appendChild(label('Colors', 24, BLACK))
  // 그룹별로 한 행씩: 왼쪽에 그룹 이름, 오른쪽에 견본이 줄바꿈되며 나열된다.
  const groups = new Map<string, { v: Variable; a: number; value: RGB | RGBA | null }[]>()
  for (const v of variables) {
    const col = collections.get(v.variableCollectionId)
    const raw = col && v.valuesByMode[col.defaultModeId]
    const value: RGB | RGBA | null = raw && typeof raw === 'object' && 'r' in raw ? raw : null
    const a: number = value && 'a' in value ? (value as RGBA).a : 1
    const g = groupOf(v.name, value, a)
    groups.set(g, [...(groups.get(g) ?? []), { v, a, value }])
  }
  const ordered = [...groups.keys()].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y))
  for (const name of ordered) {
    const row = frame(name, 'HORIZONTAL', 32)
    const title = label(name, 16, BLACK)
    title.resize(120, title.height)
    title.textAutoResize = 'HEIGHT'
    row.appendChild(title)
    const grid = frame('Swatches', 'HORIZONTAL', 24)
    grid.layoutWrap = 'WRAP'
    grid.counterAxisSpacing = 32
    grid.primaryAxisSizingMode = 'FIXED'
    grid.resize(840, 100)
    row.appendChild(grid)
    colors.appendChild(row)
    for (const { v, a, value } of groups.get(name)!) {
    const card = frame(v.name, 'VERTICAL', 8)
    const swatch = figma.createRectangle()
    swatch.name = 'swatch'
    swatch.resize(176, 96)
    swatch.cornerRadius = 8
    swatch.strokes = [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.9 } }]
    swatch.fills = [figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', v)]
    card.appendChild(swatch)
    card.appendChild(label(v.name, 12, BLACK))
    if (value) card.appendChild(label(`${toHex(value)}${a < 1 ? ` · 알파 ${Math.round(a * 100)}%` : ''}`))
    grid.appendChild(card)
    }
  }
  if (!variables.length) colors.remove()

  // 타이포그래피
  const typo = section('Foundry Guide / Typography', 32)
  typo.appendChild(label('Typography', 24, BLACK))
  let texts = 0
  for (const s of styles) {
    try {
      await figma.loadFontAsync(s.fontName)
    } catch {
      skipped.push(`${s.name}: 폰트를 불러올 수 없음`)
      continue
    }
    // 한 행: 왼쪽에 스타일 이름과 사양, 오른쪽에 샘플 문장.
    const row = frame(s.name, 'HORIZONTAL', 32)
    row.counterAxisAlignItems = 'CENTER'
    const spec = label(`${s.name}\n${s.fontName.family} ${s.fontName.style} · ${s.fontSize}`)
    spec.resize(240, spec.height)
    spec.textAutoResize = 'HEIGHT'
    const sample = figma.createText()
    await sample.setTextStyleIdAsync(s.id)
    sample.characters = '다람쥐 헌 쳇바퀴에 타고파 Aa 123'
    row.appendChild(spec)
    row.appendChild(sample)
    typo.appendChild(row)
    texts++
  }
  if (!texts) typo.remove()

  // 두 프레임 사이를 떨어뜨려서 나란히 놓는다.
  const made = [colors, typo].filter((f) => !f.removed)
  let x = 0
  for (const f of made) {
    f.x = x
    f.y = 0
    x += f.width + 160
  }
  await figma.setCurrentPageAsync(page)
  figma.viewport.scrollAndZoomIntoView(made)
  return { colors: variables.length, texts, replaced, skipped, empty: false }
}

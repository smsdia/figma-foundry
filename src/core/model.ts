// Figma API에 의존하지 않는 분석 모델. Scanner가 만들고 Analyzer가 소비한다.

export type ScanScope = 'selection' | 'page' | 'file'

export interface ColorRecord {
  nodeId: string
  kind: 'fill' | 'stroke'
  index: number
  r: number
  g: number
  b: number
  /** Paint 자체의 opacity. 변수의 알파와 별개로 보존한다. */
  paintOpacity: number
  /** Paint의 blendMode. NORMAL이 아니면 연결 후 보존을 확인하지 못해 제외한다. */
  blendMode: string
  boundVariableId?: string
  paintStyleId?: string
  inInstance: boolean
}

export interface TextRecord {
  nodeId: string
  start: number
  end: number
  fontFamily: string
  fontStyle: string
  fontSize: number
  lineHeight: { unit: 'AUTO' | 'PIXELS' | 'PERCENT'; value?: number }
  letterSpacing: { unit: 'PIXELS' | 'PERCENT'; value: number }
  textCase: string
  textDecoration: string
  textStyleId?: string
  inInstance: boolean
  /** 노드 안에 서식 구간이 둘 이상이면 true. */
  mixed: boolean
  /** 구간에 단락 간격, 들여쓰기, 목록 간격이 0이 아니거나 섞여 있으면 true. 스타일이 이 값을 덮어쓰면 적용에서 제외된다. */
  paragraph: boolean
}

/** 연결할 Paint 하나의 위치. */
export interface ColorTarget {
  nodeId: string
  kind: 'fill' | 'stroke'
  index: number
}

/** 연결할 텍스트 구간 하나의 위치. */
export interface TextTarget {
  nodeId: string
  start: number
  end: number
}

export interface SkipRecord {
  nodeId: string
  reason: string
}

/** 파일에 이미 있는 Local Color Variable. 단일 Mode Collection의 별칭이 아닌 값만 읽는다. */
export interface ExistingColorToken {
  id: string
  name: string
  r: number
  g: number
  b: number
  a: number
  /** 플러그인이 만든 토큰이면 true. */
  owned: boolean
}

export interface ExistingTextStyle {
  id: string
  name: string
  fontFamily: string
  fontStyle: string
  fontSize: number
  lineHeight: TextRecord['lineHeight']
  letterSpacing: TextRecord['letterSpacing']
  textCase: string
  textDecoration: string
  owned: boolean
}

/** 변수를 추가할 수 있는 Collection(단일 Mode만). */
export interface CollectionInfo {
  id: string
  name: string
}

export interface ScanResult {
  colors: ColorRecord[]
  texts: TextRecord[]
  skipped: SkipRecord[]
  nodeCount: number
  tokens: { colors: ExistingColorToken[]; textStyles: ExistingTextStyle[]; collections: CollectionInfo[] }
}

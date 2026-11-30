import type { ColorTarget, ScanResult, ScanScope, TextTarget } from '../core/model'
import type { TextProps } from '../core/typography'

export interface ProbeCheck {
  name: string
  ok: boolean
  detail: string
}

/** 적용할 토큰 하나. 미리보기에서 승인된 항목만 보낸다. */
export interface ApplyColorItem {
  name: string
  r: number
  g: number
  b: number
  alpha: number
  /** 있으면 새로 만들지 않고 이 변수를 재사용한다. */
  existingId?: string
  targets: ColorTarget[]
}

/** 적용할 Text Style 하나. 미리보기에서 승인된 항목만 보낸다. */
export interface ApplyTextItem {
  name: string
  props: TextProps
  /** 있으면 새로 만들지 않고 이 스타일을 재사용한다. */
  existingId?: string
  targets: TextTarget[]
}

export interface ApplyReport {
  /** 사전 검사에서 막혀 아무것도 변경하지 않았으면 사유가 담긴다. */
  errors: string[]
  created: number
  reused: number
  bound: number
  /** 연결하지 않은 항목과 사유. 파일은 원본 그대로다. */
  failed: { nodeId: string; reason: string }[]
}

/** 색상 변수를 넣을 Collection. id가 있으면 그 Collection, 없으면 name으로 찾거나 새로 만든다. */
export interface CollectionChoice {
  id?: string
  name: string
}

/** 플러그인이 만들었지만 파일 어디에도 쓰이지 않는 항목. */
export interface UnusedItem {
  kind: 'variable' | 'textStyle'
  id: string
  name: string
}

export interface UnusedReport {
  items: UnusedItem[]
  /** 누락된 폰트 때문에 사용 여부를 확인하지 못한 텍스트 노드 수. */
  unchecked: number
  /** 가이드 페이지가 있으면 true. 가이드의 견본은 사용처로 세지 않는다. */
  guideExists: boolean
}

export interface DeleteReport {
  removed: number
  errors: string[]
}

export interface GuideReport {
  colors: number
  texts: number
  /** 이미 있던 가이드 페이지를 다시 그렸으면 true. */
  replaced: boolean
  skipped: string[]
  /** 플러그인이 만든 토큰이 없어서 아무것도 그리지 않았으면 true. */
  empty: boolean
}

/** UI → main */
export type UiToMain =
  | { type: 'scan'; scope: ScanScope }
  | { type: 'cancel-scan' }
  | { type: 'probe' }
  | { type: 'select'; nodeIds: string[] }
  | { type: 'apply-colors'; items: ApplyColorItem[]; collection: CollectionChoice }
  | { type: 'find-unused' }
  | { type: 'delete-unused'; items: Pick<UnusedItem, 'kind' | 'id'>[] }
  | { type: 'apply-texts'; items: ApplyTextItem[] }
  | { type: 'create-guide' }
  | { type: 'close' }

/** main → UI */
export type MainToUi =
  | { type: 'progress'; done: number; total: number }
  | { type: 'scan-result'; result: ScanResult }
  | { type: 'probe-result'; checks: ProbeCheck[] }
  | { type: 'apply-progress'; done: number; total: number }
  | { type: 'apply-result'; report: ApplyReport }
  | { type: 'guide-result'; report: GuideReport }
  | { type: 'unused-result'; report: UnusedReport }
  | { type: 'delete-result'; report: DeleteReport }
  | { type: 'error'; message: string }

import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import './styles.css'
import { groupColors } from '../core/color'
import { groupTexts } from '../core/typography'
import { planColors, planTexts, withPrefix, type ColorPlanItem, type PlanItem, type TextPlanItem } from '../core/plan'
import { buildStatus, type Section } from '../core/report'
import type { ScanResult, ScanScope } from '../core/model'
import type { ApplyColorItem, ApplyReport, ApplyTextItem, MainToUi, ProbeCheck, UiToMain, UnusedReport } from '../shared/messages'

const post = (m: UiToMain) => parent.postMessage({ pluginMessage: m }, '*')

type Tab = 'color' | 'text' | 'plan' | 'status'

/** 연결 현황 한 구역: 전체 건수, 연결 비율, 범주별 건수와 사용처 이동. */
function StatusSection({ title, section }: { title: string; section: Section }) {
  return (
    <>
      <p>{title}: 전체 {section.total} · 연결 비율 {Math.round(section.coverage * 100)}%</p>
      <table>
        <tbody>
          {section.rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              <td>{r.count}</td>
              <td>{r.count > 0 ? <Locate ids={r.nodeIds} /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/** 체크된 새 항목의 이름에 그룹 접두사를 한꺼번에 붙인다. 재사용 항목은 기존 이름을 유지한다. */
function PrefixBar<T extends PlanItem>({ items, onChange }: { items: T[]; onChange: (l: T[]) => void }) {
  const [prefix, setPrefix] = useState('')
  return (
    <p>
      그룹 접두사 <input value={prefix} placeholder="primary" onChange={(e) => setPrefix(e.target.value)} />{' '}
      <button
        disabled={!prefix.trim()}
        onClick={() => onChange(items.map((i) => (i.enabled && !i.existing ? { ...i, name: withPrefix(i.name, prefix) } : i)))}
      >
        체크한 새 항목에 적용
      </button>
    </p>
  )
}

/** 사용처 이동: 전체 선택, 이전/다음 노드로 하나씩 이동. 다른 페이지의 노드면 main이 페이지를 전환한다. */
function Locate({ ids }: { ids: string[] }) {
  const [i, setI] = useState(-1)
  const go = (n: number) => {
    const next = (n + ids.length) % ids.length
    setI(next)
    post({ type: 'select', nodeIds: [ids[next]] })
  }
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      <button onClick={() => { setI(-1); post({ type: 'select', nodeIds: ids }) }}>전체 {ids.length}</button>
      <button onClick={() => go(i - 1)} title="이전">◀</button>
      {i >= 0 ? `${i + 1}/${ids.length}` : '-'}
      <button onClick={() => go(i + 1)} title="다음">▶</button>
    </span>
  )
}

/** 미리보기 한 줄: 적용 여부 체크박스, 재사용/신규 구분, 신규일 때만 이름 편집. 후보가 여럿이면 기존 토큰을 고른다. */
function PlanRow<T extends PlanItem>({ item, head, onChange }: { item: T; head: React.ReactNode; onChange: (n: T) => void }) {
  const ambiguous = item.candidates.length > 1
  return (
    <tr>
      <td><input type="checkbox" checked={item.enabled} onChange={(e) => onChange({ ...item, enabled: e.target.checked })} /></td>
      <td>{head}</td>
      <td>{item.bindCount}</td>
      <td><Locate ids={item.nodeIds} /></td>
      <td>
        {ambiguous ? (
          <select
            value={item.existing?.id ?? ''}
            onChange={(e) => {
              const existing = item.candidates.find((c) => c.id === e.target.value)
              onChange({ ...item, existing, enabled: !!existing })
            }}
          >
            <option value="">기존 토큰 선택…</option>
            {item.candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        ) : item.existing ? (
          <>재사용: {item.existing.name}</>
        ) : (
          <input value={item.name} onChange={(e) => onChange({ ...item, name: e.target.value })} />
        )}
      </td>
    </tr>
  )
}

/** 적용 버튼. 누르면 변경 내용을 보여주고 확인을 받은 뒤에만 실행한다. */
function ApplyBar({ label, tokens, binds, busy, message, onApply }: { label: string; tokens: number; binds: number; busy: boolean; message: string; onApply: () => void }) {
  const [confirming, setConfirming] = useState(false)
  return confirming ? (
    <p>
      {message} Ctrl+Z로 한 번에 되돌릴 수 있습니다.{' '}
      <button onClick={() => { setConfirming(false); onApply() }}>확인</button>
      <button onClick={() => setConfirming(false)}>취소</button>
    </p>
  ) : (
    <button onClick={() => setConfirming(true)} disabled={!tokens || busy}>
      {label} (토큰 {tokens} · 연결 {binds})
    </button>
  )
}

/** 머리글 체크박스: 전체 선택/해제. 기존 토큰을 골라야 하는 항목(후보가 여럿이고 미선택)은 선택 전까지 켜지지 않는다. */
function AllToggle<T extends PlanItem>({ items, onChange }: { items: T[]; onChange: (l: T[]) => void }) {
  const selectable = items.filter((i) => !(i.candidates.length > 1 && !i.existing))
  const all = selectable.length > 0 && selectable.every((i) => i.enabled)
  return (
    <input
      type="checkbox"
      title="전체 선택/해제"
      checked={all}
      onChange={(e) => onChange(items.map((i) => ({ ...i, enabled: e.target.checked && selectable.includes(i) })))}
    />
  )
}

function App() {
  const [scope, setScope] = useState<ScanScope>('page')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<ScanResult | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('color')
  const [colorPlan, setColorPlan] = useState<ColorPlanItem[]>([])
  const [textPlan, setTextPlan] = useState<TextPlanItem[]>([])
  const [excluded, setExcluded] = useState({ instance: 0, alreadyLinked: 0, blendMode: 0 })
  const [probe, setProbe] = useState<ProbeCheck[] | null>(null)
  const [probing, setProbing] = useState(false)
  const [applying, setApplying] = useState<{ done: number; total: number } | null>(null)
  const [report, setReport] = useState<ApplyReport | null>(null)
  const [guiding, setGuiding] = useState(false)
  const [guideMsg, setGuideMsg] = useState('')
  const [collId, setCollId] = useState('') // ''이면 새 Collection
  const [collName, setCollName] = useState('Foundry Colors')
  const [unused, setUnused] = useState<UnusedReport | null>(null)
  const [unusedSel, setUnusedSel] = useState<string[]>([])
  const [unusedBusy, setUnusedBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [deleteMsg, setDeleteMsg] = useState('')
  const scopeRef = useRef(scope)
  scopeRef.current = scope

  useEffect(() => {
    const onMessage = (e: MessageEvent<{ pluginMessage?: MainToUi }>) => {
      const m = e.data.pluginMessage
      if (!m) return
      if (m.type === 'progress') setProgress({ done: m.done, total: m.total })
      if (m.type === 'scan-result') {
        const c = planColors(m.result.colors, m.result.tokens.colors)
        const t = planTexts(m.result.texts, m.result.tokens.textStyles)
        setResult(m.result)
        setColorPlan(c.items)
        setTextPlan(t.items)
        const cols = m.result.tokens.collections
        setCollId((prev) => (cols.some((x) => x.id === prev) ? prev : cols.find((x) => x.name === 'Foundry Colors')?.id ?? ''))
        setExcluded({ instance: c.excluded.instance + t.excluded.instance, alreadyLinked: c.excluded.alreadyLinked + t.excluded.alreadyLinked, blendMode: c.excluded.blendMode + t.excluded.blendMode })
        setProgress(null)
      }
      if (m.type === 'apply-progress') setApplying({ done: m.done, total: m.total })
      if (m.type === 'apply-result') {
        setReport(m.report)
        setApplying(null)
        // 적용 결과를 반영하려고 같은 범위를 다시 분석한다. 이미 연결된 항목은 제외 건수로 옮겨 간다.
        if (!m.report.errors.length) {
          setProgress({ done: 0, total: 0 })
          post({ type: 'scan', scope: scopeRef.current })
        }
      }
      if (m.type === 'guide-result') {
        const g = m.report
        setGuideMsg(
          g.empty
            ? '플러그인이 만든 Variable이나 Text Style이 없어서 가이드를 만들지 않았습니다.'
            : `Foundry Guide 페이지를 ${g.replaced ? '다시 그렸' : '만들었'}습니다. 색상 ${g.colors} · 텍스트 ${g.texts}${g.skipped.length ? ` · 제외: ${g.skipped.join(', ')}` : ''}`,
        )
        setGuiding(false)
      }
      if (m.type === 'unused-result') {
        setUnused(m.report)
        setUnusedSel(m.report.items.map((i) => i.id))
        setUnusedBusy(false)
      }
      if (m.type === 'delete-result') {
        const d = m.report
        setDeleteMsg(`${d.removed}개를 삭제했습니다.${d.errors.length ? ` 삭제하지 못함: ${d.errors.join(' / ')}` : ''}`)
        setConfirmDel(false)
        post({ type: 'find-unused' }) // 남은 항목을 다시 확인한다.
      }
      if (m.type === 'probe-result') {
        setProbe(m.checks)
        setProbing(false)
      }
      if (m.type === 'error') {
        setGuiding(false)
        setUnusedBusy(false)
        setError(m.message === 'cancelled' ? '' : m.message)
        setProgress(null)
        setApplying(null)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const run = () => {
    setError('')
    setResult(null)
    setProgress({ done: 0, total: 0 })
    post({ type: 'scan', scope })
  }

  // 승인된 항목만 적용한다: 체크되어 있고, 새로 만들 토큰은 이름이 있어야 한다.
  const approved: ApplyColorItem[] = colorPlan
    .filter((i) => i.enabled && (i.existing || i.name.trim()))
    .map((i) => ({ name: i.name, r: i.r, g: i.g, b: i.b, alpha: i.alpha, existingId: i.existing?.id, targets: i.targets }))
  const approvedBinds = approved.reduce((n, i) => n + i.targets.length, 0)
  const approvedNew = approved.filter((i) => !i.existingId).length

  const approvedTexts: ApplyTextItem[] = textPlan
    .filter((i) => i.enabled && (i.existing || i.name.trim()))
    .map((i) => ({ name: i.name, props: i.props, existingId: i.existing?.id, targets: i.targets }))
  const textBinds = approvedTexts.reduce((n, i) => n + i.targets.length, 0)
  const textNew = approvedTexts.filter((i) => !i.existingId).length

  const apply = (msg: UiToMain, total: number) => {
    setReport(null)
    setApplying({ done: 0, total })
    post(msg)
  }

  const collections = result?.tokens.collections ?? []

  const replace = <T extends PlanItem>(list: T[], set: (l: T[]) => void) => (n: T) => set(list.map((i) => (i.key === n.key ? n : i)))

  return (
    <>
      <select value={scope} onChange={(e) => setScope(e.target.value as ScanScope)}>
        <option value="selection">선택 영역</option>
        <option value="page">현재 페이지</option>
        <option value="file">전체 파일</option>
      </select>{' '}
      <button onClick={run} disabled={!!progress}>분석</button>
      {progress && <button onClick={() => post({ type: 'cancel-scan' })}>취소 ({progress.done}/{progress.total})</button>}
      <button
        onClick={() => { setProbe(null); setProbing(true); post({ type: 'probe' }) }}
        disabled={probing}
        title="임시 노드를 만들어 연결 전후 외형 보존을 검사한 뒤 모두 삭제합니다"
      >
        연결 검증
      </button>
      <button
        onClick={() => { setGuideMsg(''); setGuiding(true); post({ type: 'create-guide' }) }}
        disabled={guiding}
        title="플러그인이 만든 Variable과 Text Style을 'Foundry Guide' 페이지에 샘플로 그립니다. 다시 누르면 갱신합니다"
      >
        가이드 생성
      </button>
      <button
        onClick={() => { setDeleteMsg(''); setConfirmDel(false); setUnusedBusy(true); post({ type: 'find-unused' }) }}
        disabled={unusedBusy}
        title="플러그인이 만들었지만 파일 어디에도 쓰이지 않는 Variable과 Text Style을 찾습니다"
      >
        미사용 찾기
      </button>
      {guiding && <p>가이드 생성 중…</p>}
      {guideMsg && <p>{guideMsg}</p>}
      {unusedBusy && <p>전체 파일에서 사용처를 확인하는 중…</p>}
      {unused && (
        <div>
          {unused.items.length === 0 ? (
            <p>미사용 항목이 없습니다.</p>
          ) : (
            <>
              <p>
                미사용 {unused.items.length}개. 체크한 항목만 삭제합니다.
                {unused.guideExists && ' 가이드 페이지의 견본은 사용처로 세지 않았으니, 삭제 후 가이드 생성을 다시 눌러 주세요.'}
                {unused.unchecked > 0 && ` 누락된 폰트의 텍스트 ${unused.unchecked}개는 사용 여부를 확인하지 못했습니다.`}
                {' '}텍스트의 구간별 글자색에 직접 연결한 변수는 확인하지 못합니다.
              </p>
              <table>
                <tbody>
                  {unused.items.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={unusedSel.includes(i.id)}
                          onChange={(e) => setUnusedSel(e.target.checked ? [...unusedSel, i.id] : unusedSel.filter((x) => x !== i.id))}
                        />
                      </td>
                      <td>{i.kind === 'variable' ? '변수' : 'Text Style'}</td>
                      <td>{i.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {confirmDel ? (
                <p>
                  {unusedSel.length}개를 삭제합니다. 삭제는 Ctrl+Z로 되돌려지지 않을 수 있습니다.{' '}
                  <button onClick={() => post({ type: 'delete-unused', items: unused.items.filter((i) => unusedSel.includes(i.id)).map(({ kind, id }) => ({ kind, id })) })}>삭제 확인</button>
                  <button onClick={() => setConfirmDel(false)}>취소</button>
                </p>
              ) : (
                <button onClick={() => setConfirmDel(true)} disabled={!unusedSel.length}>선택 항목 삭제 ({unusedSel.length})</button>
              )}
            </>
          )}
          {deleteMsg && <p>{deleteMsg}</p>}
        </div>
      )}
      {probing && <p>검증 중…</p>}
      {probe && (
        <table>
          <tbody>
            {probe.map((c) => (
              <tr key={c.name}>
                <td>{c.ok ? '✅' : '❌'}</td>
                <td>{c.name}<br /><small>{c.detail}</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {applying && <p>적용 중… {applying.done}/{applying.total}</p>}
      {report && (
        <div>
          {report.errors.length ? (
            <>
              <p>적용하지 않았습니다. 파일은 변경되지 않았습니다.</p>
              <ul>{report.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            </>
          ) : (
            <p>
              새로 생성 {report.created} · 재사용 {report.reused} · 연결 성공 {report.bound} · 연결하지 않음 {report.failed.length}
            </p>
          )}
          {report.failed.length > 0 && (
            <>
              <Locate ids={report.failed.map((f) => f.nodeId)} />
              <ul>
                {report.failed.slice(0, 20).map((f, i) => <li key={`${f.nodeId}-${i}`}>{f.nodeId}: {f.reason}</li>)}
              </ul>
              {report.failed.length > 20 && <p>외 {report.failed.length - 20}건</p>}
            </>
          )}
        </div>
      )}
      {error && <p>오류: {error}</p>}
      {result && (
        <>
          <p>노드 {result.nodeCount} · 색상 {result.colors.length} · 텍스트 구간 {result.texts.length} · 제외 {result.skipped.length}</p>
          <div>
            {(['color', 'text', 'plan', 'status'] as Tab[]).map((t) => (
              <button key={t} onClick={() => setTab(t)} disabled={tab === t}>
                {{ color: 'Color', text: 'Typography', plan: '미리보기', status: '현황' }[t]}
              </button>
            ))}
          </div>
          {tab === 'status' && (() => {
            const s = buildStatus(result)
            return (
              <>
                <StatusSection title="색상" section={s.colors} />
                <StatusSection title="텍스트 구간" section={s.texts} />
                <p>연결 대상은 미리보기 탭에서 적용할 수 있고, 인스턴스 내부와 블렌드 모드 항목은 현재 버전에서 연결하지 않습니다.</p>
              </>
            )
          })()}
          {tab === 'color' && (
            <table>
              <thead>
                <tr><th>색상</th><th>불투명도</th><th>사용</th><th>연결됨</th><th>사용처</th></tr>
              </thead>
              <tbody>
                {groupColors(result.colors).slice(0, 50).map((g) => (
                  <tr key={`${g.hex}@${g.paintOpacity}`}>
                    <td><span className="swatch" style={{ background: g.hex }} />{g.hex}</td>
                    <td>{Math.round(g.paintOpacity * 100)}%</td>
                    <td>{g.count}</td>
                    <td>{g.linked}</td>
                    <td><Locate ids={g.nodeIds} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'text' && (
            <table>
              <thead>
                <tr><th>스타일</th><th>자간</th><th>장식</th><th>사용</th><th>일반/혼합</th><th>연결됨</th><th>사용처</th></tr>
              </thead>
              <tbody>
                {groupTexts(result.texts).slice(0, 50).map((g) => (
                  <tr key={g.key}>
                    <td>{g.label}</td>
                    <td>{g.letterSpacing}</td>
                    <td>{[g.textCase !== 'ORIGINAL' && g.textCase, g.textDecoration !== 'NONE' && g.textDecoration].filter(Boolean).join(' ') || '-'}</td>
                    <td>{g.count}</td>
                    <td>{g.plain}/{g.mixed}</td>
                    <td>{g.linked}</td>
                    <td><Locate ids={g.nodeIds} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'plan' && (
            <>
              <p>
                연결 제외: 이미 연결됨 {excluded.alreadyLinked} · 인스턴스 내부 {excluded.instance} · 블렌드 모드 {excluded.blendMode}
                <br />
                체크한 토큰만 반영되며, 적용 버튼을 누르기 전에는 파일을 변경하지 않습니다.
              </p>
              <p>
                대상 Collection{' '}
                <select value={collId} onChange={(e) => setCollId(e.target.value)}>
                  <option value="">새로 만들기</option>
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>{' '}
                {collId === '' && <input value={collName} placeholder="Collection 이름" onChange={(e) => setCollName(e.target.value)} />}
              </p>
              <PrefixBar items={colorPlan} onChange={setColorPlan} />
              <ApplyBar
                label="색상 적용"
                tokens={approved.length}
                binds={approvedBinds}
                busy={!!applying || !!progress || (collId === '' && !collName.trim())}
                message={`Collection "${collId ? collections.find((c) => c.id === collId)?.name : collName.trim()}"에 새 변수 ${approvedNew}개를 만들고 ${approvedBinds}개의 Paint를 연결합니다.`}
                onApply={() => apply({ type: 'apply-colors', items: approved, collection: { id: collId || undefined, name: collName } }, approvedBinds)}
              />
              <table>
                <thead>
                  <tr><th><AllToggle items={colorPlan} onChange={setColorPlan} /></th><th>색상</th><th>연결</th><th>사용처</th><th>토큰</th></tr>
                </thead>
                <tbody>
                  {colorPlan.map((i) => (
                    <PlanRow key={i.key} item={i} onChange={replace(colorPlan, setColorPlan)}
                      head={<><span className="swatch" style={{ background: i.hex, opacity: i.alpha }} />{i.hex}{i.alpha < 1 && ` · ${Math.round(i.alpha * 100)}%`}</>} />
                  ))}
                </tbody>
              </table>
              <PrefixBar items={textPlan} onChange={setTextPlan} />
              <ApplyBar
                label="Text Style 적용"
                tokens={approvedTexts.length}
                binds={textBinds}
                busy={!!applying || !!progress}
                message={`새 Text Style ${textNew}개를 만들고 ${textBinds}개의 텍스트 구간에 연결합니다. 글자색, 링크, 단락 간격이 달라지는 구간은 원본으로 되돌립니다.`}
                onApply={() => apply({ type: 'apply-texts', items: approvedTexts }, textBinds)}
              />
              <table>
                <thead>
                  <tr><th><AllToggle items={textPlan} onChange={setTextPlan} /></th><th>텍스트</th><th>연결</th><th>사용처</th><th>토큰</th></tr>
                </thead>
                <tbody>
                  {textPlan.map((i) => (
                    <PlanRow key={i.key} item={i} onChange={replace(textPlan, setTextPlan)}
                      head={<>{i.label}{i.paragraphWarn > 0 && <span title="단락 간격이나 들여쓰기가 있는 구간입니다. 스타일이 이 값을 바꾸면 적용에서 제외되고 원본으로 복원됩니다."> ⚠ {i.paragraphWarn}</span>}</>} />
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)

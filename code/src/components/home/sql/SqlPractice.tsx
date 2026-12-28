'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { limits, type SqlError, type SqlRequest, type SqlResult, type SqlStatement } from '../../../../public/starskein-sql/engine.mjs'
import { sqlExamples, type SqlExample, type SqlExampleId } from './examples'

const errors: Record<string, string> = {
  'case-limit': '한 번에 예시는 두 가지까지 비교할 수 있어요.',
  'input-limit': '각 SQL 입력은 16 KiB 이내로 줄여 주세요. 널 문자(NUL)는 입력할 수 없어요.',
  'empty-sql': '실행할 SQL을 한 문장 이상 적어 주세요.',
  'stop-limit': '멈출 문장 번호는 1에서 24 사이의 정수로 적어 주세요.',
  'seed-transaction': '시작 데이터에서 연 트랜잭션을 COMMIT이나 ROLLBACK으로 끝내 주세요.',
  'not-allowed': '이 SQL은 연습 환경의 허용 범위를 벗어나요.',
  'statement-limit': '입력 칸 하나에서 SQL 문을 24개까지 실행할 수 있어요.',
  'row-limit': '조회한 행이 전체 100개를 넘어 실행을 멈췄어요.',
  'cell-limit': '한 칸의 값이 4 KiB를 넘어 실행을 멈췄어요.',
  'output-limit': '결과 크기가 64 KiB를 넘어 실행을 멈췄어요.',
  'time-limit': '제한 시간 안에 끝나지 않아 실행을 멈췄어요. SQL을 줄여 다시 실행해 보세요.',
  'cancelled': '실행을 취소했어요. 다시 실행하면 새 연습 DB를 열어요.',
  'start': 'SQLite를 열지 못했어요. 다시 실행해 보세요.',
}
const phases = { seed: '시작 데이터', sql: '실행할 SQL', observe: '남은 행 조회' }

function Statement({ result, number }: { result: SqlStatement; number: number }) {
  const preview = result.statement.replace(/\s+/g, ' ')
  return <div className="sk-sql-statement">
    <details>
      <summary>{number}. <code>{preview.length > 120 ? preview.slice(0, 119) + '…' : preview}</code></summary>
      <pre>{result.statement}</pre>
    </details>
    {result.columns.length > 0 && <>
      <p>{result.rows.length}행 조회</p>
      <div className="sk-sql-table">
        <table>
          <thead><tr>{result.columns.map((col, i) => <th key={i} scope="col">{col}</th>)}</tr></thead>
          <tbody>{result.rows.map((row, i) => <tr key={i}>{row.map((cell, j) =>
            <td key={j}>{cell === null ? <em>NULL</em> : cell === '' ? <code>''</code> : String(cell)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>}
    {(!result.columns.length || result.changes > 0) && <p>이 문장에서 바뀐 행 {result.changes}개</p>}
  </div>
}

function ErrorText({ error }: { error: SqlError }) {
  return <div className="sk-sql-error">
    <strong>{phases[error.phase]} · {error.number}번째 문장</strong>
    <p>{errors[error.message] ?? 'SQLite가 이 문장을 실행하지 못했어요.'}</p>
    {error.detail && <code>{error.detail}{error.code === undefined ? '' : ` (SQLite ${error.code})`}</code>}
  </div>
}

type SqlMode = SqlExampleId | 'direct'
const emptyRequest: SqlRequest = { seed: '', cases: [{ sql: '' }] }

type Active = { worker: Worker; timer: number; load: AbortController }

function SqlWorkbench({ initial, savedExample, afterRun }: { initial: SqlMode; savedExample?: SqlExample; afterRun?: ReactNode }) {
  const [id, setId] = useState(initial)
  function exampleAt(mode: SqlMode) {
    if (mode === 'direct') return
    return mode === initial && savedExample ? savedExample : sqlExamples[mode]
  }
  const example = exampleAt(id)
  const [request, setRequest] = useState<SqlRequest>(() => example?.request ?? emptyRequest)
  const [prediction, setPrediction] = useState('')
  const [result, setResult] = useState<SqlResult>()
  const [failure, setFailure] = useState('')
  const [running, setRunning] = useState(false)
  const [started, setStarted] = useState(false)
  const active = useRef<Active | null>(null)
  const canObserve = request.cases.some(item => item.observe !== undefined)
  const unchanged = example && JSON.stringify(request) === JSON.stringify(example.request) ? example : undefined
  const requiresPrediction = Boolean(example)
  const canRun = request.cases.every(item => item.sql.trim()) && (!requiresPrediction || Boolean(prediction.trim()))
  const caseLabel = (index: number) => request.cases[index].sql === example?.request.cases[index].sql
    ? example.labels[index] : `실행 ${index + 1}`

  function release() {
    const run = active.current
    active.current = null
    if (!run) return
    run.load.abort()
    run.worker.terminate()
    window.clearTimeout(run.timer)
  }

  useEffect(() => {
    function leave() {
      if (!active.current) return
      release()
      setRunning(false)
      setFailure('cancelled')
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      release()
    }
  }, [])

  function invalidate() {
    setResult(undefined)
    setFailure('')
  }

  function reset(next: SqlMode = id) {
    release()
    setRunning(false)
    setStarted(false)
    setId(next)
    setRequest(exampleAt(next)?.request ?? emptyRequest)
    setPrediction('')
    invalidate()
  }

  function change(next: SqlRequest) {
    setRequest(next)
    setPrediction('')
    invalidate()
  }

  async function execute() {
    if (active.current || !canRun) return
    setStarted(true)
    invalidate()
    const inputs = [request.seed, ...request.cases.flatMap(item => [item.sql, item.observe ?? ''])]
    if (inputs.some(input => new TextEncoder().encode(input).length > limits.bytes || input.includes('\0'))) {
      setFailure('input-limit')
      return
    }
    let worker: Worker
    try {
      worker = new Worker('/starskein-sql/worker.mjs?opfs-disable=1&opfs-wl-disable=1', { type: 'module', credentials: 'omit' })
    } catch {
      setFailure('start')
      return
    }
    const load = new AbortController()
    const run = { worker, load, timer: window.setTimeout(() => finish('time-limit'), limits.runtimeMs) }
    active.current = run
    setRunning(true)
    function finish(error = '', response?: SqlResult) {
      if (active.current !== run) return
      release()
      setRunning(false)
      setFailure(error)
      setResult(response)
    }
    worker.onmessage = ({ data }) => finish(data.error, data.result)
    worker.onerror = () => finish('start')
    worker.onmessageerror = () => finish('start')
    try {
      const response = await fetch('/starskein-sql-runtime/sqlite3.wasm', { credentials: 'omit', redirect: 'error', signal: load.signal })
      if (!response.ok) throw new Error('start')
      const binary = await response.arrayBuffer()
      if (active.current === run) worker.postMessage({ binary, request }, [binary])
    } catch {
      finish('start')
    }
  }

  return <>
    <div className="sk-sql-tabs" role="group" aria-label="SQLite 실습 선택">
      {(Object.keys(sqlExamples) as SqlExampleId[]).map(key => <button key={key} type="button"
        aria-pressed={id === key} disabled={running} onClick={() => { if (id !== key) reset(key) }}>{sqlExamples[key].title}</button>)}
      <button type="button" aria-pressed={id === 'direct'} disabled={running}
        onClick={() => { if (id !== 'direct') reset('direct') }}>SQL 직접 쓰기</button>
    </div>
    {unchanged && <p className="sk-sql-goal">{unchanged.goal}</p>}
    {id === 'direct' && <p className="sk-sql-goal">매번 빈 데이터베이스에서 시작해요. 시작 데이터 칸에 미리 만들 표나 넣을 행을 적을 수 있어요.</p>}
    <div className="sk-sql-layout">
      <fieldset disabled={running} className="sk-sql-edit">
        <legend>데이터와 SQL</legend>
        <label>시작 데이터 <span>실행할 때마다 이 상태에서 시작해요.</span>
          <textarea value={request.seed} rows={example ? Math.max(2, Math.min(5, example.request.seed.split('\n').length)) : 3} spellCheck={false} maxLength={limits.bytes}
            onChange={event => change({ ...request, seed: event.target.value })} />
        </label>
        {request.cases.map(({ sql, stopAfter, observe }, index) => {
          function update(values: Partial<(typeof request.cases)[number]>) {
            change({ ...request, cases: request.cases.map((item, i) => i === index ? { ...item, ...values } : item) })
          }
          return <div className="sk-sql-script" key={index}>
            <label>{canObserve ? caseLabel(index) : '실행할 SQL'}
              <textarea value={sql} rows={canObserve ? Math.min(6, example?.request.cases[index].sql.split('\n').length ?? 4) : 8} spellCheck={false} maxLength={limits.bytes}
                onChange={event => update({ sql: event.target.value })} />
            </label>
            {canObserve && <div className="sk-sql-observe">
              <label>몇 번째 문장에서 멈출까요?
                <input type="number" min={1} max={limits.statements} value={stopAfter ?? ''}
                  onChange={event => update({ stopAfter: event.target.value === '' ? undefined : Number(event.target.value) })} />
              </label>
              <label>멈춘 뒤 남은 행 조회
                <textarea value={observe} rows={2} spellCheck={false} maxLength={limits.bytes}
                  onChange={event => update({ observe: event.target.value })} />
              </label>
            </div>}
          </div>
        })}
        {canObserve && <p className="sk-sql-small">번호를 비우면 끝까지 실행해요. 열린 트랜잭션이 있으면 같은 연결에서 ROLLBACK을 실행한 뒤 남은 행을 조회해요.</p>}
      </fieldset>
      <div className="sk-sql-inspect">
        <label className="sk-sql-prediction">{requiresPrediction ? '내 예상' : '내 예상 (선택)'}
          {unchanged && <span>{unchanged.predict}</span>}
          <textarea placeholder="어떤 결과가 나올지 적어 보세요." value={prediction} disabled={running}
            maxLength={600} rows={2} onChange={event => { setPrediction(event.target.value); invalidate() }} />
        </label>
        <div className="sk-sql-controls">
          <button type="button" className="sk-growth-primary" disabled={running || !canRun}
            onClick={() => void execute()}>{running ? '실행 중…' : started ? '다시 실행' : 'SQLite에서 실행'}</button>
          {running && <button type="button" className="sk-growth-link" onClick={() => {
            release()
            setRunning(false)
            setFailure('cancelled')
          }}>실행 취소</button>}
          <button type="button" className="sk-growth-link" onClick={() => reset()}>{requiresPrediction ? '예시 초기화' : '입력 비우기'}</button>
        </div>
        <div className="sk-sql-results" aria-busy={running}>
          <h3>실행 결과</h3>
          <p role="status">{running ? 'SQLite에서 실행 중이에요.' : result ? `SQLite ${result.version}에서 실행했어요.`
            : failure ? errors[failure] ?? errors.start : requiresPrediction
              ? '예상을 적고 실행하면 여기에 결과가 나와요.' : 'SQL을 실행하면 여기에 결과가 나와요.'}</p>
          <div className={canObserve ? 'sk-sql-replays sk-sql-replays--paired' : 'sk-sql-replays'}>
            {result?.cases.map(({ results, observations, stopped, rolledBack, error }, i) => <section className="sk-sql-replay" key={i}>
              {result.cases.length > 1 && <h4>{caseLabel(i)}</h4>}
              {canObserve && <p>{stopped ? `${results.length}번째 문장까지 실행했어요.` : error ? '' : '입력한 SQL을 끝까지 실행했어요.'}</p>}
              {rolledBack && <p>열려 있던 트랜잭션에 ROLLBACK을 실행했어요.</p>}
              {canObserve && !rolledBack && !error && <p>되돌릴 트랜잭션이 없었어요.</p>}
              {observations.length > 0 && <><h4>남은 행</h4>
                {observations.map((value, index) => <Statement key={index} result={value} number={index + 1} />)}</>}
              {canObserve && results.length > 0 ? <details className="sk-sql-history">
                <summary>실행한 SQL과 바뀐 행 수</summary>
                {results.map((value, index) => <Statement key={index} result={value} number={index + 1} />)}
              </details> : results.map((value, index) => <Statement key={index} result={value} number={index + 1} />)}
              {error && <ErrorText error={error} />}
            </section>)}
          </div>
          {result?.cases.every(item => !item.error) && <>
            {prediction.trim() && <div className="sk-sql-compare">
              <h4>내 예상과 비교</h4>
              <p>{prediction}</p>
              {unchanged && <p>{unchanged.compare}</p>}
            </div>}
            {afterRun}
          </>}
        </div>
      </div>
    </div>
    <details className="sk-sql-rules">
      <summary>SQLite 실행 범위와 제한</summary>
      <p>SQLite 방언을 사용해요. 브라우저의 메모리 DB에서 조회하고 행을 추가·수정·삭제할 수 있어요. 표와 인덱스를 만들거나 지울 수 있어요. 인덱스는 다시 구성할 수도 있어요. 파일 연결, 확장, PRAGMA와 가상 테이블은 막혀 있어요. 실행이 끝나거나 취소하면 DB가 사라져요.</p>
      <p>한 번에 최대 4초 동안 실행해요. 조회는 100행, 결과는 64 KiB까지예요. 각 SQL 입력은 16 KiB와 24문장까지예요. 영향받은 행 수는 문장을 실행하는 동안 바뀐 행 수예요. 나중에 롤백한 행도 그 문장의 집계에는 포함돼요.</p>
    </details>
  </>
}

export function SqlPracticeDialog({ initial = 'join', label = 'SQLite 연습하기', back = '홈으로 돌아가기', savedExample, afterRun }: {
  initial?: SqlMode; label?: string; back?: string; savedExample?: SqlExample; afterRun?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  return <>
    <button type="button" className="sk-growth-link" ref={trigger} aria-haspopup="dialog" onClick={() => {
      dialog.current?.showModal()
      setOpen(true)
    }}>{label} <span aria-hidden="true">→</span></button>
    <dialog className="sk-growth-dialog sk-sql-dialog" aria-labelledby={id} ref={dialog}
      onClose={event => {
        if (event.target !== event.currentTarget) return
        setOpen(false)
        trigger.current?.focus({ preventScroll: true })
      }}>
      <div className="sk-growth-dialog-top">
        <h2 id={id}>데이터베이스 실습</h2>
        <button type="button" autoFocus className="sk-growth-link" onClick={() => dialog.current?.close()}>{back}</button>
      </div>
      {open && <SqlWorkbench initial={initial} savedExample={savedExample} afterRun={afterRun} />}
    </dialog>
  </>
}

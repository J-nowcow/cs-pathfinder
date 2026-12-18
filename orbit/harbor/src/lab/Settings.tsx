import { useRef, useState, useLayoutEffect, type ReactNode } from 'react'
import { X, Plus, Trash2, ArrowRight } from 'lucide-react'
import { path, validateInput, type Design, type Input, type Side } from './spec'
import { defaults } from './examples'
import type { Project } from '../model'
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog className="lab-dialog" ref={ref} aria-label={title} onCancel={close}>
      <div className="dialogTitle">
        <h2>{title}</h2>
        <button aria-label="닫기" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function reconcile(d: Design, project: Project): Design {
  return structuredClone({
    ...d,
    project,
    services: project.nodes.map((n) => d.services.find((s) => s.id === n.id) ?? defaults(n.id)),
  })
}
export function Settings({
  input,
  side,
  close,
  apply,
  back,
}: {
  input: Input
  side: Side
  close: () => void
  apply: (input: Input, side: Side) => void
  back?: () => void
}) {
  // Cloning the envelope at once preserves object aliases across branches.
  // The editing transaction must have wholly separate, disposable copies.
  const [data, set] = useState(() => ({
    ...input,
    flows: structuredClone(input.flows),
    A: structuredClone(input.A),
    B: structuredClone(input.B),
  }))
  const [which, pick] = useState(side)
  const [error, fail] = useState('')
  const d = data[which]!,
    p = d.project
  const names = (id: string) => p.nodes.find((n) => n.id === id)?.name || id
  function update(fn: () => void) {
    fn()
    set({ ...data })
    fail('')
  }
  function numeric(label: string, value: number, change: (v: number) => void) {
    return (
      <input
        type="number"
        aria-label={label}
        value={Number.isNaN(value) ? '' : value}
        onChange={(e) => update(() => change(e.target.valueAsNumber))}
      />
    )
  }
  function choice(label: string, id: string, change: (id: string) => void, none?: string) {
    return (
      <select aria-label={label} value={id} onChange={(e) => update(() => change(e.target.value))}>
        {none && <option value="">{none}</option>}
        {(id || !none) && !p.nodes.some((n) => n.id === id) && (
          <option value={id}>연결 필요 · {id || '미지정'}</option>
        )}
        {p.nodes.map((n) => (
          <option value={n.id} key={n.id}>
            {n.name}
          </option>
        ))}
      </select>
    )
  }
  function both(fn: (s: Design) => void) {
    fn(data.A)
    if (data.B) fn(data.B)
  }
  const locked = !!(data.A.omit || data.B?.omit)
  const pause = d.pause
  return (
    <Modal title="실험 조건" close={close}>
      <div className="settings">
        <div className="spread">
          <h3>공통 도착표</h3>
          <label className="inline">
            한 구간 전송 시간(ms){numeric('한 구간 전송 시간', data.transit, (v) => (data.transit = v))}
          </label>
        </div>
        <p>
          첫 요청 시각부터 간격을 두고 보냅니다. 간격이 0이면 동시에 도착합니다. 기한은 각 요청을 보낸 뒤
          기다릴 수 있는 시간입니다.
        </p>
        {locked && (
          <p className="danger">
            한 건 제외 실험 중입니다. 아래에서 제외를 해제하면 도착표를 바꿀 수 있습니다.
          </p>
        )}
        <fieldset disabled={locked}>
          <div className="flow-grid column-legend">
            <span>흐름</span>
            <span>요청 수</span>
            <span>시작(ms)</span>
            <span>간격(ms)</span>
            <span>기한(ms)</span>
          </div>
          {data.flows.map((f, i) => (
            <div className="flow-grid" key={i}>
              <input
                aria-label={'흐름 ' + (i + 1)}
                value={f.name}
                maxLength={16}
                onChange={(e) => update(() => (f.name = e.target.value))}
              />
              {numeric(f.name + ' 요청 수', f.count, (v) => (f.count = v))}
              {numeric(f.name + ' 시작', f.start, (v) => (f.start = v))}
              {numeric(f.name + ' 간격', f.interval, (v) => (f.interval = v))}
              {numeric(f.name + ' 기한', f.deadline, (v) => (f.deadline = v))}
              <button
                aria-label={f.name + ' 삭제'}
                disabled={data.flows.length <= 1}
                onClick={() =>
                  update(() => {
                    data.flows.splice(i, 1)
                    both((x) => x.routes.splice(i, 1))
                  })
                }
              >
                <Trash2 />
              </button>
            </div>
          ))}
          {data.flows.length < 4 && (
            <button
              className="link"
              onClick={() =>
                update(() => {
                  data.flows.push({
                    name: '흐름 ' + (data.flows.length + 1),
                    count: 5,
                    start: 500,
                    interval: 100,
                    deadline: 10000,
                  })
                  both((x) => x.routes.push({ ...x.routes[0] }))
                })
              }
            >
              <Plus />
              흐름 추가
            </button>
          )}
        </fieldset>
        <div className="spread config-tabs">
          {(['A', 'B'] as const).map((k) => (
            <button
              key={k}
              className={k === which ? 'primary' : ''}
              onClick={() =>
                update(() => {
                  if (k === 'B' && !data.B) data.B = structuredClone(data.A)
                  pick(k)
                })
              }
            >
              {data[k] ? k + ' · ' + data[k]!.project.title : '＋ A를 복사해 B 만들기'}
            </button>
          ))}
        </div>
        {d.omit && (
          <div className="spread">
            <b>{d.omit} 제외</b>
            <button className="link" onClick={() => update(() => (d.omit = null))}>
              제외 해제
            </button>
          </div>
        )}
        <div className="path-grid column-legend">
          <span>흐름</span>
          <span>출발지</span>
          <span>경유지</span>
          <span>도착지</span>
        </div>
        {d.routes.map((r, i) => {
          const nodes = path(p, r)
          const f = data.flows[i].name
          return (
            <div key={i}>
              <div className="path-grid">
                <b>{f}</b>
                {choice(f + ' 출발지', r.from, (v) => (r.from = v))}
                {choice(f + ' 경유지', r.via, (v) => (r.via = v), '없음')}
                {choice(f + ' 도착지', r.to, (v) => (r.to = v))}
              </div>
              <p className={nodes.length ? 'route-info' : 'danger'}>
                {nodes.length
                  ? nodes.map(names).join(' → ')
                  : '방향이 이어지지 않으면 경로 없음으로 끝납니다.'}
              </p>
            </div>
          )
        })}
        <h3>처리와 대기</h3>
        <p>
          동시 처리 수는 한 번에 맡을 수 있는 요청 수입니다. 대기 한도는 처리 중인 요청을 뺀 자리
          수입니다. 자리가 다 차면 새 요청을 거절합니다.
        </p>
        <div className="station-grid column-legend">
          <span>서비스</span>
          <span>동시 처리 수</span>
          <span>건당 시간(ms)</span>
          <span>대기 한도</span>
        </div>
        {d.services.map((s) => (
          <div className="station-grid" key={s.id}>
            <b>{names(s.id)}</b>
            {numeric(names(s.id) + ' 동시 처리 수', s.slots, (v) => (s.slots = v))}
            {numeric(names(s.id) + ' 건당 시간', s.ms, (v) => (s.ms = v))}
            {numeric(names(s.id) + ' 대기 한도', s.limit, (v) => (s.limit = v))}
          </div>
        ))}
        <h3>일시 중단</h3>
        <div className="pause-grid">
          <label>
            대상
            {choice(
              '중단 대상',
              pause?.id ?? '',
              (id) =>
                (d.pause = id ? { id, start: pause?.start ?? 1000, end: pause?.end ?? 4000 } : null),
              '중단 없음',
            )}
          </label>
          {pause && (
            <>
              <label>시작(ms){numeric('중단 시작', pause.start, (v) => (pause.start = v))}</label>
              <label>종료(ms){numeric('중단 종료', pause.end, (v) => (pause.end = v))}</label>
            </>
          )}
        </div>
        <p>
          중단 중에는 새 처리를 시작하지 않습니다. 진행 중인 요청은 칸을 유지하고 종료 시각부터 남은
          처리를 이어갑니다. 기한은 계속 흐릅니다.
        </p>
      </div>
      <footer>
        {error ? (
          <p role="alert" className="danger">
            {error}
          </p>
        ) : (
          <p>전체 5,000건 · 설계별 최대 60,000단계</p>
        )}
        {back && <button onClick={back}>구조 다시 편집</button>}
        <button onClick={close}>취소</button>
        <button
          className="primary"
          onClick={() => {
            try {
              validateInput(data)
              apply(data, which)
            } catch (e) {
              fail((e as Error).message)
            }
          }}
        >
          다시 계산
          <ArrowRight />
        </button>
      </footer>
    </Modal>
  )
}

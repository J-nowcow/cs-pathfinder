import type { ViewMode } from '../harbor/network'
import { Scan } from './Scan'
import { Chrome } from '../Chrome'
import { Anchor, ScanSearch } from 'lucide-react'
import { useEffect, useRef, useState, useCallback, type ReactNode } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  Folder,
  Download,
  SlidersHorizontal,
  Plus,
  Minus,
  Maximize,
  Undo2,
  BookOpen,
  X,
  GitBranch,
} from 'lucide-react'
import type { Project } from '../model'
import type { CameraAction } from '../scene'
import { Diagram, Town } from '../Views'
import { initial, scenario } from './examples'
import { Inspector, instant, title } from './Inspect'
import { Player } from './Player'
import { Settings, reconcile } from './Settings'
import { snapshot } from './index'
import { save } from './file'
import { maxBytes, type View, type Input, type Side } from './spec'
import type { Playback } from './worker'
declare const ORBIT_WORKER: string

type Props = {
  imported: string
  home: () => void
  defaultView: ViewMode
  chooseView: (v: ViewMode) => void
  project: Project
  from: string
  to: string
  exit: () => void
  editor: (p: Project, cancel: () => void, apply: (p: Project) => void) => ReactNode
  demo: string
  diagram: boolean
  previous: string[]
  remember: (stack: string[]) => void
}
type Config = { input: Input; side: Side; draft?: boolean }
function describe(input: Input, k: Side) {
  const d = input[k]!
  if (d.omit && input.A.omit !== input.B?.omit) return '한 건 제외'
  const workers = d.services.filter((s) => d.project.nodes.find((n) => n.id === s.id)?.type === 'worker')
  const other = input[k === 'A' ? 'B' : 'A']
  if (input.B?.omit && !input.A.omit) return '전체 요청'
  if (other) {
    const peers = other.project.nodes.filter((n) => n.type === 'worker')
    if (
      workers.length &&
      peers.length &&
      peers.length !== workers.length &&
      workers.every((s) => title(d, s.id).includes('발송'))
    )
      return '발송 ' + workers.map((s) => s.slots).join(' + ') + '칸'
    const changes = d.services.filter((s) =>
      other.services.some(
        (o) => o.id === s.id && (s.slots !== o.slots || s.ms !== o.ms || s.limit !== o.limit),
      ),
    )
    if (changes.length === 1) {
      const x = changes[0],
        y = other.services.find((o) => o.id === x.id)!
      return (
        title(d, x.id) +
        ' ' +
        (x.ms !== y.ms ? x.ms + 'ms' : x.slots !== y.slots ? x.slots + '칸' : '대기 ' + x.limit + '칸')
      )
    }
  }
  return k === 'A' ? '기준 설계' : '변경 설계'
}
export function Lab({
  imported,
  home,
  defaultView,
  chooseView,
  project,
  from,
  to,
  exit,
  editor,
  demo,
  diagram,
  previous,
  remember,
}: Props) {
  const [s, set] = useState<Playback>()
  const [scanning, scan] = useState(false)
  const [config, configure] = useState<Config>()
  const [draft, edit] = useState<Project>()
  const [view, position] = useState<View>({ side: 'A', time: 0, id: '' })
  const [playing, play] = useState(false),
    [rate, speed] = useState(1)
  const [pending, busy] = useState(false),
    [error, fail] = useState('')
  const [lost, lose] = useState(false),
    [flat, mode] = useState(diagram)
  const [port, marine] = useState(defaultView === 'harbor')
  function chooseMode(next: ViewMode) {
    if (next !== 'diagram') lose(false)
    chooseView(next)
    mode(next === 'diagram')
    marine(next === 'harbor')
  }
  const [focus, pick] = useState('')
  const fallback = useCallback(() => {
    lose(true)
    mode(true)
  }, [])
  const file = useRef<HTMLInputElement>(null)
  const camera = useRef<(a: CameraAction) => void>(() => {})
  const worker = useRef<Worker | null>(null)
  const history = useRef<string[]>(previous)
  const { side, time } = view
  const end = s?.times.at(-1) ?? 0
  useEffect(
    () => () => {
      worker.current?.terminate()
    },
    [],
  )
  function calculate(data: Input | string, preferred?: View, back = false) {
    play(false)
    fail('')
    busy(true)
    worker.current?.terminate()
    const url = URL.createObjectURL(new Blob([ORBIT_WORKER], { type: 'text/javascript' }))
    const w = new Worker(url)
    worker.current = w
    function stop() {
      w.terminate()
      URL.revokeObjectURL(url)
      busy(false)
    }
    w.onerror = () => {
      stop()
      fail('계산을 마치지 못했습니다. 조건을 확인하고 다시 실행하세요.')
    }
    w.onmessage = ({ data }: { data: { result: Playback; error?: string } }) => {
      stop()
      if (data.error) {
        fail(data.error)
        return
      }
      const next = data.result
      if (back) history.current.pop()
      else if (s) history.current = [...history.current.slice(-7), save(s, view)]
      let target = next.view
      if (preferred) {
        const match = next.rows.find((r) => r.id === preferred.id)
        if (match) target = { ...preferred, time: Math.min(preferred.time, next.times.at(-1)!) }
        else {
          target = { ...target, side: preferred.side }
          fail(preferred.id + '가 새 도착표에 없어 첫 요청을 선택했습니다.')
        }
      }
      pick('')
      set(next)
      position(target)
      speed(next.times.at(-1)! <= 200 ? 0.01 : next.times.at(-1)! < 2000 ? 0.1 : 1)
    }
    w.postMessage(data)
  }
  function example(name = 'Concert') {
    const preset = scenario(name)
    calculate(preset.input, preset.view)
  }
  useEffect(() => {
    if (imported) calculate(imported)
    else if (demo || !project.nodes.length) example(demo)
    else calculate(initial(project, from, to))
  }, [])
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const start = performance.now(),
      origin = time
    function tick(now: number) {
      const time = Math.min(end, origin + Math.max(0, Math.floor((now - start) * rate)))
      position((v) => ({ ...v, time }))
      if (time >= end) play(false)
      else frame = requestAnimationFrame(tick)
    }
    const hidden = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', hidden)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [playing, rate, end])
  function seek(time: number, k: Side = side) {
    play(false)
    if (k !== side) pick('')
    position((v) => ({ ...v, time, side: k }))
  }
  function undo() {
    calculate(history.current.at(-1)!, undefined, true)
  }
  function download() {
    if (!s) return
    play(false)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([save(s, view)], { type: 'application/json' }))
    link.download = 'Orbit-' + s.hashes.input.slice(0, 8) + '.orbit.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  async function read(f: File) {
    play(false)
    if (f.size > maxBytes) {
      fail('2 MB 이하의 실험 JSON 파일을 선택하세요.')
      return
    }
    try {
      calculate(new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()))
    } catch {
      fail('UTF-8로 저장한 파일을 선택하세요.')
    }
  }
  if (!s)
    return (
      <div className="loading">
        {error || '도착표를 계산하고 있습니다…'}
        <button onClick={exit}>편집기로</button>
      </div>
    )
  const { input } = s,
    d = input[side]!,
    p = d.project
  const index = s.rows.findIndex((r) => r.id === view.id)
  const row = s[side]!.traces[index]
  const traffic = snapshot(s.indices[side]!, time, row)
  function settings(id = '') {
    play(false)
    configure({ input, side })
    if (id) pick(id)
  }
  const props = {
    p,
    selected: focus,
    traffic,
    inspectId: '',
    focus: '',
    command: camera,
    fallback,
    clear: () => pick(''),
    select: (id: string) => pick(id === focus ? '' : id),
  }
  const selected = traffic.pools.get(focus)
  function choose(i: number) {
    const r = s![side]!.traces[i]
    play(false)
    position({ id: r.id, side, time: Math.min(end, instant(r)) })
  }
  function exclude(id: string) {
    calculate({ ...input, A: d, B: { ...structuredClone(d), omit: id } }, { ...view, side: 'B' })
  }
  if (draft)
    return editor(
      draft,
      () => edit(undefined),
      (project) => {
        edit(undefined)
        configure({
          side: 'B',
          input: { ...input, B: reconcile(input.B ?? input.A, project) },
          draft: true,
        })
      },
    )
  return (
    <div className="lab">
      <Chrome>
        <button
          aria-label="항구로"
          title="항구로"
          className="to-port"
          onClick={() => {
            remember([...history.current.slice(-7), save(s, view)])
            home()
          }}
        >
          <Anchor />
        </button>
        <i />
        <button
          className="back"
          onClick={() => {
            remember([...history.current.slice(-7), save(s, view)])
            exit()
          }}
        >
          <ArrowLeft />
          편집기
        </button>
        <span className="experiment-name">부하 실험</span>
        <div className="file">
          {history.current.length > 0 && (
            <button title="이전 실험으로" aria-label="이전 실험" onClick={undo}>
              <Undo2 />
            </button>
          )}
          <div className="presets">
            <div>
              <BookOpen />
              예시 열기
              <ChevronDown size={17} />
              <select
                aria-label="예시 열기"
                value=""
                onChange={(e) => {
                  if (e.target.value) example(e.target.value)
                }}
              >
                <option value="" disabled>
                  예시 선택
                </option>
                <option value="Concert">공연 예매</option>
                <option value="collision">결제와 정산이 겹칠 때</option>
                <option value="one-ms">DB가 1ms 느려지면</option>
                <option value="order-103">103번째 주문</option>
              </select>
            </div>
          </div>
          <input
            hidden
            type="file"
            accept=".json,application/json"
            ref={file}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) read(f)
            }}
          />
          <button
            onClick={() => {
              play(false)
              file.current?.click()
            }}
          >
            <Folder />
            실험 열기
          </button>
          <button onClick={download}>
            <Download />
            내보내기
          </button>
          <button
            onClick={() => {
              play(false)
              scan(true)
            }}
          >
            <ScanSearch />
            실패 구간 찾기
          </button>
          <button className="primary" onClick={() => settings()}>
            <SlidersHorizontal />
            조건 설정
          </button>
        </div>
      </Chrome>
      <aside>
        <Inspector
          key={s.hashes.input + view.id}
          {...{ s, view, index, choose, seek, exclude }}
          pause={() => play(false)}
          undo={input.B?.omit && history.current.length ? undo : undefined}
        />
      </aside>
      <div className="lab-stage">
        <div className="switcher">
          <strong title={p.title}>{p.title}</strong>
          <div className="switch">
            {(['A', 'B'] as const).map(
              (k) =>
                input[k] && (
                  <button
                    key={k}
                    aria-pressed={side === k}
                    onClick={() => {
                      play(false)
                      pick('')
                      position((v) => ({ ...v, side: k }))
                    }}
                  >
                    <b>{k}</b>
                    <span>{describe(input, k)}</span>
                  </button>
                ),
            )}
          </div>
          <button
            className="edit-copy"
            onClick={() => {
              play(false)
              edit((input.B ?? input.A).project)
            }}
          >
            <GitBranch />
            {input.B ? 'B 설계 편집' : 'B 만들기'}
          </button>
        </div>
        <main>
          {flat ? <Diagram {...props} /> : <Town key={String(port)} marine={port} {...props} />}
          {selected && (
            <div className="pool-readout floating">
              <b>{title(d, focus)}</b>처리 {selected.busy}/{selected.slots} · 대기 {selected.queue}/
              {d.services.find((x) => x.id === focus)!.limit} · 건당{' '}
              {d.services.find((x) => x.id === focus)!.ms} ms
              <button aria-label="서비스 정보 닫기" onClick={() => pick('')}>
                <X />
              </button>
            </div>
          )}
        </main>
        <div className="lab-tools">
          <div className="modes floating">
            <button
              aria-pressed={!flat && port}
              title={lost ? '3D 항구 다시 보기' : '3D 항구'}
              onClick={() => chooseMode('harbor')}
            >
              항구
            </button>
            <button
              aria-pressed={!flat && !port}
              title={lost ? '3D 마을 다시 보기' : '3D 마을'}
              onClick={() => chooseMode('town')}
            >
              마을
            </button>
            <button aria-pressed={flat} onClick={() => chooseMode('diagram')}>
              구조도
            </button>
          </div>
          {lost ? (
            <span className="lost">3D를 사용할 수 없어 구조도로 표시합니다.</span>
          ) : (
            <span className="hint">
              {flat ? '드래그로 이동' : '드래그로 회전'} · 서비스 선택으로 처리 현황 확인
            </span>
          )}
          <div className="camera">
            <button aria-label="축소" onClick={() => camera.current('zoomOut')}>
              <Minus />
            </button>
            <button aria-label="확대" onClick={() => camera.current('zoomIn')}>
              <Plus />
            </button>
            <button aria-label="전체 맞춤" onClick={() => camera.current('fit')}>
              <Maximize />
            </button>
          </div>
        </div>
        <Player
          toFailure={(id, time) => {
            play(false)
            position({ id, time, side })
          }}
          key={s.hashes.input}
          {...{ s, view, traffic, index, rate, speed, playing, seek }}
          toggle={() => {
            if (!playing && time >= end) position((v) => ({ ...v, time: 0 }))
            play(!playing)
          }}
        />
      </div>
      {scanning && (
        <Scan
          input={input}
          side={side}
          selected={focus}
          close={() => scan(false)}
          compare={(x, v) => {
            scan(false)
            calculate(x, v)
          }}
        />
      )}
      {config && (
        <Settings
          {...config}
          close={() => configure(undefined)}
          back={
            config.draft
              ? () => {
                  edit(config.input.B!.project)
                  configure(undefined)
                }
              : undefined
          }
          apply={(next, k) => {
            configure(undefined)
            calculate(next, { ...view, side: k })
          }}
        />
      )}
      {error && (
        <div className="lab-error floating" role="alert">
          {error}
          <button aria-label="안내 닫기" onClick={() => fail('')}>
            <X />
          </button>
        </div>
      )}
      {pending && <div className="loading">도착표를 다시 계산하고 있습니다…</div>}
    </div>
  )
}

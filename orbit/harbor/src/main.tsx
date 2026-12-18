import { savedMode, persist, type ViewMode } from './harbor/network'
import { Harbor, type PortComparison } from './harbor/Harbor'
import { Chrome } from './Chrome'
import { fromLink, link } from './harbor/links'
import { initialCursor, type Cursor } from './harbor/model'
import { Anchor } from 'lucide-react'
import { Lab } from './lab/Lab'
import { FlaskConical } from 'lucide-react'
import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Undo2,
  Redo2,
  Plus,
  Minus,
  Maximize,
  Folder,
  Download,
  ChevronDown,
  ArrowRight,
  ArrowLeft,
  Play,
  Square,
  X,
  Menu,
  BookOpen,
  MousePointer2,
} from 'lucide-react'
import { Project, validate, example, route, storageKey, keyOf, directConnections } from './model'
import { Town, Diagram } from './Views'
import { ConnectionSidebar, Sidebar, Dialog, Choice, Editor, Popup } from './Editor'
import type { Motion, CameraAction } from './scene'
function load() {
  try {
    const stored = localStorage.getItem(storageKey)
    return { p: stored ? validate(JSON.parse(stored)) : example, error: '' }
  } catch {
    return {
      p: example,
      error: '저장한 설계를 열 수 없어 예시를 표시해요. 편집하면 새 설계가 저장돼요.',
    }
  }
}
const initial = load()
const first = (p: Project) => p.nodes[0]?.id || '',
  last = (p: Project) => p.nodes.at(-1)?.id || ''
type Draft = { project: Project; cancel: () => void; apply: (p: Project) => void }
function App({ draft }: { draft?: Draft }) {
  const [demo, preview] = useState('')
  const [lab, experiment] = useState(false)
  const [harbor, anchor] = useState<Cursor>()
  const lastHarbor = useRef(initialCursor())
  const timingOrigin = useRef<Cursor>(undefined)
  const [comparison, setComparison] = useState<PortComparison>()
  const [editorReturn, setEditorReturn] = useState(false)
  const focusEditor = useRef(false)
  const titleButton = useRef<HTMLButtonElement>(null)
  const [imported, transfer] = useState('')
  const [rev, bump] = useState(0)
  const [invalid, badLink] = useState(false)
  function navigate(hash: string, raw = '', manual = true, restore?: Cursor) {
    if (draft) return
    const name = hash.slice(1)
    const legacy = ['concert', 'one-ms', 'order-103', 'lab', 'lab-collision'].includes(name)
    const h = restore ?? fromLink(hash)
    if (h && !restore) {
      setComparison(undefined)
      timingOrigin.current = undefined
    }
    setEditorReturn(!!restore && !lab)
    focusEditor.current = manual && name === 'editor'
    stop()
    leaveInspection()
    badLink(!h && !legacy && name !== 'editor')
    anchor(legacy || name === 'editor' ? undefined : (h ?? initialCursor()))
    transfer(raw)
    preview(legacy && name !== 'lab' ? (name === 'lab-collision' ? 'collision' : name) : '')
    experiment(legacy)
    bump((n) => n + 1)
    if (manual && location.hash !== hash) window.history.pushState(null, '', hash)
  }
  function home() {
    navigate(link(lastHarbor.current), '', true, lastHarbor.current)
  }
  useEffect(() => {
    if (draft) return
    const sync = () => navigate(location.hash, '', false)
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    if (focusEditor.current && titleButton.current) {
      titleButton.current.focus({ preventScroll: true })
      focusEditor.current = false
    }
  }, [rev])
  const previous = useRef<string[]>([])
  const [p, set] = useState(draft?.project ?? initial.p)
  const [selected, sel] = useState(p.nodes[1]?.id || first(p))
  const [from, setFrom] = useState(first(p)),
    [to, setTo] = useState(last(p))
  const [mode, modeSet] = useState<ViewMode>(savedMode)
  function switchMode(next: ViewMode) {
    if (!draft) persist(next)
    if (next !== 'diagram') setLost(false)
    modeSet(next)
  }
  const [lost, setLost] = useState(false),
    [menu, mobile] = useState(false)
  const fallback = useCallback(() => {
    setLost(true)
    modeSet('diagram')
  }, [])
  const [editor, edit] = useState<Editor>(),
    [popup, pop] = useState<{ x: number; y: number }>()
  const [inspectId, inspect] = useState('')
  const [highlight, highlightRoad] = useState('')
  const details = useMemo(
    () => (inspectId ? directConnections(p, inspectId) : undefined),
    [p, inspectId],
  )
  const [source, connect] = useState('')
  const [notice, notify] = useState(initial.error)
  const [motion, animate] = useState<Motion>(),
    [unreachable, fail] = useState(false)
  const camera = useRef<(a: CameraAction) => void>(() => {})
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([])
  const file = useRef<HTMLInputElement>(null)
  const saved = useRef(p)
  const get = (id: string) => p.nodes.find((n) => n.id === id)
  const name = (id: string) => get(id)?.name
  useEffect(() => {
    if (draft || saved.current === p) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(p))
      saved.current = p
    } catch {
      notify('자동 저장을 사용할 수 없어요. 내보내기로 파일을 저장하세요.')
    }
  }, [p])
  const playing = !!motion && motion.index < motion.route.length - 1
  useEffect(() => {
    if (!playing || !motion) return
    const path = motion.route,
      start = performance.now()
    let id = 0
    const step = (t: number) => {
      const unit = Math.max(0, (t - start) / 1530)
      const index = Math.min(Math.floor(unit), path.length - 1)
      animate({ route: path, index, t: unit % 1 })
      if (index < path.length - 1) id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [motion?.route, playing])
  function stop() {
    animate(undefined)
    fail(false)
  }
  function close() {
    pop(undefined)
    edit(undefined)
    connect('')
    mobile(false)
    notify('')
  }
  function leaveInspection() {
    if (details) sel(details.center.id)
    inspect('')
    highlightRoad('')
    close()
  }
  function open(e: Editor) {
    highlightRoad('')
    close()
    edit(e)
  }
  function show(next: Project, s = selected, fresh = false) {
    const has = (id: string) => !fresh && next.nodes.some((n) => n.id === id)
    inspect('')
    highlightRoad('')
    set(next)
    sel(next.nodes.some((n) => n.id === s) ? s : first(next))
    setFrom(has(from) ? from : first(next))
    setTo(has(to) && !(p.nodes.length === 1 && next.nodes.length === 2) ? to : last(next))
    close()
    stop()
  }
  function apply(next: Project, s?: string, fresh = false) {
    if (JSON.stringify(next) !== JSON.stringify(p)) {
      past.current = [...past.current.slice(-69), p]
      future.current = []
    }
    show(next, s, fresh)
  }
  function history(redo: boolean) {
    const target = redo ? future : past,
      other = redo ? past : future
    const next = target.current.pop()
    if (next) {
      other.current.push(p)
      show(next)
    }
  }
  function select(id: string, x: number, y: number) {
    if (source) {
      try {
        apply(validate({ ...p, edges: [...p.edges, { from: source, to: id }] }), id)
      } catch (e) {
        notify((e as Error).message)
        connect('')
      }
      return
    }
    close()
    stop()
    sel(id)
    pop({ x, y })
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (harbor || lab || editor || e.isComposing) return
      if (e.key === 'Escape') {
        leaveInspection()
        stop()
      }
      if (e.target instanceof HTMLSelectElement) return
      if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        history(e.shiftKey || e.key.toLowerCase() === 'y')
      }
      const target = popup ? selected : (details?.center.id ?? selected)
      if (e.key === 'Delete' && target) open({ tool: 'delete', id: target })
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  function play() {
    leaveInspection()
    stop()
    if (playing) return
    const path = route(p, from, to)
    if (path.length) animate({ route: path, index: 0, t: 0 })
    else fail(true)
  }
  async function read(f: File) {
    try {
      if (f.size > 256000) throw new Error('256KB 이하의 JSON 파일을 선택하세요.')
      const data = await f.text()
      const next = validate(JSON.parse(data))
      apply(next, first(next), true)
      notify('‘' + next.title + '’ 설계를 불러왔어요.')
    } catch (e) {
      notify(
        e instanceof SyntaxError
          ? 'JSON 형식을 확인하세요. 현재 설계는 그대로예요.'
          : (e as Error).message,
      )
    }
  }
  function download() {
    const blob = new Blob([JSON.stringify(p, null, 2) + '\n'], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = p.title.replace(/[^a-zA-Z가-힣0-9 _-]/g, '_') + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 3000)
  }
  const current = motion?.route[motion.index] ?? details?.center.id ?? selected
  const props = {
    p: details?.view ?? p,
    inspectId,
    selected: current,
    select,
    clear: () => pop(undefined),
    focus: editor?.edge ? keyOf(editor.edge) : highlight,
    motion,
    command: camera,
    fallback,
  }
  if (!draft && !rev) return <div className="loading">항구를 여는 중…</div>
  if (harbor)
    return (
      <Harbor
        key={rev}
        initial={harbor}
        invalid={invalid}
        comparison={comparison}
        setComparison={setComparison}
        restoreEditorFocus={editorReturn}
        timingOrigin={timingOrigin}
        remember={(c) => {
          lastHarbor.current = c
        }}
        navigate={navigate}
      />
    )
  if (lab)
    return (
      <Lab
        key={rev}
        imported={imported}
        home={home}
        previous={previous.current}
        remember={(stack) => (previous.current = stack)}
        project={p}
        from={from}
        to={to}
        demo={demo}
        diagram={mode === 'diagram'}
        defaultView={mode}
        chooseView={switchMode}
        exit={() => {
          navigate('#editor')
        }}
        editor={(project, cancel, apply) => <App draft={{ project, cancel, apply }} />}
      />
    )
  return (
    <div
      className="app"
      onPointerDownCapture={(e) => {
        if (!(e.target as Element).closest('.popup')) pop(undefined)
      }}
    >
      <Chrome
        leading={
          <button
            className="menu"
            aria-label="목록"
            aria-expanded={menu}
            aria-controls="editor-sidebar"
            onClick={() => mobile(!menu)}
          >
            <Menu />
          </button>
        }
      >
        {!draft && (
          <button className="to-port" aria-label="항구로" title="항구로" onClick={home}>
            <Anchor />
          </button>
        )}
        <i />
        <button ref={titleButton} className="title" onClick={() => open({ tool: 'title' })}>
          <b>{p.title}</b>
          <ChevronDown size={21} />
        </button>
        {draft && <span className="copy-flag">B 편집 · 원본 유지</span>}
        <div className="file">
          {draft ? (
            <>
              <button onClick={draft.cancel}>취소</button>
              <button className="primary" onClick={() => draft.apply(p)} disabled={!p.nodes.length}>
                B 조건 확인
                <ArrowRight />
              </button>
            </>
          ) : (
            <button
              className="open-lab"
              aria-label="부하 실험"
              title="부하 실험"
              onClick={() => {
                stop()
                leaveInspection()
                navigate('#lab')
              }}
            >
              <FlaskConical />
              <span>부하 실험</span>
            </button>
          )}
          <input
            type="file"
            ref={file}
            hidden
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (f) read(f)
            }}
          />
          <button aria-label="불러오기" onClick={() => file.current?.click()}>
            <Folder />
            <span>불러오기</span>
          </button>
          <button aria-label="내보내기" onClick={download}>
            <Download />
            <span>내보내기</span>
          </button>
          <button
            className={draft ? '' : 'primary'}
            aria-label="새 설계"
            onClick={() => open({ tool: 'new' })}
          >
            <Plus />
            <span>새 설계</span>
          </button>
        </div>
      </Chrome>
      <aside id="editor-sidebar" className={menu ? 'visible' : ''}>
        {details ? (
          <ConnectionSidebar
            key={details.center.id}
            p={p}
            details={details}
            focus={props.focus}
            selected={current}
            exit={leaveInspection}
            highlight={highlightRoad}
            open={open}
            select={select}
          />
        ) : (
          <Sidebar
            p={p}
            selected={current}
            focus={
              playing
                ? motion!.route[motion!.index] + '>' + motion!.route[motion!.index + 1]
                : props.focus
            }
            open={open}
            select={select}
          />
        )}
      </aside>
      {(motion || unreachable) && (
        <div className="status" role="status">
          <b>
            {unreachable
              ? '도달 불가 · ' + name(from) + '에서 ' + name(to) + '까지 이어지는 방향 연결이 없어요.'
              : playing
                ? '이동 중 · ' +
                  name(motion!.route[motion!.index]) +
                  ' → ' +
                  name(motion!.route[motion!.index + 1])
                : '도착 · ' + name(to) + (motion!.route.length === 1 ? ' (시작과 도착이 같아요)' : '')}
          </b>
          {motion && (
            <>
              <div className="trail">
                {motion.route.map((id, i) => (
                  <span key={id} className={i === motion.index ? 'current' : ''}>
                    {!!i && <ArrowRight size={15} />}
                    {name(id)}
                  </span>
                ))}
              </div>
              <small>
                연결 수가 가장 적은 경로 하나를 골라요. 같으면 목록에서 앞선 연결을 따라가요.
              </small>
            </>
          )}
          <button aria-label="재생 상태 닫기" onClick={stop}>
            <X size={17} />
          </button>
        </div>
      )}
      <main onPointerDown={() => mobile(false)}>
        {mode !== 'diagram' ? (
          <Town key={mode} marine={mode === 'harbor'} {...props} />
        ) : (
          <Diagram {...props} />
        )}
        <nav className="modes floating">
          <button
            aria-pressed={mode === 'harbor'}
            title={lost ? '3D 항구 다시 보기' : '3D 항구'}
            onClick={() => switchMode('harbor')}
          >
            항구
          </button>
          <button
            aria-pressed={mode === 'town'}
            title={lost ? '3D 마을 다시 보기' : '3D 마을'}
            onClick={() => switchMode('town')}
          >
            마을
          </button>
          <button aria-pressed={mode === 'diagram'} onClick={() => switchMode('diagram')}>
            구조도
          </button>
        </nav>
        {details && !menu && (
          <button className="mobile-back floating" onClick={leaveInspection}>
            <ArrowLeft />
            전체 설계로 돌아가기
          </button>
        )}
        <div className="history">
          <button
            title="실행 취소"
            aria-label="실행 취소"
            disabled={!past.current.length}
            onClick={() => history(false)}
          >
            <Undo2 />
          </button>
          <button
            title="다시 실행"
            aria-label="다시 실행"
            disabled={!future.current.length}
            onClick={() => history(true)}
          >
            <Redo2 />
          </button>
        </div>
        {lost && <span className="fallback">3D를 표시할 수 없어 구조도로 열었어요.</span>}
        {(source || notice) && (
          <div role="status" className="notice floating">
            {source ? (
              <>
                <MousePointer2 />‘{name(source)}’에서 연결할 서비스를 선택하세요.
              </>
            ) : (
              notice
            )}
            <button aria-label="안내 닫기" onClick={close}>
              <X size={18} />
            </button>
          </div>
        )}
        {!p.nodes.length && (
          <div className="empty floating">
            <h2>첫 서비스를 추가하세요</h2>
            <p>설계 코드를 붙여 넣어도 돼요.</p>
            <button className="primary" onClick={() => open({ tool: 'create' })}>
              <Plus />
              서비스 추가
            </button>
            <button onClick={() => open({ tool: 'restore' })}>
              <BookOpen />
              온라인 서점 예시 열기
            </button>
          </div>
        )}
        <div className="play floating">
          <button disabled={!p.nodes.length} className="primary" onClick={play}>
            {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
            <span>{playing ? '재생 중지' : '요청 보내기'}</span>
          </button>
          <i />
          <label>
            <span>시작</span>
            <Choice
              p={p}
              label="시작"
              id={from}
              onChange={(s) => {
                stop()
                setFrom(s)
              }}
            />
          </label>
          <ArrowRight />
          <label>
            <span>도착</span>
            <Choice
              p={p}
              label="도착"
              id={to}
              onChange={(s) => {
                stop()
                setTo(s)
              }}
            />
          </label>
        </div>
        <div className="camera">
          <button aria-label="축소" title="축소" onClick={() => camera.current('zoomOut')}>
            <Minus />
          </button>
          <button aria-label="확대" title="확대" onClick={() => camera.current('zoomIn')}>
            <Plus />
          </button>
          <button aria-label="전체 맞춤" title="전체 맞춤" onClick={() => camera.current('fit')}>
            <Maximize />
          </button>
        </div>
      </main>
      {popup && get(selected) && (
        <Popup
          {...popup}
          node={get(selected)!}
          open={open}
          inspect={() => {
            close()
            stop()
            highlightRoad('')
            inspect(selected)
          }}
          connect={() => {
            inspect('')
            highlightRoad('')
            stop()
            pop(undefined)
            connect(selected)
          }}
        />
      )}
      {editor && (
        <Dialog key={editor.tool} editor={editor} p={p} open={open} close={close} apply={apply} />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

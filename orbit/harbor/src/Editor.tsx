import { useState, useRef, useLayoutEffect, ReactNode } from 'react'
import {
  ChevronDown,
  ArrowRight,
  ArrowLeft,
  Waypoints,
  Plus,
  CodeXml,
  X,
  Trash2,
  RotateCcw,
  Pencil,
  CornerDownRight,
  BookOpen,
} from 'lucide-react'
import {
  Project,
  Connections,
  types,
  Kind,
  Service,
  Edge,
  blank,
  example,
  removeNode,
  parseCode,
  printCode,
  validate,
  keyOf,
} from './model'
import { Badge } from './Views'

export function Choice({
  p,
  id,
  onChange,
  label,
}: {
  p: Project
  id: string
  onChange: (id: string) => void
  label: string
}) {
  return (
    <span className="choice">
      <select
        aria-label={label}
        disabled={!p.nodes.length}
        value={id}
        onChange={(e) => onChange(e.currentTarget.value)}
      >
        {!p.nodes.length && <option value="">없음</option>}
        {p.nodes.map((n) => (
          <option key={n.id} value={n.id}>
            {n.name}
          </option>
        ))}
      </select>
      <ChevronDown size={18} />
    </span>
  )
}
export type Tool = 'create' | 'service' | 'edge' | 'code' | 'title' | 'new' | 'delete' | 'restore'
export type Editor = { tool: Tool; id?: string; edge?: Edge }
type SidebarProps = {
  p: Project
  selected: string
  focus: string
  open: (editor: Editor) => void
  select: (id: string, x: number, y: number) => void
}
export function Sidebar({ p, selected, focus, open, select }: SidebarProps) {
  const name = (id: string) => p.nodes.find((n) => n.id === id)?.name
  return (
    <>
      <div className="scroll">
        <section>
          <div className="sectionTitle">
            <h2>
              서비스 <span>{p.nodes.length}</span>
            </h2>
            <button className="outline" onClick={() => open({ tool: 'create' })}>
              <Plus />
              추가
            </button>
          </div>
          {p.nodes.map((n) => (
            <div className={'service ' + (selected === n.id ? 'selected' : '')} key={n.id}>
              <button
                title={n.name}
                onClick={(e) =>
                  select(
                    n.id,
                    e.currentTarget.getBoundingClientRect().right,
                    e.currentTarget.getBoundingClientRect().top,
                  )
                }
              >
                <Badge type={n.type} />
                <b>{n.name}</b>
                <small>{types[n.type]}</small>
              </button>
              <button
                className="edit"
                aria-label={n.name + ' 편집'}
                onClick={() => open({ tool: 'service', id: n.id })}
              >
                <Pencil size={17} />
              </button>
            </div>
          ))}
          {!p.nodes.length && <p>서비스를 추가하면 마을에 건물이 생겨요.</p>}
        </section>
        <section>
          <div className="sectionTitle">
            <h2>연결</h2>
            <button
              className="outline"
              disabled={!p.nodes.length}
              onClick={() => open({ tool: 'edge', id: selected })}
            >
              <Plus />
              연결 추가
            </button>
          </div>
          {p.edges.map((e) => (
            <button
              key={keyOf(e)}
              className={'edge ' + (focus === keyOf(e) ? 'selected' : '')}
              title={name(e.from) + ' → ' + name(e.to)}
              onClick={() => open({ tool: 'edge', edge: e })}
            >
              <ArrowRight />
              <b>{name(e.from)}</b>
              <ArrowRight />
              <b>{name(e.to)}</b>
            </button>
          ))}
          {!p.edges.length && <p>보내는 서비스와 받는 서비스를 연결하세요.</p>}
        </section>
      </div>
      <button className="code" onClick={() => open({ tool: 'code' })}>
        <CodeXml />
        설계 코드
      </button>
    </>
  )
}
type ConnectionProps = SidebarProps & {
  details: Connections
  exit: () => void
  highlight: (key: string) => void
}

export function ConnectionSidebar({
  p,
  details,
  exit,
  open,
  highlight,
  focus,
  select,
}: ConnectionProps) {
  const { center, view, incoming, outgoing, loop } = details
  const name = (id: string) => view.nodes.find((n) => n.id === id)!.name
  function group(title: string, edges: Edge[], direction: string) {
    return (
      <section data-direction={direction}>
        <div className="sectionTitle">
          <h2>
            {title} <span>{edges.length}</span>
          </h2>
        </div>
        {edges.map((e) => {
          const key = keyOf(e)
          const label = name(e.from) + ' → ' + name(e.to)
          return (
            <button
              key={key}
              data-edge={key}
              title={label}
              aria-label={label}
              className={'edge dependency ' + (focus === key ? 'selected' : '')}
              onPointerEnter={() => highlight(key)}
              onPointerLeave={() => highlight('')}
              onFocus={() => highlight(key)}
              onBlur={() => highlight('')}
              onClick={() => open({ tool: 'edge', edge: e })}
            >
              <span className={e.from === center.id ? 'anchor' : ''}>{name(e.from)}</span>
              <ArrowRight size={19} />
              <span className={e.to === center.id ? 'anchor' : ''}>{name(e.to)}</span>
            </button>
          )
        })}
        {!edges.length && <p>없음</p>}
      </section>
    )
  }
  return (
    <>
      <button className="back-to-project" onClick={exit}>
        <ArrowLeft />
        전체 설계로 돌아가기
      </button>
      <div className="scroll inspection">
        <section className="inspected">
          <h2>연결 살펴보기</h2>
          <p role="status">
            전체 서비스 {p.nodes.length}개 중 {view.nodes.length}개 표시 중
          </p>
          <button
            className="center-service"
            title={center.name}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              select(center.id, rect.right, rect.top)
            }}
          >
            <Badge type={center.type} />
            <span>
              <strong>{center.name}</strong>
              <small>{types[center.type]}</small>
            </span>
          </button>
        </section>
        {view.edges.length === 0 ? (
          <p className="no-direct">이 서비스에는 직접 연결된 서비스가 없어요.</p>
        ) : (
          <>
            {group('들어옴', incoming, 'in')}
            {group('나감', outgoing, 'out')}
            {loop && group('자기 연결', [loop], 'self')}
          </>
        )}
      </div>
      <div className="inspect-actions">
        <button className="outline" onClick={() => open({ tool: 'create' })}>
          <Plus />
          추가
        </button>
        <button className="outline" onClick={() => open({ tool: 'edge', id: center.id })}>
          <Plus />
          연결 추가
        </button>
      </div>
      <button className="code" onClick={() => open({ tool: 'code' })}>
        <CodeXml />
        설계 코드
      </button>
    </>
  )
}
export function Popup({
  node,
  x,
  y,
  open,
  connect,
  inspect,
}: {
  node: Service
  x: number
  y: number
  open: SidebarProps['open']
  connect: () => void
  inspect: () => void
}) {
  const left = Math.min(window.innerWidth - 234, Math.max(12, x + 13)),
    top = Math.max(8, Math.min(window.innerHeight - 239, y + 12))
  return (
    <div className="popup" style={{ left, top }} role="group" aria-label="서비스 작업">
      <strong>{node.name}</strong>
      <button onClick={inspect}>
        <Waypoints />
        연결 살펴보기
      </button>
      <button onClick={connect}>
        <CornerDownRight />
        여기서 연결
      </button>
      <button onClick={() => open({ tool: 'service', id: node.id })}>
        <Pencil />
        서비스 편집
      </button>
      <button className="danger" onClick={() => open({ tool: 'delete', id: node.id })}>
        <Trash2 />
        삭제
      </button>
    </div>
  )
}
const headings: Record<Tool, string> = {
  create: '서비스 추가',
  service: '서비스 편집',
  edge: '연결 추가',
  code: '설계 코드',
  title: '설계 이름',
  new: '새 설계',
  delete: '서비스 삭제',
  restore: '온라인 서점 예시로 돌아갈까요?',
}
const verbs: Record<Tool, string> = {
  create: '추가',
  service: '저장',
  edge: '연결',
  code: '설계에 적용',
  title: '저장',
  new: '빈 설계 만들기',
  delete: '삭제',
  restore: '예시 열기',
}
type DialogProps = {
  editor: Editor
  p: Project
  open: SidebarProps['open']
  close: () => void
  apply: (p: Project, sel?: string, fresh?: boolean) => void
}
export function Dialog({ editor, p, open, close, apply }: DialogProps) {
  const { tool, edge, id } = editor
  const node = p.nodes.find((n) => n.id === id)
  const [name, setName] = useState(
    tool === 'title' ? p.title : tool === 'new' ? blank.title : (node?.name ?? ''),
  )
  const [kind, setKind] = useState<Kind>(node?.type || 'api')
  const [from, setFrom] = useState(edge?.from || id || p.nodes[0]?.id)
  const [to, setTo] = useState(edge?.to || p.nodes.find((n) => n.id !== from)?.id || from)
  const [code, setCode] = useState(() => printCode(p)),
    [error, setError] = useState('')
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector('input')?.select()
    return () => el.close()
  }, [])
  const editing = tool === 'edge' && !!edge
  function submit() {
    try {
      const title = name.trim()
      if (tool === 'create' || tool === 'service') {
        let uid = node?.id ?? kind
        if (!node) for (let i = 2; p.nodes.some((n) => n.id === uid); i++) uid = kind + i
        const next: Service = { id: uid, name: title, type: kind }
        apply(
          validate({
            ...p,
            nodes: node ? p.nodes.map((n) => (n === node ? next : n)) : [...p.nodes, next],
          }),
          uid,
        )
      } else if (tool === 'edge') {
        const next = { from, to }
        apply(
          validate({
            ...p,
            edges: edge ? p.edges.map((e) => (e === edge ? next : e)) : [...p.edges, next],
          }),
          from,
        )
      } else if (tool === 'delete') apply(removeNode(p, id!))
      else if (tool === 'code') apply(parseCode(code, p.title))
      else if (tool === 'new') apply(validate({ ...blank, title }), '', true)
      else if (tool === 'restore') apply(example, 'order', true)
      else apply(validate({ ...p, title }))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const input = (label: string, limit: number) => (
    <label>
      {label}
      <input
        maxLength={limit}
        autoComplete="off"
        value={name}
        placeholder={tool === 'create' ? '예) 결제 API' : '설계 이름'}
        onChange={(e) => setName(e.currentTarget.value)}
      />
    </label>
  )
  let content: ReactNode, extra: ReactNode
  switch (tool) {
    case 'create':
    case 'service':
      content = (
        <>
          {input('서비스 이름', 28)}
          <label>유형</label>
          <div className="kinds">
            {(Object.keys(types) as Kind[]).map((t) => (
              <button type="button" aria-pressed={t === kind} key={t} onClick={() => setKind(t)}>
                <Badge type={t} />
                {types[t]}
              </button>
            ))}
          </div>
        </>
      )
      if (node)
        extra = (
          <button type="button" className="danger" onClick={() => open({ tool: 'delete', id })}>
            <Trash2 />
            삭제
          </button>
        )
      break
    case 'edge':
      content = (
        <>
          <label>
            보내는 서비스
            <Choice p={p} label="보내는 서비스" id={from} onChange={setFrom} />
          </label>
          <label>
            받는 서비스
            <Choice p={p} label="받는 서비스" id={to} onChange={setTo} />
          </label>
          <p>
            {from === to
              ? '같은 서비스를 선택하면 자기 자신으로 돌아오는 길이 생겨요.'
              : '요청은 화살표가 가리키는 쪽으로 이동해요.'}
          </p>
        </>
      )
      if (edge)
        extra = (
          <button
            type="button"
            className="danger"
            onClick={() => apply({ ...p, edges: p.edges.filter((e) => e !== edge) })}
          >
            <Trash2 />
            연결 삭제
          </button>
        )
      break
    case 'delete': {
      const count = p.edges.filter((e) => e.from === id || e.to === id).length
      content = (
        <p>
          ‘{node?.name}’{count ? ' 서비스와 연결 ' + count + '개를' : ' 서비스를'} 삭제할까요? 실행
          취소로 되돌릴 수 있어요.
        </p>
      )
      break
    }
    case 'code':
      content = (
        <>
          <p>
            한 줄에 하나씩 <code>A: web "웹"</code>처럼 서비스를 쓰거나 <code>A -&gt; B -&gt; C</code>
            처럼 연결하세요. 유형을 선언하지 않은 ID는 API 서비스로 추가해요.
          </p>
          <p className="syntax">유형　{Object.keys(types).join(' · ')}</p>
          <textarea
            spellCheck={false}
            aria-label="설계 코드 입력"
            value={code}
            onChange={(e) => {
              setError('')
              setCode(e.currentTarget.value)
            }}
          />
          <div className="samples">
            <button
              type="button"
              onClick={() => {
                setCode(printCode(example))
                setError('')
              }}
            >
              <BookOpen />
              예제 넣기
            </button>
            <button
              type="button"
              onClick={() => {
                setCode(printCode(p))
                setError('')
              }}
            >
              <RotateCcw />
              현재 설계로 복원
            </button>
          </div>
          {!code.split('\n').some((l) => l.trim() && !l.trim().startsWith('#')) && (
            <p>적용하면 서비스와 연결을 모두 지워요.</p>
          )}
        </>
      )
      break
    case 'new':
    case 'title':
      content = (
        <>
          {input('설계 이름', 48)}
          {tool === 'new' && (
            <p>현재 설계는 실행 취소로 되돌릴 수 있어요. 파일로 보관하려면 먼저 내보내세요.</p>
          )}
          <button className="example" type="button" onClick={() => open({ tool: 'restore' })}>
            <BookOpen />
            온라인 서점 예시 열기
          </button>
        </>
      )
      break
    case 'restore':
      content = <p>현재 설계를 온라인 서점 예시로 바꿔요. 실행 취소로 되돌릴 수 있어요.</p>
  }
  return (
    <dialog
      ref={ref}
      className={tool === 'code' ? 'wide' : ''}
      aria-labelledby="heading"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="dialogTitle">
          <h2 id="heading">{editing ? '연결 편집' : headings[tool]}</h2>
          <button aria-label="닫기" type="button" onClick={close}>
            <X />
          </button>
        </div>
        {content}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <footer>
          {extra}
          <button type="button" onClick={close}>
            취소
          </button>
          <button className={tool === 'delete' ? 'primary remove' : 'primary'}>
            {editing ? '저장' : verbs[tool]}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

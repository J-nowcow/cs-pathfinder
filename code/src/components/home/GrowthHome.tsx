'use client'

import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { AnswerText } from './LocalHomeAnswer'
import { AppliedStudyDialog } from './AppliedStudyDialog'
import { deviceStudyModelName } from './home-dialog-context'
import { lessonForQuestion, lessonIds, lessons, type LessonId } from './growth-lessons'
import { listQuestionStars, questionDraftEvent, questionStarsHref, saveQuestionExercise, stageQuestionDraft, watchQuestionStars, type QuestionStar } from './question-stars'
import { LatestReviewLink } from './SavedExperiments'
import { SqlPracticeDialog } from './sql/SqlPractice'
import { exampleForQuestion } from './sql/examples'

const artPath = '/starskein-growth/'

type GrowthModal = { view: 'explain' | 'draw' | 'exercise' | 'saved'; step?: 0 | 1 | 2; fromAnswer?: LessonId }
type SavedState = { kind: 'loading' | 'failed' } | { kind: 'ready'; star?: QuestionStar }

export type GrowthPractice = { open: (lesson: LessonId, trigger: HTMLButtonElement) => void }

export function GrowthBanner({ children, resume }: { children: ReactNode; resume?: { lesson: LessonId; level: 2 | 3 } }) {
  const lesson = resume && lessons[resume.lesson]
  return <div className="sk-growth-banner">
    <img src={artPath + 'starskein-banner.webp'} alt="" width={2172} height={724} fetchPriority="high" />
    <div className="sk-growth-pitch">
      <h1 id="sk-title">{lesson
        ? <>지난번에 배운 <em>{lesson.name}</em>{resume.level === 2 ? (resume.lesson === 'stack' ? '으로' : '로') : ' 복습'}<br />{' '}{lesson.revisit[resume.level - 2]}</>
        : <>궁금해서 물어본 것들이,<br />{' '}어느새 <em>내 실력</em>이 되는 곳</>}</h1>
      <p>{lesson
        ? <>담아 둔 질문에서 배운 원리를 다시 써 봐요.<br />궁금한 점이 생기면 새로 물어보세요.</>
        : <>궁금한 개발 개념을 쉽게 풀어 드려요.<br />별에 담은 질문은 다시 열어 이어서 배울 수 있어요.</>}</p>
      {children}
    </div>
  </div>
}

export function useGrowthStar() {
  const [saved, setSaved] = useState<SavedState>({ kind: 'loading' })
  useEffect(() => {
    let active = true
    let generation = 0
    const refresh = async () => {
      const current = ++generation
      try {
        const requestedKey = /^#growth\/([a-f0-9]{64})$/.exec(location.hash)?.[1]
        const stars = await listQuestionStars()
        const star = stars.find(entry => entry.key === requestedKey) ?? stars[0]
        if (active && generation === current) setSaved({ kind: 'ready', star })
      } catch {
        if (active && generation === current) setSaved({ kind: 'failed' })
      }
    }
    const unwatch = watchQuestionStars(refresh)
    window.addEventListener('hashchange', refresh)
    void refresh()
    return () => {
      active = false
      unwatch()
      window.removeEventListener('hashchange', refresh)
    }
  }, [])
  return saved
}

function Artwork({ id, className = '', alt }: { id: string; className?: string; alt: string }) {
  return <img className={className} src={artPath + id + '.svg'} width={368} height={155} alt={alt} />
}

function Constellation({ lesson, level }: { lesson: LessonId; level: number }) {
  const concepts = lessons[lesson].concepts
  const points = [[67, 95], [181, 48], [299, 88]]
  const colors = ['#7050d5', '#a36204', '#087c70']
  const glows = ['#d5c9ff', '#ffe4a0', '#b7ebe1']
  return <svg viewBox="0 0 368 155" role="img" aria-label={`${concepts.join(' → ')}. 별 ${level}개 연결`}>
    {Array.from({ length: 37 }, (_, i) =>
      <circle key={i} cx={(i * 83 + 11) % 359} cy={(i * 53 + 8) % 145} r={i % 4 ? 1 : 1.6} fill="#aa99dd" opacity=".55" />)}
    <path d="M10 80 29 62 57 76 93 30 137 38M218 18 224 44 246 60 298 37 336 55 359 31M136 110 159 132 206 113 251 117 266 136"
      fill="none" stroke="#c8bfef" strokeDasharray="3 4" />
    <path d="M67 95 181 48" fill="none" stroke="#9786db" strokeWidth="1.8" strokeDasharray={level < 2 ? '4 5' : undefined} />
    <path d="M181 48 299 88" fill="none" stroke="#9786db" strokeWidth="1.8" strokeDasharray={level < 3 ? '4 5' : undefined} />
    {points.map(([x, y], i) => <g key={concepts[i]} transform={`translate(${x} ${y})`}>
      <circle r={i === 1 ? 25 : 21} stroke={colors[i]} strokeOpacity=".35" fill={glows[i]} fillOpacity={level > i ? '.7' : '.25'}
        strokeDasharray={level > i ? undefined : '3 3'} />
      <path d="M0-18Q3-3 18 0Q3 3 0 18Q-3 3-18 0Q-3-3 0-18Z"
        fill={level > i ? colors[i] : '#fafaff'} stroke={level > i ? '#fff' : colors[i]} strokeWidth="1.4" />
      <path d="M0-15Q3-3 15 0H0V15Q-3 3-15 0H0Z" fill={glows[i]} />
      <text x="0" y="38" textAnchor="middle" fill="#372e64" fontSize="13.5" fontWeight="700">{concepts[i]}</text>
    </g>)}
  </svg>
}

const iconPaths = {
  question: <><path d="M20.5 14a5 5 0 0 1-5 5h-6l-5 3v-5Q2 15.6 2 12V9a5.5 5.5 0 0 1 5.5-5.5H15A5.5 5.5 0 0 1 20.5 9Z" />
    <path d="M9.2 9a2.2 2.2 0 1 1 3.6 1.7q-1.2.6-1.2 1.7m0 2.4h.01" /></>,
  application: <path d="m4 15 12-12q1.8-1.8 4 0t0 4L8 19l-6 2Zm10-10 5 4M3.8 15.1 8 19m5 1.5h8" />,
  stars: <><path d="m4 17 5-9 7 7 5-11" /><circle cx="4" cy="17" r="2.6" /><circle cx="9" cy="8" r="2.6" />
    <circle cx="16" cy="15" r="2.6" /><path d="M18 4h5M21 1v6" /></>,
  undo: <path d="m8 4-5 5 5 5M3 9h12a5 5 0 0 1 0 10h-4" />,
  redo: <path d="m16 4 5 5-5 5m5-5H9a5 5 0 0 0 0 10h4" />,
}

function GrowthIcon({ icon }: { icon: keyof typeof iconPaths }) {
  return <svg className="sk-growth-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{iconPaths[icon]}</svg>
}

function Drawing({ id }: { id: LessonId }) {
  const [stage, setStage] = useState(id === 'stack' ? 3 : 1)
  const lesson = lessons[id]
  return <>
    <div className="sk-growth-art sk-growth-mint">
      <Artwork id={id === 'stack' ? `canvas-${stage}` : `${id}-apply-${stage + 2}`} alt="" />
      <div className="sk-draw-actions">
        {id === 'stack' ? <>
          <button type="button" aria-disabled={stage === 0} onClick={() => setStage(old => Math.max(0, old - 1))}>
            <GrowthIcon icon="undo" /> 실행 취소
          </button>
          {stage < 3 && <button type="button" aria-label="다시 실행" onClick={event => {
            const undo = event.currentTarget.previousElementSibling
            if (stage === 2 && undo instanceof HTMLElement) undo.focus()
            setStage(old => Math.min(3, old + 1))
          }}><GrowthIcon icon="redo" /></button>}
        </> : <button type="button" aria-pressed={stage === 0} onClick={() => setStage(value => 1 - value)}>
          <span aria-hidden="true">↻</span> {stage === 0 ? '처음으로' : id === 'delay' ? '잠깐 기다리기' : '캐시 써 보기'}
        </button>}
      </div>
    </div>
    <p aria-live="polite">{lesson.states[stage]}</p>
  </>
}

function Button({ children, onClick, primary = false }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return <button type="button" className={primary ? 'sk-growth-primary' : 'sk-growth-link'} onClick={onClick}>{children}</button>
}

function Arrow() { return <span aria-hidden="true"> →</span> }

export function GrowthHome({ saved, practiceRef }: { saved: SavedState; practiceRef?: Ref<GrowthPractice> }) {
  const [example, setExample] = useState<LessonId>()
  const [modal, setModal] = useState<GrowthModal>()
  const [selected, setSelected] = useState<number>()
  const [hint, setHint] = useState(false)
  const [solution, setSolution] = useState(false)
  const [writing, setWriting] = useState(false)
  const [notice, setNotice] = useState('')
  const [sampleLevel, setSampleLevel] = useState(2)
  const [inlineAnswer, setInlineAnswer] = useState<number>()
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const flowHeading = useRef<HTMLHeadingElement>(null)
  const openedStar = useRef<string | undefined>(undefined)
  const id = useId()
  const latest = saved.kind === 'ready' ? saved.star : undefined
  const star = example ? undefined : latest
  const match = star && lessonForQuestion(star.question)
  const sql = star && exampleForQuestion(star.question, star.answer)
  const topic = example ?? match ?? 'stack'
  const lesson = lessons[topic]
  const progress = star?.exercise
  const level = star ? (progress?.version === 1 && progress.lesson === topic && (progress.level === 2 || progress.level === 3) ? progress.level : 1) : sampleLevel
  const modalTopic = modal?.fromAnswer ?? topic
  const modalLesson = lessons[modalTopic]
  const exercise = modal?.view === 'exercise' ? modalLesson.exercises[modal.step ?? 0] : undefined
  const solved = Boolean(exercise && selected === exercise.correct)
  const nextStep = level >= 3 ? 2 : level === 2 ? 1 : 0
  const inlineExercise = lesson.exercises[1]
  const inlineWorked = level === 3 && inlineAnswer === inlineExercise.correct

  useLayoutEffect(() => {
    if (modal && dialog.current) {
      if (!dialog.current.open) dialog.current.showModal()
      heading.current?.focus({ preventScroll: true })
      dialog.current.scrollTop = 0
    }
  }, [modal])

  useEffect(() => {
    setInlineAnswer(undefined)
    setNotice('')
    if (dialog.current?.open && !modal?.fromAnswer && openedStar.current !== star?.key) dialog.current.close()
  }, [star?.key, topic])

  function open(view: GrowthModal['view'], step?: GrowthModal['step']) {
    if (!dialog.current?.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      openedStar.current = star?.key
    }
    setSelected(undefined)
    setHint(false)
    setSolution(false)
    setNotice('')
    setModal({ view, step, fromAnswer: dialog.current?.open ? modal?.fromAnswer : undefined })
  }

  useImperativeHandle(practiceRef, () => ({
    open(lesson, trigger) {
      opener.current = trigger
      setSelected(undefined)
      setHint(false)
      setSolution(false)
      setNotice('')
      setModal({ view: 'draw', fromAnswer: lesson })
    },
  }))

  function ask(question: string) {
    dialog.current?.close()
    opener.current = null
    stageQuestionDraft(question)
    window.dispatchEvent(new Event(questionDraftEvent))
    document.getElementById('ask-a-question')?.scrollIntoView({ block: 'center' })
  }

  function switchExample() {
    setExample(lessonIds[(lessonIds.indexOf(topic) + 1) % lessonIds.length])
    setSampleLevel(2)
    setInlineAnswer(undefined)
  }

  async function connect(connectedLevel: 2 | 3) {
    if (writing) return
    if (!star || !match) {
      setSampleLevel(old => Math.max(old, connectedLevel))
      setNotice('예시 별을 연결했어요.')
      return
    }
    setWriting(true)
    try {
      const upToDate = await saveQuestionExercise(star.key, match, connectedLevel)
      setNotice(upToDate ? '내 별자리에 연결했어요.' : '담아 둔 문답을 찾지 못했어요.')
    } catch {
      setNotice('별을 연결하지 못했어요. 다시 시도해 주세요.')
    } finally { setWriting(false) }
  }

  const savedTitle = star?.title || star?.question
  const dialogTitle = modal?.view === 'saved' ? savedTitle : modal?.view === 'draw' ? modalLesson.application
    : exercise?.question ?? lesson.question

  return <><section className="sk-growth-flow" id="growth" tabIndex={-1} aria-labelledby="sk-growth-title">
    <div className="sk-growth-top">
      <div>
        <h2 ref={flowHeading} id="sk-growth-title" tabIndex={-1}>{star ? '지난 질문에서 이어서 배워요' : '별타래로 이렇게 배워요'}</h2>
        {saved.kind !== 'loading' && <span>{star ? '내가 담은 질문' : '예시'}</span>}
      </div>
      {saved.kind !== 'loading' && <div className="sk-growth-switch">
        {example && latest && <Button onClick={() => setExample(undefined)}>내 질문으로 돌아가기</Button>}
        <Button onClick={switchExample}><span aria-hidden="true">⟳</span> 다른 예시 보기</Button>
      </div>}
    </div>
    {saved.kind === 'loading' && <p role="status">담은 질문을 읽고 있어요.</p>}
    {saved.kind === 'failed' && <p role="status">담은 질문을 읽지 못했어요.</p>}
    {!star && !example && <div className="sk-growth-recent"><LatestReviewLink includeUnreviewable /></div>}
    {saved.kind !== 'loading' && (star ? <div className="sk-growth-return">
      <article className="sk-growth-memory">
        <div className="sk-growth-label"><GrowthIcon icon={level === 3 ? 'stars' : 'question'} /> {level === 3 ? '새 상황까지 연결했어요' : level === 2 ? '지난 질문 · 직접 써 봄' : '지난 질문'}</div>
        <h3>{savedTitle}</h3>
        <p>{star.title ? star.question : match ? lesson.summary : '담아 둔 답과 출처를 다시 볼 수 있어요.'}</p>
        {match && <div className="sk-growth-art"><Constellation lesson={match} level={level} /></div>}
        <div className="sk-growth-memory-actions">
          <Button onClick={() => open('saved')}>설명 다시 보기<Arrow /></Button>
          <a href={questionStarsHref}>내 별자리 열기 <span aria-hidden="true">✦</span></a>
        </div>
      </article>
      <article className="sk-growth-memory sk-growth-think">
        <div className="sk-growth-label"><GrowthIcon icon="application" /> {star.application || level === 3 ? '복습' : match ? '오늘의 질문' : '질문 이어가기'}</div>
        <h3>{match ? (inlineWorked ? inlineExercise : lesson.exercises[nextStep]).question : star.application ? '담은 응용 문제 다시 풀기' : sql ? 'SQLite로 다시 확인하기' : '더 궁금한 점이 있나요?'}</h3>
        {match && (level === 2 || inlineWorked) ? <>
          <div className="sk-growth-inline-choices" role="group" aria-label="답 고르기">
            {inlineExercise.choices.map((choice, i) => <button key={choice} type="button" aria-pressed={inlineAnswer === i} onClick={() => {
              setInlineAnswer(i)
              setNotice('')
            }}>{match === 'stack' && <span className={i === 0 ? 'sk-tile-cloud' : 'sk-tile-sun'} aria-hidden="true" />}{choice}</button>)}
          </div>
          <p aria-live="polite">{inlineAnswer === undefined ? '답을 하나 골라 보세요.' : inlineAnswer === inlineExercise.correct ? inlineExercise.explanation : '힌트를 보고 다시 골라 보세요.'}</p>
          <div className="sk-growth-memory-actions">
            {inlineAnswer === inlineExercise.correct && <button type="button" className="sk-growth-primary"
              aria-disabled={writing} onClick={() => inlineWorked ? open('exercise', 2) : void connect(3)}>
              {inlineWorked ? '복습하기' : '내 별자리에 담기 ☆'}
            </button>}
            <Button onClick={() => open('exercise', 1)}>힌트와 풀이<Arrow /></Button>
            <Button onClick={() => open('draw')}>그림 다시 보기<Arrow /></Button>
          </div>
        </> : <div className="sk-growth-memory-actions">
          {match ? <Button primary onClick={() => open('exercise', nextStep)}>{level >= 3 ? '복습하기' : '이어서 풀기'}<Arrow /></Button>
            : star.application ? <AppliedStudyDialog key={star.key} star={star} />
              : sql ? <SqlPracticeDialog key={star.key} initial={sql} />
              : <Button primary onClick={() => ask(star.question)}>질문 다시 불러오기<Arrow /></Button>}
          <a href="/learn/progress">복습·학습 기록</a>
        </div>}
        <p role="status">{!modal && notice}</p>
      </article>
    </div> : <div className="sk-growth-grid">
      <article>
        <div className="sk-growth-label"><GrowthIcon icon="question" /> 어제의 질문</div>
        <h3>{lesson.question}</h3>
        <div className="sk-growth-art"><Artwork id={topic + '-intro'} alt={topic === 'stack' ? '책을 쌓은 그림이에요. 책은 보라색, 노란색, 초록색이에요. 맨 위부터 꺼내요.' : ''} /></div>
        <p>{lesson.summary}</p>
        <Button onClick={() => open('explain')}>{lesson.name} 더 알아보기<Arrow /></Button>
      </article>
      <article>
        <div className="sk-growth-label"><GrowthIcon icon="application" /> 오늘의 응용</div>
        <h3>{lesson.application}</h3>
        <Drawing key={topic} id={topic} />
        <Button onClick={() => open('exercise', 0)}>직접 풀어 보기<Arrow /></Button>
      </article>
      <article>
        <div className="sk-growth-label"><GrowthIcon icon="stars" /> 내 별자리</div>
        <h3>{lesson.next}</h3>
        <div className="sk-growth-art"><Constellation lesson={topic} level={level} /></div>
        <p>{lesson.exercises[1].hint} 새 상황에 써 보면서 개념을 연결해요.</p>
        <Button onClick={() => open('exercise', level === 3 ? 2 : 1)}>{level === 3 ? '복습하기' : '이어서 배우기'}<Arrow /></Button>
      </article>
    </div>)}

  </section>
    <dialog ref={dialog} className="sk-growth-dialog" aria-labelledby={id} onCancel={event => {
      if (writing) event.preventDefault()
    }} onClose={() => {
      setModal(undefined)
      const trigger = opener.current
      if (!trigger) return
      if (trigger.isConnected && trigger.getClientRects().length) {
        trigger.focus({ preventScroll: true })
        return
      }
      const draft = modal?.fromAnswer && document.getElementById('ask-a-question')
      if (draft && draft.getClientRects().length) draft.focus({ preventScroll: true })
      else flowHeading.current?.focus({ preventScroll: true })
    }}>
      {modal && <>
        <div className="sk-growth-dialog-top">
          <span>{modal.view === 'saved' ? '내가 담은 질문' : modal.view === 'explain' ? '어제의 질문' : modal.view === 'draw' ? '오늘의 응용' : modal.step === 2 ? '복습' : '새 상황에 써 보기'}</span>
          {modal.fromAnswer
            ? <button type="button" className="sk-growth-link" onClick={() => dialog.current?.close()}>답변으로 돌아가기</button>
            : <button type="button" aria-label="닫기" disabled={writing} onClick={() => dialog.current?.close()}>×</button>}
        </div>
        <h2 id={id} ref={heading} tabIndex={-1}>{dialogTitle}</h2>
        {modal.view === 'explain' && <>
          <p>{lesson.summary}</p>
          <div className="sk-growth-art"><Artwork id={topic + '-intro'} alt="" /></div>
          <p>{lesson.detail}</p>
          <div className="sk-growth-modal-actions">
            <Button primary onClick={() => open('draw')}>직접 바꿔 보기<Arrow /></Button>
            <Button onClick={() => ask(lesson.question)}>이 질문으로 시작하기<Arrow /></Button>
          </div>
        </>}
        {modal.view === 'draw' && <>
          <Drawing key={modalTopic} id={modalTopic} />
          <div className="sk-growth-modal-actions"><Button primary onClick={() => open('exercise', !modal.fromAnswer && star ? nextStep : 0)}>새 상황에 써 보기<Arrow /></Button></div>
        </>}
        {modal.view === 'saved' && star && <>
          {star.title && <p>{star.question}</p>}
          {star.calculation && <><h3>직접 계산한 결과</h3><p>{star.calculation.summary}</p><AnswerText answer={star.calculation.detail} /></>}
          {star.answer && <><h3>{star.fromCatalog ? '별타래 해설' : '기기 AI의 설명'}</h3>
            {star.model && <p>{deviceStudyModelName[star.model]}</p>}
            <AnswerText answer={star.answer} /></>}
          <h3>근거와 참고 자료</h3>
          {star.supplied && <p>질문에 적은 내용을 AI에 건넸어요.</p>}
          {star.sources.length ? <ul>{star.sources.map(source => <li key={source.url}><a href={source.url}>{source.title}</a></li>)}</ul>
            : <p>연결된 참고 자료가 없어요.</p>}
          <div className="sk-growth-modal-actions">
            {match && <Button primary onClick={() => open('exercise', nextStep)}>{level >= 3 ? '복습하기' : '이어서 풀기'}<Arrow /></Button>}
            <Button onClick={() => ask(star.question)}>질문 다시 불러오기<Arrow /></Button>
          </div>
        </>}
        {exercise && <>
          <div className="sk-growth-picks" role="group" aria-label="답 고르기">
            {exercise.choices.map((choice, i) => <button type="button" key={choice} aria-pressed={selected === i} onClick={() => {
              setSelected(i)
              setNotice('')
            }}><span aria-hidden="true">{String.fromCharCode(65 + i)}</span>{choice}</button>)}
          </div>
          <div aria-live="polite" className="sk-growth-feedback">
            {solved && <><strong>맞아요.</strong> {exercise.explanation}</>}
            {!solved && selected !== undefined && <p>다시 생각해 볼까요?</p>}
            {!solved && hint && <p>{exercise.hint}</p>}
            {!solved && solution && <p>{exercise.explanation}</p>}
          </div>
          <div className="sk-growth-modal-actions">
            {!solved && !hint && <Button onClick={() => setHint(true)}>힌트 보기</Button>}
            {!solved && !solution && <Button onClick={() => setSolution(true)}>풀이 보기</Button>}
            {solved && !modal.fromAnswer && modal.step !== 2 && <button type="button" className="sk-growth-primary" disabled={writing}
              onClick={() => void connect(modal.step === 1 ? 3 : 2)}>{star ? '내 별자리에 담기' : '예시 별 연결하기'} ☆</button>}
            {solved && modal.step === 0 && <Button onClick={() => open('exercise', 1)}>다음 문제<Arrow /></Button>}
            {solved && modal.step !== 0 && <Button onClick={() => open('exercise', modal.step)}>한 번 더 풀기<Arrow /></Button>}
            {!star && !modal.fromAnswer && <Button onClick={() => ask(lesson.question)}>이 주제로 질문하기<Arrow /></Button>}
          </div>
          <p role="status">{notice}</p>
        </>}
      </>}
    </dialog>
  </>
}

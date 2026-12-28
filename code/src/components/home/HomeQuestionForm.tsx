'use client'

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { deviceStudyModelName, maxLocalStudyQuestion } from './home-dialog-context'
import { LocalHomeAnswer } from './LocalHomeAnswer'
import { AppliedStudyDialog } from './AppliedStudyDialog'
import { SaveQuestionStar } from './SaveQuestionStar'
import { SqlPracticeDialog } from './sql/SqlPractice'
import { exampleForQuestion } from './sql/examples'
import { lessonForQuestion, lessons, type LessonId } from './growth-lessons'
import { useLocalHomeAnswer } from './useLocalHomeAnswer'
import { takeQuestionDraft, questionDraftEvent, type QuestionSnapshot } from './question-stars'
import { loadHomeQuestionSearch, maxHomeQuestion, type HomeQuestionResults } from './home-question-search'

type SearchState =
  | { kind: 'idle' | 'loading' }
  | { kind: 'failed'; explicit: boolean }
  | { kind: 'done'; question: string; results: HomeQuestionResults; explicit: boolean }

const labels = { experiment: '실험', practice: '연습', reading: '읽을 자료', question: '질문 해설' }
const sourceWindow = { target: '_blank', rel: 'noopener noreferrer', 'aria-describedby': 'sk-material-tab' }

function materialHref(entry: HomeQuestionResults['entries'][number]) {
  return 'path' in entry ? entry.path : `/orbit/learn/${entry.topic}/${entry.question}`
}

export function HomeQuestionForm({ banner, practiceQuestion, openPractice }: {
  banner?: (form: ReactNode) => ReactNode
  practiceQuestion?: string
  openPractice?: (lesson: LessonId, trigger: HTMLButtonElement) => void
} = {}) {
  const ai = useLocalHomeAnswer()
  const [state, setState] = useState<SearchState>({ kind: 'idle' })
  const [draft, setDraft] = useState('')
  const [validation, setValidation] = useState<number | 'blank' | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const send = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const aiHeading = useRef<HTMLHeadingElement>(null)
  const composing = useRef(false)
  const catalog = useRef<ReturnType<typeof loadHomeQuestionSearch> | null>(null)
  const pending = useRef<{ question: string; explicit: boolean } | null>(null)
  const focusResult = useRef<'ai' | 'materials' | 'draft' | false>(false)
  const dialog = ai.current !== null
  const practice = ai.current?.status === 'done' && ai.current.answer.trim() && !ai.current.clarification
    ? lessonForQuestion(ai.current.question) : undefined

  useEffect(() => {
    function readDraft() {
      const question = takeQuestionDraft()
      if (!question) return
      setDraft(question)
      setValidation(null)
      input.current?.focus()
    }
    if (location.hash === '#ask-a-question') readDraft()
    window.addEventListener(questionDraftEvent, readDraft)
    return () => window.removeEventListener(questionDraftEvent, readDraft)
  }, [])

  useEffect(() => {
    if (!ai.checking && input.current?.value && location.hash === '#ask-a-question') input.current.focus()
  }, [ai.checking])

  useLayoutEffect(() => {
    const reason = focusResult.current
    const target = reason === 'ai' ? aiHeading.current : reason === 'draft' ? input.current : heading.current
    if (!reason || !target) return
    focusResult.current = false
    target.focus({ preventScroll: true })
    if (reason === 'draft') {
      window.scrollTo({ top: 0 })
    } else if (reason === 'materials') {
      target.scrollIntoView({ block: 'nearest' })
    } else {
      const { top, bottom } = target.getBoundingClientRect()
      if (top < 72 || bottom > innerHeight * 0.65) target.scrollIntoView({ block: 'start' })
    }
  }, [state, ai.current?.question, dialog])

  function clear() {
    focusResult.current = 'draft'
    pending.current = null
    ai.clear()
    setState({ kind: 'idle' })
    setValidation(null)
    setDraft('')
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (!ai.busy && send.current) event.currentTarget.form?.requestSubmit(send.current)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (composing.current || !input.current) return
    const explicit = (event.nativeEvent as SubmitEvent).submitter?.hasAttribute('data-materials-only') ?? false
    const askAI = ai.enabled && !explicit
    if (askAI && ai.busy) return
    const content = input.current.value.trim() ? input.current.value : explicit && ai.current ? ai.current.question : ''
    const question = content.trim()
    const maximum = ai.enabled ? maxLocalStudyQuestion : maxHomeQuestion
    if (!question || Array.from(content).length > maximum) {
      setValidation(question ? maximum : 'blank')
      input.current.focus()
      return
    }
    setValidation(null)
    const request = { question, explicit: !askAI }
    if (pending.current?.question === question && pending.current.explicit === request.explicit) return
    if (askAI) {
      focusResult.current = 'ai'
      setDraft('')
      void ai.ask(question)
    }
    pending.current = request
    setState({ kind: 'loading' })
    const form = event.currentTarget
    const focusedAtSubmit = document.activeElement
    catalog.current ??= loadHomeQuestionSearch().catch(error => {
      catalog.current = null
      throw error
    })
    let next: SearchState
    try {
      const search = await catalog.current
      next = { kind: 'done', question, results: search(question), explicit: request.explicit }
    } catch {
      next = { kind: 'failed', explicit: request.explicit }
    }
    if (pending.current !== request) return
    pending.current = null
    if (request.explicit && !form.closest('[hidden]')
      && (form.contains(document.activeElement) || document.activeElement === focusedAtSubmit)) {
      focusResult.current = 'materials'
    }
    setState(next)
  }

  function retry() {
    if (ai.current) {
      void ai.ask(ai.current.question, true)
      aiHeading.current?.focus({ preventScroll: true })
    }
  }

  const { explanation: match, entries: results } = state.kind === 'done' ? state.results : { entries: [] }
  const experimentMatches = results.filter(entry => entry.kind === 'experiment')
  const experimentMatch = experimentMatches.length === 1 ? experimentMatches[0] : undefined
  const associatedExperiment = state.kind === 'done' && state.question === ai.current?.question
    ? match?.relatedExperiment ?? (experimentMatch
      ? { path: materialHref(experimentMatch), label: experimentMatch.title } : undefined)
    : undefined
  const featured = new Set<string>()
  if (associatedExperiment) featured.add(associatedExperiment.path)
  if (state.kind === 'done' && !state.explicit) {
    ai.current?.evidence?.sources.forEach(source => featured.add(source.url))
  }
  const explanation = match && !featured.has(match.path) ? match : undefined
  const entries = results.filter(entry => !featured.has(materialHref(entry)))
  const hasMatch = Boolean(explanation || entries.length)
  const materialsVisible = state.kind === 'done' || state.kind === 'failed'

  const catalogQuestion = !dialog && state.kind === 'done' ? state.question : undefined
  const catalogSql = catalogQuestion ? exampleForQuestion(catalogQuestion) : undefined
  const catalogLesson = catalogQuestion && !catalogSql ? lessonForQuestion(catalogQuestion) : undefined
  const catalogStar: QuestionSnapshot | undefined = catalogQuestion && (hasMatch || catalogSql || catalogLesson) ? {
    question: catalogQuestion,
    answer: explanation?.description ?? '',
    sources: [...(explanation ? [{ title: explanation.title, url: explanation.path }] : []),
      ...entries.map(entry => ({ title: entry.title, url: materialHref(entry) }))],
    supplied: false,
    fromCatalog: true,
  } : undefined

  const materials = materialsVisible && (!dialog || hasMatch || state.explicit) && <>
    <h3 ref={heading} id="sk-ask-result-title" tabIndex={-1}>
      {state.kind === 'failed' ? '자료 목록을 열지 못했어요'
        : explanation ? '별타래에서 찾은 풀이' : hasMatch ? '별타래 관련 자료' : '맞는 자료를 찾지 못했어요'}
    </h3>
    {dialog && state.kind === 'done' && state.question !== ai.current?.question && <p>{state.question}</p>}
    {hasMatch && <p className="sk-ai-note" id="sk-material-tab">원문과 실험은 새 탭에서 열려요.</p>}
    {explanation && <div className="sk-ask-answer">
      <p>{explanation.description}</p>
      <a href={explanation.path} {...sourceWindow}>원문 읽기 <span aria-hidden="true">·</span> {explanation.title} <span aria-hidden="true">↗</span></a>
      {explanation.relatedExperiment && !featured.has(explanation.relatedExperiment.path) && <a href={explanation.relatedExperiment.path} {...sourceWindow}>
        {explanation.relatedExperiment.label} <span aria-hidden="true">↗</span>
      </a>}
    </div>}
    {explanation && !!entries.length && <h4>함께 볼 자료</h4>}
    {!!entries.length && <ul className="sk-ask-list">
      {entries.map(entry => {
        const href = materialHref(entry)
        const kind = 'path' in entry && entry.collection ? entry.collection : labels[entry.kind]
        return <li key={href}>
          <span className="sk-ask-source">{kind}</span>
          <a href={href} {...sourceWindow}>{entry.title} <span aria-hidden="true">↗</span></a>
        </li>
      })}
    </ul>}
    {!hasMatch && <p>{state.kind === 'failed' ? '잠시 뒤 같은 질문으로 다시 찾아보세요.' : '표현을 바꾸거나 기술 이름으로 다시 찾아보세요.'}</p>}
    {catalogStar && <div className="sk-ask-next" key={catalogQuestion}>
      {catalogSql && <SqlPracticeDialog initial={catalogSql} label="새 상황에 써 보기"
        back="자료로 돌아가기" />}
      {catalogLesson && openPractice && <button type="button" aria-haspopup="dialog"
        onClick={event => openPractice(catalogLesson, event.currentTarget)}>{lessons[catalogLesson].practiceLabel}</button>}
      <SaveQuestionStar snapshot={catalogStar} />
    </div>}
    {!dialog && <div className="sk-ask-next">
      <button type="button" onClick={() => { input.current?.focus(); input.current?.select() }}>질문 고쳐 쓰기</button>
      {!hasMatch && <a href="/orbit#topics">모든 주제 보기 <span aria-hidden="true">→</span></a>}
    </div>}
  </>

  const form =
    <form className="sk-ask-form" onSubmit={submit} role={ai.enabled ? undefined : 'search'} aria-labelledby="sk-ask-title">
      <h2 id="sk-ask-title"><label htmlFor="ask-a-question">{dialog ? '이어서 묻기' : '무엇이 궁금하세요?'}</label></h2>
      <div className="sk-ask-controls">
        <textarea id="ask-a-question" ref={input} rows={dialog ? 2 : 1} value={draft}
          placeholder={dialog ? '다음으로 궁금한 점을 적어 보세요' : '궁금한 기술이나 질문을 자유롭게 적어 보세요'}
          autoComplete="off" spellCheck={false} disabled={ai.checking}
          aria-describedby={validation ? 'sk-ask-help sk-ask-validation' : 'sk-ask-help'} aria-invalid={Boolean(validation) || undefined}
          onChange={event => { setDraft(event.target.value); setValidation(null) }}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          onKeyDown={onInputKeyDown} />
        <button ref={send} type="submit" disabled={ai.checking} aria-disabled={(ai.enabled ? ai.busy : state.kind === 'loading') || undefined}>
          {ai.enabled ? (dialog ? 'AI에게 묻기' : '질문하기') : '답 찾아보기'} <span aria-hidden="true">{dialog ? '→' : '↑'}</span>
        </button>
      </div>
      <div className="sk-ask-help">
        <p id="sk-ask-help">{dialog ? 'Shift+Enter로 줄을 바꿔요.'
          : ai.enabled ? `${ai.model ? deviceStudyModelName[ai.model] : 'AI'}로 이 기기에서 답해요. 내 별에 담은 문답만 보관해요.`
            : '기술 이름도, 문장으로 쓴 질문도 좋아요. 기기 AI 답변은 로컬 미리보기에서 쓸 수 있어요. 여기서는 별타래 해설과 수업을 찾아요.'}</p>
        {ai.enabled && (!dialog || !hasMatch || draft.trim()) && <button type="submit" data-materials-only aria-disabled={state.kind === 'loading' || undefined}>자료만 찾기</button>}
        {dialog && <a href="/#questions" target="_blank" rel="noopener noreferrer">실험 예시 <span className="sr-only">(새 탭)</span></a>}
      </div>
      {validation && <p id="sk-ask-validation" role="alert">
        {validation === 'blank' ? '기술 이름이나 궁금한 점을 적어 주세요.' : `질문을 ${validation}자 이내로 줄여 주세요.`}
      </p>}
      {state.kind === 'loading' && !ai.busy && <p className="sk-ask-loading" role="status">별타래 자료 목록을 여는 중이에요.</p>}
      <noscript><a href="/orbit#topics">별타래 주제 둘러보기</a></noscript>
    </form>

  return <section className={dialog ? 'sk-ask sk-ask--dialog' : 'sk-ask'} aria-labelledby="sk-ask-title">
    {ai.current && <LocalHomeAnswer current={ai.current} previous={ai.previous} heading={aiHeading}
      stop={() => { ai.stop(); aiHeading.current?.focus({ preventScroll: true }) }}
      retry={retry} clear={clear} edit={!draft ? () => {
        setDraft(ai.current?.question ?? '')
        input.current?.focus()
      } : undefined}
      experiment={associatedExperiment}
      practice={practice && openPractice ? <div className="sk-ai-growth-practice">
        <button type="button" aria-haspopup="dialog" onClick={event => openPractice(practice, event.currentTarget)}>
          {lessons[practice].practiceLabel} <span aria-hidden="true">→</span>
        </button>
      </div> : undefined}
      application={openPractice && !practice && <div className="sk-ai-growth-practice">
        <AppliedStudyDialog key={ai.current.question} turn={ai.current} />
      </div>} />}
    {ai.current?.question && ai.current.question === practiceQuestion && ai.current.status === 'done' &&
      <p className="sk-growth-dialog-practice"><a href="#growth">담은 질문으로 이어서 풀기 <span aria-hidden="true">→</span></a></p>}

    {materials && dialog &&
      <details className="sk-dialog-material" key={state.kind === 'done' ? state.question : 'failed'}
        open={materialsVisible && state.explicit || undefined}><summary>별타래에서 더 읽기</summary><section className="sk-ask-result">{materials}</section></details>}

    {banner && !dialog ? banner(form) : form}

    {materials && !dialog && <section className="sk-ask-result" aria-labelledby="sk-ask-result-title">{materials}</section>}
  </section>
}

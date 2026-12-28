import type { HomeQuestion } from './CuriosityHome'

const star = 'M0-10C1.5-3 3-1.5 10 0 3 1.5 1.5 3 0 10-1.5 3-3 1.5-10 0-3-1.5-1.5-3 0-10Z'

export function QuestionPreview({ topic }: { topic: HomeQuestion }) {
  return <div className="sk-preview" data-topic={topic} aria-hidden="true">
    <svg viewBox="0 0 360 136" fill="none">
      <path className="sk-preview-grid" d="m9 41 36-24 32 11m202 79 24-17 44 11" />
      <path className="sk-preview-glint" d={star} transform="translate(49 94) scale(.28)" />
      <g className="sk-preview-dust">
        <circle cx="45" cy="17" r="1.7" /><circle cx="77" cy="28" r="1.2" /><circle cx="303" cy="90" r="1.5" />
        <circle cx="347" cy="101" r="1.2" /><circle cx="29" cy="74" r="1" /><circle cx="332" cy="49" r="1.5" />
      </g>
      {topic === 'rag' && <>
        <path className="sk-preview-thread" d="M118 61h37m-6-5 6 5-6 5m58-5h36m-6-5 6 5-6 5" />
        <g className="sk-preview-object">
          <path className="sk-paper-fold" d="m59 31 31-6 15 15 6 43-44 6z" />
          <path className="sk-paper-face" d="M67 23h28l14 14v43H67z" /><path className="sk-paper-fold" d="M95 23v14h14z" />
          <path d="M77 46h22M77 54h17M77 62h11" />
          <path className="sk-paper-fold" d="m152 35 37-8 10 50-41 8z" />
          <path className="sk-paper-face" d="M158 29h41v51h-41z" /><path d="M167 41h22m-22 9h15m-15 9h8" />
          <circle className="sk-paper-lens" cx="194" cy="61" r="12" /><path className="sk-lens-handle" d="m203 70 11 11" />
          <path className="sk-paper-face" d="M252 32h49v43h-23l-12 10V75h-14z" /><path d="m263 45 6 6-6 6m14 0h12" />
        </g>
        <path className="sk-preview-glint" d={star} transform="translate(302 26) scale(.8)" />
        <text x="85" y="115">지금 문서</text><text x="179" y="115">AI가 보는 자료</text><text x="277" y="115">예시 답변</text>
      </>}
      {topic === 'cache' && <>
        <path className="sk-preview-thread" strokeDasharray="3 4" d="M101 59h132m-6-5 6 5-6 5" />
        <path className="sk-preview-thread" d="M290 49c42-34 60 48 17 31m5 6-5-6 8-3" />
        <image href="/home/studio-server.webp" x="40" y="19" width="77" height="71" />
        <image href="/home/studio-laptop.webp" x="228" y="19" width="80" height="71" />
        <path className="sk-preview-glint" d={star} transform="translate(278 25) scale(.53)" />
        <text x="78" y="115">서버</text><text x="267" y="115">기기에 보관한 응답</text>
      </>}
      {topic === 'git' && <>
        <path className="sk-preview-thread sk-thread-shadow" d="M65 59h60c44 0 44 35 85 35h69" />
        <path className="sk-preview-thread" d="M65 57h60c44 0 44 35 85 35h69" />
        <g className="sk-preview-object">
          <circle className="sk-paper-face" cx="65" cy="57" r="8" />
          <circle className="sk-paper-face" cx="125" cy="57" r="11" />
          <circle className="sk-paper-face" cx="210" cy="92" r="7" />
          <circle className="sk-paper-face" cx="279" cy="92" r="12" />
        </g>
        <path className="sk-preview-star" d={star} transform="translate(125 57) scale(.67)" />
        <path className="sk-preview-glint" d={star} transform="translate(279 92) scale(.85)" />
        <text x="125" y="35">팀의 작업</text><text x="279" y="119">내 작업</text>
      </>}
    </svg>
  </div>
}

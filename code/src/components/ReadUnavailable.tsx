'use client'

export function ReadUnavailable() {
  return (
    <main id="main-content" className="ss-unavailable mx-auto px-4 py-12" tabIndex={-1}>
      <meta name="robots" content="noindex, nofollow" />
      <h1>페이지를 불러오지 못했어요</h1>
      <p>다시 열어 보세요. 실험실과 공부 자료도 열 수 있어요.</p>
      <div>
        <button type="button" onClick={() => window.location.reload()}>다시 열기</button>
        <a href="/orbit">실험실</a>
        <a href="/learn/resources">공부 자료</a>
        <a href="/#my-learning">내 기록</a>
      </div>
    </main>
  )
}

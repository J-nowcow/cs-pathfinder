'use client'

import { useEffect, useState } from 'react'
import { DeskAppearance } from './DeskAppearance'
import { ReadingPreferences } from './ReadingPreferences'
import { TypographyPreferences } from './TypographyPreferences'

export function ReadingOptions() {
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  return (
    <div>
      {ready ? (
        <>
          <TypographyPreferences />
          <ReadingPreferences />
          <DeskAppearance />
        </>
      ) : (
        <p className="study-meta">읽기 설정을 열고 있어요. 계속 열리지 않으면 이 페이지를 새로고침해 주세요.</p>
      )}
    </div>
  )
}

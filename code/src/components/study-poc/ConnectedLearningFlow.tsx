'use client'
import { useEffect, useRef, useState } from 'react'
import { ConnectionIntro } from './ConnectionIntro'
import { DB_LESSON_PATH, comparisonFromHash } from './comparison-bookmark'
import { TransactionLesson } from './TransactionLesson'

export function ConnectedLearningFlow({ onExperiment, experimentDisabled = false, publicLesson = false }: { onExperiment?: () => void; experimentDisabled?: boolean; publicLesson?: boolean }) {
  const [part, setPart] = useState<'connection' | 'transaction'>('connection')
  const [comparison, setComparison] = useState<ReturnType<typeof comparisonFromHash>>(null)
  const container = useRef<HTMLDivElement>(null)
  const previous = useRef(part)
  useEffect(() => {
    if (!publicLesson || location.pathname !== DB_LESSON_PATH) return
    const saved = comparisonFromHash(location.hash) ?? comparisonFromHash(history.state?.dbComparison)
    if (saved) {
      setComparison(saved)
      setPart('transaction')
    }
  }, [publicLesson])
  useEffect(() => { if (previous.current !== part) container.current?.querySelector<HTMLHeadingElement>('h2')?.focus(); previous.current = part }, [part])
  return <div ref={container}>{part === 'connection'
    ? <ConnectionIntro connected onContinue={() => setPart('transaction')} />
    : <TransactionLesson publicLesson={publicLesson} comparison={comparison} onBack={() => { setComparison(null); setPart('connection') }} onExperiment={onExperiment} experimentDisabled={experimentDisabled} />}</div>
}

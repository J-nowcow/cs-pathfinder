// @vitest-environment happy-dom
import { act, cleanup } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { DeskDisclosure } from '@/components/library/DeskDisclosure'

const route = vi.hoisted(() => ({ path: '/learn/resources' }))
vi.mock('next/navigation', () => ({ usePathname: () => route.path }))
afterEach(cleanup)

it('keeps a disclosure already opened before hydration and closes on actual navigation', async () => {
  const disclosure = () => <DeskDisclosure className="test-menu" label="읽기 설정"><button>읽기</button></DeskDisclosure>
  const frame = document.createElement('div')
  frame.innerHTML = renderToString(disclosure())
  document.body.append(frame)
  const details = frame.querySelector('details')!
  const summary = details.querySelector('summary')!
  details.open = true
  summary.focus()

  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(() => { root = hydrateRoot(frame, disclosure()) })
    expect(details.open).toBe(true)
    expect(document.activeElement).toBe(summary)
    route.path = '/learn/progress'
    await act(() => { root?.render(disclosure()) })
    expect(details.open).toBe(false)
  } finally {
    await act(() => { root?.unmount() })
    frame.remove()
  }
})

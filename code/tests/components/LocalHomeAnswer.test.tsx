// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { AnswerText } from '@/components/home/LocalHomeAnswer'

afterEach(cleanup)

it('preserves numbered examples on either side of a code block', () => {
  const answer = ['1. 첫 예', '2. 둘째 예', '```js', 'console.log(2)', '```', '3. 셋째 예', '5) 다섯째 예'].join('\n')
  const { container } = render(<AnswerText answer={answer} />)
  const ordered = [...container.querySelectorAll('ol')]
  expect(ordered.map(list => list.start)).toEqual([1, 3, 5])
  expect(ordered[0].children).toHaveLength(2)
  expect(container.querySelector('pre')?.textContent).toBe('console.log(2)')
})

it('displays supported formulas while retaining signs, units, grouping and literal code', () => {
  const formula = String.raw`\[\text{거리} = \frac{-0.5 \times 8}{2} = -2 \text{m}\]`
  const unknown = String.raw`\(\sqrt{4}\)`
  const answer = [formula, unknown, '\n```text', formula, '```'].join('\n')
  const { container } = render(<AnswerText answer={answer} />)
  expect(container.querySelector('p')?.textContent).toContain('거리 = ((-0.5 × 8) ÷ 2) = -2 m')
  expect(container.querySelector('p')?.textContent).toContain(unknown)
  expect(container.querySelector('pre')?.textContent).toBe(formula)
})

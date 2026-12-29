import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('retired privacy page', () => {
  it('removes the route file', () => {
    expect(existsSync(new URL('../../src/app/(site)/privacy/page.tsx', import.meta.url))).toBe(false)
  })

  it.each([
    'app/(home)/page.tsx',
    'app/(site)/me/page.tsx',
    'app/(site)/terms/page.tsx',
    'app/sitemap.ts',
    'app/(study)/learn/sitemap.xml/route.ts',
    'components/library/StudyDesk.tsx',
  ])('omits the retired route from %s', (path) => {
    const source = readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8')
    expect(source).not.toContain('/privacy')
  })
})

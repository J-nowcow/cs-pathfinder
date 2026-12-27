import { describe, expect, it } from 'vitest'
import { calculateFloat, parseFloatDuration } from '@/lib/pmp/float'
import { scheduleDefaults, scheduleNetwork } from '@/lib/pmp/schedule'
import { legacyPmpTarget, pmpTermQueryFromHash } from '@/lib/pmp/routes'
import { nativePmpHtml, pmpCourse } from '@/lib/pmp/course'
import archive from '../../pm-content/pmp/source/course.json'

describe('public PMP bookmarks and the four-task schedule', () => {
  it('starts D once both branches have ended and identifies both critical paths on a tie', () => {
    const paths = (changes: Partial<typeof scheduleDefaults>) => {
      const result = calculateFloat(scheduleNetwork, { ...scheduleDefaults, ...changes })!
      expect(result.rows.D.es).toBe(Math.max(result.rows.B.ef, result.rows.C.ef))
      return [result.total, result.critical.map((path) => path.ids.join(''))]
    }
    expect(paths({})).toEqual([12, ['ABD']])
    expect(paths({ C: 3 })).toEqual([12, ['ABD']])
    expect(paths({ B: 3 })).toEqual([10, ['ACD']])
    expect(paths({ B: 4 })).toEqual([10, ['ABD', 'ACD']])
  })

  it('rejects incomplete, fractional and out-of-range durations', () => {
    for (const value of ['', 'x', '0', '2.5', '101', '1e1']) {
      expect(parseFloatDuration(value)).toBeNull()
    }
    expect(calculateFloat(scheduleNetwork, { ...scheduleDefaults, D: NaN })).toBeNull()
  })

  it('keeps exact glossary anchors and opens bounded partial terms without URL queries', () => {
    const known = { 'glossary/Output': '/learn/pmp/terms#pmp-term-Output' }
    expect(legacyPmpTarget('#glossary/Output', known)).toBe(known['glossary/Output'])
    const partial = legacyPmpTarget('#glossary/Out', known)
    expect(partial).toBe('/learn/pmp/terms#find=Out')
    expect(pmpTermQueryFromHash('#find=Out')).toBe('Out')
    for (const hash of ['#glossary/%ZZ', '#glossary/https://elsewhere.test', '#glossary/' + 'a'.repeat(81), '#lesson/n99']) {
      expect(legacyPmpTarget(hash, known)).toBeUndefined()
    }
  })

  it('uses the corrected ASA PDF in the public list and both lesson citations', () => {
    const historic = archive.sources.find(({ id }) => id === 'asa-p-values')!
    const current = pmpCourse.sources.find(({ id }) => id === historic.id)!
    const lesson = pmpCourse.nodes.find(({ id }) => id === 'n52')!
    expect(current).toEqual({ ...historic, url: 'https://www.amstat.org/asa/files/pdfs/p-valuestatement.pdf' })
    expect(historic.url).toContain('/P-ValueStatement.pdf')
    expect(lesson.sources).toContain(current.id)
    expect(lesson.supplement).toContain(historic.url)
    expect(nativePmpHtml(lesson.supplement!)).toContain(`href="${current.url}"`)
    expect(nativePmpHtml(lesson.supplement!)).not.toContain(historic.url)
    expect(pmpCourse.sources.filter(({ id }) => id !== historic.id))
      .toEqual(archive.sources.filter(({ id }) => id !== historic.id))
  })

  it('uses existing public external sources and maps each exam task to one known lesson', () => {
    const urls = pmpCourse.sources.map(({ url }) => new URL(url))
    expect(new Set(urls.map((url) => url.href)).size).toBe(57)
    expect(urls.every((url) => url.protocol === 'https:' && !url.username && !url.password)).toBe(true)
    const tasks = Object.entries(pmpCourse.tasks).flatMap(([prefix, labels]) => labels.map((_, i) => prefix + (i + 1)))
    expect(tasks).toHaveLength(26)
    for (const task of tasks) expect(pmpCourse.nodes.filter((node) => node.task === task)).toHaveLength(1)
  })
})

import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/site'
import { loadCatalog } from '@/lib/db/catalog'
import { isMissingTable } from '@/lib/db/missing-table'
import { GLOSSARY } from '../../data/glossary'
import orbitRoutes from '../../orbit-search/routes.json'

// Read the published catalog at request time. A build must not wake or seed it.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl()
  const fixed = ['/questions', '/map', '/glossary']
  const concepts = GLOSSARY.map((entry) => `/concept/${encodeURIComponent(entry.term)}`)
  let questions: string[] = []
  try {
    const catalog = await loadCatalog(undefined, { canonicalOnly: true })
    questions = catalog.entries.map((entry) => `/q/${entry.id}`)
  } catch (error) {
    if (!isMissingTable(error)) throw error
  }

  const paths = [...new Set([...fixed, ...concepts, ...questions])]
  const orbit = process.env.VERCEL_ENV === 'production'
    ? orbitRoutes.map((path) => ({ url: new URL(path, 'https://cs-pathfinder.vercel.app').href }))
    : []
  return [{ url: base.origin }, ...paths.map((path) => ({ url: new URL(path, base).href })), ...orbit]
}

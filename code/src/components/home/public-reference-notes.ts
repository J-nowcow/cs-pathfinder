import published from '../../../scripts/starskein-public-references.json'
import { studySources } from '../../../scripts/starskein-study-sources.mjs'

type Document = { id: string; title: string; url: string }
type DocumentNote = Document & { note: string }

const notes = new Map<string, DocumentNote>()
for (const [id, , title, url, , note] of studySources) {
  if (url.startsWith('https://')) notes.set(id, {
    id, title, url,
    // This MDN page documents map. The comparison with forEach covers a different page.
    note: id === 'js-array-iteration' ? note.split('. ', 1)[0] + '.' : note,
  })
}
for (const { id, title, url, note } of published) {
  if (url.startsWith('https://')) notes.set(id, { id, title, url, note })
}

const sentenceBreak = /(?<=[\p{L}\p{N})\]'”"]\.)\s+/u

export function findPublicReference(source: Document) {
  const reference = notes.get(source.id)
  if (!reference || source.url !== reference.url || source.title !== reference.title) return
  const [first, second, ...remaining] = reference.note.trim().split(sentenceBreak)
  if (!second) return { ...reference, preview: first, rest: '' }
  if (first.length + second.length > 230) {
    return { ...reference, preview: first, rest: [second, ...remaining].join(' ') }
  }
  return { ...reference, preview: first + ' ' + second, rest: remaining.join(' ') }
}

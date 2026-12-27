// The fence stores one opaque revision, never a copy of an answer or review.
const DATABASE = 'csqt.answer-practice-fence'
const STORE = 'revision'
const KEY = 'current'

export function openAnswerRevision(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DATABASE, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
}

export function readAnswerRevision(database: IDBDatabase): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const read = database.transaction(STORE).objectStore(STORE).get(KEY)
    read.onsuccess = () => resolve(read.result)
    read.onerror = () => reject(read.error)
  })
}

export function writeAnswerRevision(database: IDBDatabase, revision?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite', { durability: 'strict' })
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    const store = transaction.objectStore(STORE)
    if (revision === undefined) store.delete(KEY)
    else store.put(revision, KEY)
  })
}

export function mockAnswerRevision() {
  const key = 'test.answer-fence'
  return {
    openAnswerRevision: async () => ({ close() {} }),
    readAnswerRevision: async () => sessionStorage.getItem(key) ?? undefined,
    writeAnswerRevision: async (_database: unknown, value?: string) => {
      if (value === undefined) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, value)
    },
  }
}

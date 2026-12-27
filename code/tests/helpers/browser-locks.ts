// happy-dom does not implement the cross-tab Web Locks API.
export function installBrowserLocks(): () => void {
  const original = Object.getOwnPropertyDescriptor(navigator, 'locks')
  let tail: Promise<unknown> = Promise.resolve()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request(_name: string, callback: () => unknown) {
        const operation = tail.then(callback)
        tail = operation.catch(() => undefined)
        return operation
      },
    },
  })
  return () => {
    if (original) Object.defineProperty(navigator, 'locks', original)
    else Reflect.deleteProperty(navigator, 'locks')
  }
}

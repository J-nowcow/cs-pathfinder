import { describe, expect, it } from 'vitest'
import { accountEntryHref, returnPathFromAccountFragment, validatedReturnPath } from '@/lib/account-return'
import { PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN } from '@/lib/site'
import { shareLink } from '@/lib/tree/share-link'

const question = '/q/5d9cb401-d07f-46db-885b-c2a94c063919'

describe('links between the two operating addresses', () => {
  it('uses only the public question and a known fragment, excluding arbitrary query data', () => {
    const entry = accountEntryHref(new URL(question + '?search=sample#main-content', PUBLIC_SITE_ORIGIN), question)
    const url = new URL(entry)
    expect(url.origin).toBe(PREVIOUS_SITE_ORIGIN)
    expect(url.pathname).toBe('/me')
    expect(url.search).toBe('')
    expect(returnPathFromAccountFragment(url.hash)).toBe(question + '#main-content')
    expect(accountEntryHref(new URL(question, PUBLIC_SITE_ORIGIN))).toBe(PREVIOUS_SITE_ORIGIN + '/me#account')
  })

  it('allows a stable route back to records and strips an unexpected fragment', () => {
    expect(accountEntryHref(new URL('/learn/library#private-note', PUBLIC_SITE_ORIGIN)))
      .toBe(PREVIOUS_SITE_ORIGIN + '/me#account?return=%2Flearn%2Flibrary')
  })

  it.each(['//disallowed.example', 'https://disallowed.example/', '/api/auth', '/orbit/private#stars',
    '/q/1?token=secret', '/learn/progress#answer', '/learn/progress#', '/%2fdisallowed.example', '/Q/1/'])(
    'does not accept %s as a return destination', value => {
      expect(validatedReturnPath(value)).toBeNull()
      expect(returnPathFromAccountFragment('#account?return=' + encodeURIComponent(value))).toBeNull()
    },
  )

  it.each([PREVIOUS_SITE_ORIGIN, PUBLIC_SITE_ORIGIN, 'http://localhost:3000', 'https://preview.example.test'])(
    'chooses the appropriate share address from %s', origin => {
      expect(shareLink('/t/abcdef234567', origin))
        .toBe((origin === PREVIOUS_SITE_ORIGIN ? PUBLIC_SITE_ORIGIN : origin) + '/t/abcdef234567')
      expect(shareLink('//disallowed.example/t/abcdef234567', origin)).toBeNull()
      expect(shareLink('/t/abcdef234567?private-note=sample', origin)).toBeNull()
    },
  )
})

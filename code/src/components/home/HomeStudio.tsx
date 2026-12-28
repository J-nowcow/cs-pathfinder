'use client'

import { useSyncExternalStore, type ComponentProps } from 'react'
import { CuriosityHome } from './CuriosityHome'
import { LegacyHomeStudio } from './LegacyHomeStudio'

const narrowScreen = '(max-width: 800px)'
function subscribe(update: () => void) {
  const media = matchMedia(narrowScreen)
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
}

export function HomeStudio(props: ComponentProps<typeof LegacyHomeStudio> = {}) {
  const narrow = useSyncExternalStore(subscribe, () => matchMedia(narrowScreen).matches, () => false)
  if (narrow || !props.showHero) return <LegacyHomeStudio {...props} />
  return <CuriosityHome shelf={props.shelf} />
}

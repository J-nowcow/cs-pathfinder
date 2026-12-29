import { cache } from 'react'
import { publicContentEnabled } from '@/lib/public-content/store'
import { publicNode, publicTree } from '@/lib/public-content/read'

export const loadPublicNodeForRender = cache((key: string) => publicNode(key, publicContentEnabled()))
export const loadPublicTreeForRender = cache(publicTree)

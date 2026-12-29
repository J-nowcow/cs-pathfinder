import { cache } from 'react'
import { confirmedPublicViews, publicContentEnabled } from '@/lib/public-content/store'
import { publicNode, publicTree } from '@/lib/public-content/read'

export const loadPublicNodeForRender = cache((key: string) => publicNode(key, publicContentEnabled()))
export const loadPublicTreeForRender = cache((slug: string) => publicTree(slug, !confirmedPublicViews()))

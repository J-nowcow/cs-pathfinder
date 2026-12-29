import { cache } from 'react'
import { publicNode, publicTree } from '@/lib/public-content/read'

export const loadPublicNodeForRender = cache((key: string) => publicNode(key, true))
export const loadPublicTreeForRender = cache(publicTree)

import type { Topic } from './model.js'

export { topics } from './model.js'
export function questionPath(topic: string, question: string): string
export function staticBody(prefix: string): string
export function staticBody(prefix: string, topic: Topic, question: string): string

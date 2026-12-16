import init, { extractSpecs as parseSpecs, recommend } from './generated/keeb_engine.js'
import type { Build, Profile, Vote } from '../domain'

let initializing: ReturnType<typeof init> | undefined

export function loadEngine() {
  return (initializing ??= init())
}

export function learn(votes: Vote[], builds: Omit<Build, 'source'>[]): Profile {
  return recommend(votes, builds) as Profile
}

export function extractSpecs(post: {
  title: string
  flair?: string
  selftext?: string
  description?: string
}): Partial<Build> {
  return parseSpecs(
    Object.fromEntries(
      Object.entries(post)
        .filter(([, value]) => typeof value === 'string')
        .map(([key, value]) => [key, value.slice(0, 20_000)]),
    ),
  ) as Partial<Build>
}

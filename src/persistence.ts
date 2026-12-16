import { defaultFilters, type Filters, type Vote } from './domain'
import { defaultSources, type SourcesConfig } from './sources'

export const STORAGE_KEY = 'keebswiper:v1'
export interface LocalProfile {
  votes: Vote[]
  filters: Filters
  sources: SourcesConfig
  autoSound: boolean
  saved: string[]
}

export function readProfile(storage?: Pick<Storage, 'getItem'>): LocalProfile {
  const initial = { votes: [], filters: defaultFilters(), sources: defaultSources(), autoSound: true, saved: [] }
  try {
    const json = (storage ?? globalThis.localStorage).getItem(STORAGE_KEY)
    return json ? { ...initial, ...JSON.parse(json) } : initial
  } catch {
    return initial
  }
}

export function writeProfile(profile: LocalProfile, storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    ;(storage ?? globalThis.localStorage).setItem(STORAGE_KEY, JSON.stringify(profile))
    return true
  } catch {
    return false
  }
}

export function addVote(votes: Vote[], vote: Vote) {
  return votes.some(previous => previous.build.id === vote.build.id) ? votes : [...votes, vote]
}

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
    const target = storage ?? globalThis.localStorage
    target.setItem(STORAGE_KEY, JSON.stringify(profile))
    return true
  } catch {
    return false
  }
}

export function updateProfile(current: LocalProfile, change: (profile: LocalProfile) => LocalProfile,
  storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let target
  let latest = current
  try {
    target = storage ?? globalThis.localStorage
    const json = target.getItem(STORAGE_KEY)
    if (json) latest = { ...current, ...JSON.parse(json) }
  } catch {
    target = undefined
  }
  const profile = change(latest)
  return { profile, persistent: target ? writeProfile(profile, target) : false }
}

export function addVote(votes: Vote[], vote: Vote) {
  return votes.some(previous => previous.build.id === vote.build.id) ? votes : [...votes, vote]
}

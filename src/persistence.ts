import { defaultFilters, matches, wholeDollarPrice, type Build, type Filters, type Vote } from './domain'
import { defaultSources, sourceIncludesBuild, type SourcesConfig } from './sources'

export const STORAGE_KEY = 'keebswiper:v1'
export interface LocalProfile {
  votes: Vote[]
  filters: Filters
  sources: SourcesConfig
  autoSound: boolean
  saved: Build[]
  deck: { active?: Build; seen: string[] }
}
export type ProfileChange = (profile: LocalProfile) => LocalProfile

function normalizeBuildPrice(build: Build): Build {
  const price = wholeDollarPrice(build.price)
  return price === build.price ? build : { ...build, price }
}

function restore(initial: LocalProfile, json: string): LocalProfile {
  const stored = JSON.parse(json) as Partial<LocalProfile>
  const sources = { ...defaultSources(), ...stored.sources }
  return {
    ...initial,
    ...stored,
    sources: JSON.stringify(sources) === JSON.stringify(initial.sources) ? initial.sources : sources,
    votes: (stored.votes ?? initial.votes).map((vote) => ({ ...vote, build: normalizeBuildPrice(vote.build) })),
    saved: (stored.saved ?? []).filter((build) => typeof build === 'object' && build?.id).map(normalizeBuildPrice),
    deck: stored.deck?.active
      ? { ...stored.deck, active: normalizeBuildPrice(stored.deck.active) }
      : (stored.deck ?? initial.deck),
  }
}

export function readProfile(storage?: Pick<Storage, 'getItem'>): LocalProfile {
  const initial: LocalProfile = {
    votes: [],
    filters: defaultFilters(),
    sources: defaultSources(),
    autoSound: true,
    saved: [],
    deck: { seen: [] },
  }
  try {
    const json = (storage ?? globalThis.localStorage).getItem(STORAGE_KEY)
    return json ? restore(initial, json) : initial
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

export function updateProfile(
  current: LocalProfile,
  change: ProfileChange,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
  pending: ProfileChange[] = [],
) {
  let target
  let latest = current
  try {
    target = storage ?? globalThis.localStorage
    const json = target.getItem(STORAGE_KEY)
    if (json) latest = pending.reduce((profile, apply) => apply(profile), restore(current, json))
  } catch {
    target = undefined
  }
  const profile = change(latest)
  return { profile, persistent: target ? writeProfile(profile, target) : false }
}

export function addVote(votes: Vote[], vote: Vote) {
  return votes.some((previous) => previous.build.id === vote.build.id) ? votes : [...votes, vote]
}

export function rateCatalogItem(profile: LocalProfile, build: Build, reaction: Exclude<Vote['reaction'], 'reject'>) {
  if (
    build.source !== 'Catalog' ||
    profile.votes.some((vote) => vote.build.id === build.id && vote.reaction === reaction)
  )
    return profile
  return {
    ...profile,
    votes: [
      ...profile.votes.filter((vote) => vote.build.id !== build.id),
      { build: normalizeBuildPrice(build), reaction },
    ],
  }
}

function canShowDeckCard(profile: LocalProfile, build: Build) {
  return sourceIncludesBuild(profile.sources, build) && matches(build, profile.filters)
}

type ResolveDeckCard = (build: Build) => Build | undefined

export function canRememberDeckCard(activeId: string | undefined, nextId: string, catalogLoading: boolean) {
  return !activeId || (!catalogLoading && activeId !== nextId)
}

export function restoreDeckCard(profile: LocalProfile, resolve: ResolveDeckCard = (build) => build) {
  if (!profile.deck.active) return undefined
  const build = resolve(profile.deck.active)
  return build && canShowDeckCard(profile, build) && !profile.votes.some((vote) => vote.build.id === build.id)
    ? build
    : undefined
}

export function undoVote(profile: LocalProfile, votedBuild: Build, resolve: ResolveDeckCard = (build) => build) {
  const build = resolve(votedBuild)
  if (!build || !canShowDeckCard(profile, build)) return profile
  return {
    ...profile,
    votes: profile.votes.filter((vote) => vote.build.id !== build.id),
    deck: { ...profile.deck, active: build },
  }
}

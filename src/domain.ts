export const SOURCES = ['Reddit', 'YouTube Shorts', 'Instagram Reels', 'TikTok'] as const
export type SocialSource = typeof SOURCES[number]
export type Source = SocialSource | 'Catalog'
export type Reaction = 'reject' | 'like' | 'superLike'
export type Media =
  | { type: 'image' | 'video'; url: string }
  | { type: 'embed'; url: string }

export interface Build {
  id: string
  name: string
  source: Source
  credit: string
  url: string
  blurb?: string
  price?: number
  layout?: string
  caseMaterial?: string
  mount?: string
  plate?: string
  switchType?: string
  switches?: string
  keycapProfile?: string
  keycapMaterial?: string
  keycaps?: string
  stabilizers?: string
  sound?: string
  media?: Media
  mediaCredit?: { author: string; source: string; license: string; licenseUrl: string }
  preview?: 'synthesized'
  recording?: { file: string; source: string }
  theme?: number
}

export interface Vote { build: Build; reaction: Reaction }
export interface Affinity { feature: string; weight: number }
export interface Recommendation { id: string; score: number; reasons: string[] }
export interface Profile { recommendations: Recommendation[]; affinities: Affinity[] }

export const FILTER_GROUPS = [
  ['Layout', 'layout', ['40%', '60%', '65%', '75%', 'TKL', '96%', 'Full-size', 'Alice', 'Split']],
  ['Switch type', 'switchType', ['Linear', 'Tactile', 'Clicky', 'Silent', 'Magnetic', 'Electrocapacitive']],
  ['Sound profile', 'sound', ['Thocky', 'Clacky', 'Creamy', 'Marbly', 'Quiet']],
  ['Case material', 'caseMaterial', ['Aluminum', 'Polycarbonate', 'ABS', 'Wood', 'Injection-molded plastic']],
] as const
export type FilterField = typeof FILTER_GROUPS[number][1]
export type Filters = {
  exclude: Record<FilterField, string[]>
  max: number
  soundOnly: boolean
  catalog: boolean
}

export const MAX_BUDGET = 600
export const defaultFilters = (): Filters => ({
  exclude: { layout: [], switchType: [], sound: [], caseMaterial: [] },
  max: MAX_BUDGET, soundOnly: false, catalog: true,
})

export function hasSound(build: Build) {
  return Boolean(build.preview || build.recording || build.media?.type === 'video' || build.media?.type === 'embed')
}

export function matches(build: Build, filters: Filters) {
  if (build.source === 'Catalog' && !filters.catalog) return false
  if (filters.max < MAX_BUDGET && (build.price === undefined || build.price > filters.max)) return false
  if (filters.soundOnly && !hasSound(build)) return false
  return FILTER_GROUPS.every(([, field]) => !filters.exclude[field].includes(build[field] ?? ''))
}

export const money = (price: number) => `$${price.toLocaleString('en-US')}`

export function specs(build: Build) {
  return [
    ['Board / kit', build.source === 'Catalog' ? build.name : undefined],
    ['Layout', build.layout],
    ['Case', build.caseMaterial],
    ['Mounting', build.mount],
    ['Plate', build.plate],
    ['Switches', build.switches],
    ['Switch type', build.switchType],
    ['Keycaps', build.keycaps],
    ['Keycap profile', build.keycapProfile],
    ['Keycap material', build.keycapMaterial],
    ['Stabilizers', build.stabilizers],
  ] as const
}

export const SOURCES = ['Reddit', 'YouTube Shorts'] as const
export type SocialSource = (typeof SOURCES)[number]
export type Reaction = 'reject' | 'like' | 'superLike'
export type Media =
  | { type: 'image'; url: string }
  | { type: 'gallery'; urls: string[] }
  | { type: 'video'; url: string; hls?: string }
  | { type: 'embed'; url: string; thumbnail?: string }

export type DatabaseDetails = { id: string; title: string; label: string; url: string; fields: Record<string, unknown> }

export interface Build {
  id: string
  name: string
  source: SocialSource | 'Catalog'
  redditFeed?: string
  credit: string
  url: string
  blurb?: string
  flair?: string
  price?: number
  layout?: string
  caseMaterial?: string
  mount?: string
  plate?: string
  switchType?: string
  switchTypes?: string[]
  switches?: string
  switchForce?: string
  switchTravel?: string
  keycapProfile?: string
  keycapMaterial?: string
  keycaps?: string
  stabilizers?: string
  sound?: string
  media?: Media
  duration?: string
  views?: string
  board?: string
  databaseLinks?: { label: string; url: string }[]
  databaseDetails?: DatabaseDetails[]
}

export interface Vote {
  build: Build
  reaction: Reaction
}
export interface Affinity {
  feature: string
  weight: number
}
export interface Recommendation {
  id: string
  score: number
  reasons: string[]
}
export interface Profile {
  recommendations: Recommendation[]
  affinities: Affinity[]
}

export const FILTER_GROUPS = [
  ['Layout', 'layout', ['40%', '60%', '65%', '75%', 'TKL', '96%', 'Full-size', 'Alice', 'Split']],
  ['Switch type', 'switchType', ['Linear', 'Tactile', 'Clicky', 'Silent', 'Magnetic', 'Electrocapacitive']],
  ['Sound profile', 'sound', ['Thocky', 'Clacky', 'Creamy', 'Marbly', 'Quiet']],
  ['Case material', 'caseMaterial', ['Aluminum', 'Polycarbonate', 'ABS', 'Wood', 'Injection-molded plastic']],
] as const
export type FilterField = (typeof FILTER_GROUPS)[number][1]
export type Filters = {
  exclude: Record<FilterField, string[]>
  max: number
  soundOnly: boolean
}

export const MAX_BUDGET = 600
export const defaultFilters = (): Filters => ({
  exclude: { layout: [], switchType: [], sound: [], caseMaterial: [] },
  max: MAX_BUDGET,
  soundOnly: false,
})

export function hasPlayableMedia(build: Pick<Build, 'media'>) {
  return build.media?.type === 'video' || build.media?.type === 'embed'
}

export function withinBudget(price: number | undefined, max?: number) {
  return max === undefined || (price !== undefined && price <= max)
}

export function matches(build: Omit<Build, 'source'>, filters: Filters, price = build.price) {
  if (filters.max < MAX_BUDGET && !withinBudget(price, filters.max)) return false
  if (filters.soundOnly && !hasPlayableMedia(build)) return false
  return FILTER_GROUPS.every(([, field]) => {
    const traits = field === 'switchType' ? [build.switchType, ...(build.switchTypes ?? [])] : [build[field]]
    return traits.every((trait) => !trait || !filters.exclude[field].includes(trait))
  })
}

export const money = (price: number) => `$${price.toLocaleString('en-US')}`

export function wholeDollarPrice(price: number | undefined) {
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 0xffffffff) return
  return Math.round(price)
}

export function specs(build: Build) {
  return [
    ['Board / kit', build.board],
    ['Layout', build.layout],
    ['Case', build.caseMaterial],
    ['Mounting', build.mount],
    ['Plate', build.plate],
    ['Switches', build.switches],
    ['Switch type', build.switchType],
    ['Switch actuation force', build.switchForce],
    ['Switch total travel', build.switchTravel],
    ['Keycaps', build.keycaps],
    ['Keycap profile', build.keycapProfile],
    ['Keycap material', build.keycapMaterial],
    ['Stabilizers', build.stabilizers],
  ] as const
}

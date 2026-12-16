import { invoke, isTauri } from '@tauri-apps/api/core'
import type { Build } from './domain'

const listingUrl = 'https://keyboardb.com/keyboards'
const cacheKey = 'keebswiper.keyboardb.v1'
const ttl = 24 * 60 * 60 * 1000
const fields = {
  Size: 'layout',
  Mount: 'mount',
  'Case material': 'caseMaterial',
  Plate: 'plate',
  Stabilizers: 'stabilizers',
  'Switch type': 'switchType',
} as const
type Field = (typeof fields)[keyof typeof fields]
type BoardSpecs = Partial<Pick<Build, Field>> & { stockSwitches?: string }
type Entry = { checked: number; specs: BoardSpecs | null }
const pending = new Map<string, Promise<BoardSpecs | null>>()
type BoardLink = { slug: string; name: string }
let listing: { expires: number; boards: BoardLink[] } | undefined
let listingRequest: Promise<BoardLink[]> | undefined

function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '-')
}

function normalizeBoard(value: string) {
  return normalize(value)
    .replace(/\btenkeyless\b/g, 'tkl')
    .replace(/\bfullsize\b/g, 'full-size')
}

function parseBoardListing(html: string): BoardLink[] {
  return [...html.matchAll(/<h3>\s*<a href="\/keyboards\/([a-z0-9]+(?:-[a-z0-9]+)*)">([^<>]+)<\/a>\s*<\/h3>/gi)]
    .map(([, slug, name]) => ({ slug, name }))
    .filter(({ slug }) => slug.length <= 100)
}

function readListing() {
  if (listing && Date.now() < listing.expires) return Promise.resolve(listing.boards)
  if (listingRequest) return listingRequest
  listingRequest = invoke<string>('source_request', { url: listingUrl })
    .then(parseBoardListing)
    .catch(() => [])
    .then((boards) => {
      listing = { boards, expires: Date.now() + (boards.length ? ttl : 60_000) }
      return boards
    })
    .finally(() => {
      listingRequest = undefined
    })
  return listingRequest
}

export function parseBoardPage(html: string, board: string): BoardSpecs | null {
  const titles = [...html.matchAll(/<h1(?:\s[^>]*)?>([^<>]+)<\/h1>/gi)]
  if (titles.length !== 1 || normalizeBoard(titles[0][1]) !== normalizeBoard(board)) return null
  const values = new Map<string, string | undefined>()
  for (const [, label, text] of html.matchAll(
    /<tr\b[^>]*>\s*<th\b[^>]*>([^<>]+)<\/th>\s*<td\b[^>]*>([^<>]+)<\/td>/gi,
  )) {
    const value = text.trim()
    values.set(label, !values.has(label) && !/^(?:not listed|unknown|n\/a|[-–—])$/i.test(value) ? value : undefined)
  }
  const specs: BoardSpecs = {}
  for (const [label, field] of Object.entries(fields)) {
    const value = values.get(label)
    if (value) specs[field] = field === 'layout' ? value.replace(/\s+\(.+\)$/, '') : value
  }
  specs.stockSwitches = values.get('Stock switches')
  return specs
}

function readCache(): Record<string, Entry> {
  try {
    return JSON.parse(localStorage.getItem(cacheKey) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

function readBoard(url: string, board: string) {
  const entry = readCache()[url]
  if (entry && Date.now() - entry.checked < ttl) return Promise.resolve(entry.specs)
  const active = pending.get(url)
  if (active) return active
  const lookup = invoke<string>('source_request', { url })
    .then((html) => parseBoardPage(html, board))
    .catch(() => null)
    .then((specs) => {
      try {
        const cache = readCache()
        delete cache[url]
        cache[url] = { checked: Date.now(), specs }
        localStorage.setItem(cacheKey, JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-128))))
      } catch {
        // Lookup still works when storage is unavailable.
      }
      return specs
    })
    .finally(() => pending.delete(url))
  pending.set(url, lookup)
  return lookup
}

export function fillBoardSpecs(build: Build, specs: BoardSpecs) {
  const added: Partial<Pick<Build, Field>> = {}
  for (const field of Object.values(fields)) {
    if (build[field] != null || !specs[field]) continue
    if (
      field === 'switchType' &&
      build.switches &&
      (!specs.stockSwitches || normalize(build.switches) !== normalize(specs.stockSwitches))
    )
      continue
    added[field] = specs[field]
  }
  return added
}

export async function lookupBoard(build: Build) {
  if (!isTauri() || !build.board || Object.values(fields).every((field) => build[field] != null)) return
  const name = normalizeBoard(build.board)
  if (!name.includes('-')) return
  const matches = new Set(
    (await readListing()).filter((board) => normalizeBoard(board.name) === name).map((board) => board.slug),
  )
  if (matches.size !== 1) return
  const url = listingUrl + '/' + [...matches][0]
  const specs = await readBoard(url, build.board)
  if (!specs) return
  const added = fillBoardSpecs(build, specs)
  if (Object.keys(added).length) return { url, added }
}

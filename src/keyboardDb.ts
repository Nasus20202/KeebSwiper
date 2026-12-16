import { invoke, isTauri } from '@tauri-apps/api/core'
import type { Build, DatabaseDetails } from './domain'

const listingUrl = 'https://keyboardb.com/keyboards'
const cacheKey = 'keebswiper.keyboardb.v2'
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
type BoardSpecs = Partial<Pick<Build, Field>> & { stockSwitches?: string; pageFields?: DatabaseDetails['fields'] }
type Entry = { checked: number; url: string; specs: BoardSpecs | null }
const pending = new Map<string, Promise<Entry | undefined>>()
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
  const pageFields = new Map<string, string | string[]>()
  for (const [, label, text] of html.matchAll(
    /<tr\b[^>]*>\s*<th\b[^>]*>((?:(?!<\/tr>)[\s\S])*?)<\/th>\s*<td\b[^>]*>((?:(?!<\/tr>)[\s\S])*?)<\/td>/gi,
  )) {
    const key = label.replace(/<[^>]*>/g, '').trim()
    const value = text
      .replace(/<br\b[^>]*>/gi, ' / ')
      .replace(/<[^>]*>/g, '')
      .trim()
    const previous = pageFields.get(key)
    pageFields.set(
      key,
      previous === undefined ? value : Array.isArray(previous) ? [...previous, value] : [previous, value],
    )
    values.set(key, !values.has(key) && !/^(?:not listed|unknown|n\/a|[-–—])$/i.test(value) ? value : undefined)
  }
  const specs: BoardSpecs = { pageFields: Object.fromEntries(pageFields) }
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

async function fetchBoard(name: string) {
  const matches = new Set(
    (await readListing()).filter((board) => normalizeBoard(board.name) === name).map((board) => board.slug),
  )
  if (matches.size !== 1) return
  const url = listingUrl + '/' + [...matches][0]
  const specs = await invoke<string>('source_request', { url })
    .then((html) => parseBoardPage(html, name))
    .catch(() => null)
  return { checked: Date.now(), url, specs }
}

function readBoard(name: string, includeDetails: boolean) {
  const entry = readCache()[name]
  if (entry && Date.now() - entry.checked < ttl && (!includeDetails || !entry.specs || entry.specs.pageFields))
    return Promise.resolve(entry)
  const active = pending.get(name)
  if (active) return active
  const lookup = fetchBoard(name)
    .then((fresh) => {
      if (!fresh?.specs && entry?.specs) return entry
      if (!fresh) return
      try {
        const cache = readCache()
        delete cache[name]
        cache[name] = fresh
        localStorage.setItem(cacheKey, JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-128))))
      } catch {
        // Lookup still works when storage is unavailable.
      }
      return fresh
    })
    .finally(() => pending.delete(name))
  pending.set(name, lookup)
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

export async function lookupBoard(build: Build, includeDetails = false) {
  if (!isTauri() || !build.board || (!includeDetails && Object.values(fields).every((field) => build[field] != null)))
    return
  const name = normalizeBoard(build.board)
  if (!name.includes('-')) return
  const entry = await readBoard(name, includeDetails)
  if (!entry?.specs) return
  const added = fillBoardSpecs(build, entry.specs)
  if (includeDetails && Object.keys(entry.specs.pageFields ?? {}).length) {
    return {
      url: entry.url,
      added,
      details: {
        id: entry.url,
        title: build.board + ' — product page',
        label: 'KeyboarDB',
        url: entry.url,
        fields: entry.specs.pageFields!,
      },
    }
  }
  if (Object.keys(added).length) return { url: entry.url, added }
}

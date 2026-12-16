import { invoke, isTauri } from '@tauri-apps/api/core'
import { matches, wholeDollarPrice, type Build, type Filters, type Recommendation } from './domain'

export type CatalogItem = Omit<Build, 'source'> & {
  kind: 'keyboard' | 'switch'
  aliases?: string[]
  rawPrice?: number
}

export const catalogPrice = (item: CatalogItem) => item.rawPrice ?? item.price

export function filterCatalog(items: CatalogItem[], filters: Filters) {
  const catalogFilters = { ...filters, soundOnly: false }
  return items.filter((item) => matches(item, catalogFilters, catalogPrice(item)))
}

const keyboardb = 'https://keyboardb.com/keyboards'
const keylabdb = 'https://www.keylabdb.com'
const day = 24 * 60 * 60 * 1000
const retryDelay = 10 * 60 * 1000
type Row = Record<string, unknown>
const catalogSources = ['KeyboarDB', 'KeyLabDB keyboards', 'KeyLabDB switches'] as const
type FetchOutcome = { time: number; status?: number; error?: string }
export type CatalogStatus = FetchOutcome & { source: (typeof catalogSources)[number]; count: number }
type Cache = {
  items: CatalogItem[]
  expires: number
  next?: number
  first?: number
  complete?: boolean
  outcome?: FetchOutcome
}
type Refresh = Omit<Cache, 'expires' | 'outcome'> & { retry?: number; error?: string }
type CatalogRequest = (url: string, retryFirstPage?: boolean) => Promise<string>
const pending = new Map<string, Promise<Cache>>()

function row(value: unknown): Row {
  return value && typeof value === 'object' ? (value as Row) : {}
}

function rows(value: unknown) {
  return Array.isArray(value) ? value.map(row) : []
}

function spec(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text && !/^(?:[-–—/]|n\/a|not listed|unknown|other)$/i.test(text) ? text : undefined
}

function measurement(value: unknown, unit: unknown, expected: string[]) {
  const number = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN
  return number > 0 && Number.isFinite(number) && typeof unit === 'string' && expected.includes(unit)
    ? number + ' ' + (unit === 'g' ? 'gf' : unit)
    : undefined
}

function layout(value: unknown) {
  const text = spec(value)
  if (!text) return
  if (/^(?:100%|full|full[- ]?size)$/i.test(text)) return 'Full-size'
  if (/^(?:tenkeyless|tkl)$/i.test(text)) return 'TKL'
  return (
    (
      {
        FortyPercent: '40%',
        SixtyPercent: '60%',
        SixtyFivePercent: '65%',
        SeventyFivePercent: '75%',
        NinetySixPercent: '96%',
      } as Record<string, string>
    )[text] ?? text
  )
}

function material(value: unknown) {
  const text = spec(value)
  return text && (/^alumini?um$/i.test(text) ? 'Aluminum' : text[0].toUpperCase() + text.slice(1))
}

function usd(value: unknown) {
  const parsed = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  return parsed > 0 && wholeDollarPrice(parsed) !== undefined ? parsed : undefined
}

export function parseKeyboarDB(html: string): CatalogItem[] {
  const data = html.match(/<script\s+type="application\/json"\s+id="kb-data">([\s\S]*?)<\/script>/)?.[1]
  if (!data) return []
  return rows(JSON.parse(data)).flatMap((entry) => {
    const slug = spec(entry.id)
    const name = spec(entry.n)
    if (!name || !slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return []
    const id = 'keyboardb:' + slug
    const url = keyboardb + '/' + slug
    const credit = 'KeyboarDB'
    const rawPrice = usd(entry.p)
    return [
      {
        id,
        kind: 'keyboard',
        credit,
        url,
        databaseDetails: [{ id, title: name, label: credit, url, fields: entry }],
        name,
        board: name,
        layout: layout(entry.ls),
        caseMaterial: material(entry.cm),
        switchType: spec(entry.sw),
        rawPrice,
        price: wholeDollarPrice(rawPrice),
      },
    ]
  })
}

export function parseKeyLabDB(payload: unknown, endpoint: 'keyboards' | 'switches', page: number) {
  const data = row(payload)
  const pagination = row(data.pagination)
  const next =
    typeof pagination.totalPages === 'number'
      ? pagination.totalPages > page
        ? page + 1
        : undefined
      : pagination.hasNext === true
        ? page + 1
        : undefined
  const items = rows(data[endpoint]).flatMap<CatalogItem>((entry) => {
    const identifier = spec(entry.id)
    const name = spec(entry.name)
    if (!identifier || !name || !/^[a-z0-9-]+$/i.test(identifier)) return []
    const id = 'keylabdb:' + endpoint + ':' + identifier
    const url = keylabdb + '/en/' + endpoint
    const credit = 'KeyLabDB'
    const common = {
      id,
      credit,
      url,
      name,
      databaseDetails: [{ id, title: name, label: credit, url, fields: entry }],
    }
    if (endpoint === 'switches') {
      return [
        {
          ...common,
          kind: 'switch',
          switches: name,
          switchType: spec(entry.switch_type),
          switchTypes: entry.silent === 'Yes' ? ['Silent'] : undefined,
          switchForce: measurement(entry.actuation_force, entry.actuation_force_unit, ['gf', 'g', 'cN']),
          switchTravel: measurement(entry.total_travel, entry.total_travel_unit, ['mm']),
          sound: spec(entry.sound),
        },
      ]
    }
    const stock = row(entry.default_switch)
    const maker = spec(entry.manufacturer)
    const model = spec(entry.model)
    const prices = rows(entry.keyboard_vendors)
      .filter((vendor) => vendor.price_currency === 'USD')
      .flatMap((vendor) => usd(vendor.price_amount) ?? [])
    const rawPrice = prices.length ? Math.min(...prices) : undefined
    return [
      {
        ...common,
        kind: 'keyboard',
        aliases: maker && model ? [maker + ' ' + model] : undefined,
        board: name,
        layout: layout(entry.layout),
        caseMaterial: material(entry.case_material),
        mount: spec(entry.mount_type),
        plate: material(entry.plate_material),
        switches: spec(stock.name),
        switchType: spec(stock.switch_type),
        keycapMaterial: spec(entry.keycap_material),
        keycapProfile: spec(entry.keycap_profile),
        rawPrice,
        price: wholeDollarPrice(rawPrice),
      },
    ]
  })
  return { items, next }
}

let database: Promise<IDBDatabase | undefined> | undefined

function catalogDatabase() {
  return (database ??= new Promise<IDBDatabase | undefined>((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(undefined)
    try {
      const open = indexedDB.open('keebswiper-catalog', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('catalog')
      open.onsuccess = () => resolve(open.result)
      open.onerror = open.onblocked = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  }))
}

async function catalogStorage(key: string, value?: Cache) {
  const db = await catalogDatabase()
  if (!db) return undefined
  try {
    return await new Promise<Cache | boolean | undefined>((resolve, reject) => {
      const tx = db.transaction('catalog', value ? 'readwrite' : 'readonly')
      const store = tx.objectStore('catalog')
      const request = value ? store.put(value, key) : store.get(key)
      tx.oncomplete = () => resolve(value ? true : request.result)
      tx.onabort = tx.onerror = reject
    })
  } catch {
    return undefined
  }
}

function cached(
  key: string,
  refresh: (
    last: Cache | undefined,
    save: (result: Refresh) => Promise<Cache>,
    request: CatalogRequest,
  ) => Promise<Refresh>,
  paginated = false,
) {
  const existing = pending.get(key)
  if (existing) return existing
  const storageKey = 'keebswiper.catalog.v3.' + key
  const request = (async () => {
    const stored = await catalogStorage(storageKey)
    let last = stored && typeof stored !== 'boolean' ? stored : undefined
    if (!last) {
      try {
        for (const version of [3, 2, 1]) {
          const older = JSON.parse(localStorage.getItem('keebswiper.catalog.v' + version + '.' + key) || 'null')
          if (!Array.isArray(older?.items)) continue
          last = { ...older, items: normalizeCachedPrices(older.items), expires: version === 3 ? older.expires : 0 }
          break
        }
      } catch {
        // Private storage can be unavailable.
      }
    }
    if (last?.outcome && (!paginated || last.complete !== undefined) && Date.now() < last.expires) return last
    let outcome: FetchOutcome | undefined
    let retryAfter = 0
    const fetchText: CatalogRequest = async (url, retryFirstPage) => {
      for (let attempt = 0; ; attempt++) {
        outcome = { time: Date.now() }
        retryAfter = 0
        let failure: unknown
        try {
          const response = await invoke<{ status: number; body: string; retryAfter?: string }>('source_request', {
            url,
            withStatus: true,
          })
          outcome.status = response.status
          if (response.status >= 200 && response.status < 300) return response.body
          failure = `HTTP ${response.status}`
          retryAfter = retryAfterMs(response.retryAfter)
        } catch (error) {
          failure = error
        }
        const transient =
          outcome.status === 429 ||
          (outcome.status !== undefined && outcome.status >= 500 && outcome.status < 600) ||
          failure === 'Could not connect to the source'
        if (!retryFirstPage || !transient || attempt >= 2 || retryAfter > 2_000) {
          outcome.error = errorText(failure)
          throw new Error(outcome.error)
        }
        await new Promise((resolve) => setTimeout(resolve, Math.max(retryAfter, 1_000 * 2 ** attempt)))
      }
    }
    const save = async ({ retry, error, ...result }: Refresh) => {
      if (error && outcome) outcome.error = error
      const value = { ...result, outcome, expires: Date.now() + (retry ?? (result.complete === false ? 0 : day)) }
      if (!(await catalogStorage(storageKey, value))) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(value))
        } catch {
          // Discovery still works without persistent storage.
        }
      }
      return value
    }
    const result = await refresh(last, save, fetchText).catch((error): Refresh => {
      if (outcome) outcome.error = errorText(error)
      return { items: last?.items ?? [], complete: false, retry: Math.max(retryDelay, retryAfter) }
    })
    if (result.retry !== undefined) result.retry = Math.max(result.retry, retryAfter)
    return save(result)
  })().finally(() => pending.delete(key))
  pending.set(key, request)
  return request
}

function retryAfterMs(value: string | undefined) {
  if (!value) return 0
  const delay = /^\d+$/.test(value) ? Number(value) * 1_000 : Date.parse(value) - Date.now()
  return Number.isFinite(delay) ? Math.max(0, delay) : 0
}

function errorText(error: unknown) {
  return error instanceof SyntaxError
    ? 'Invalid catalog JSON'
    : error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Could not load catalog'
}

function normalizeCachedPrices(items: CatalogItem[]) {
  return items.map((item) => {
    const price = wholeDollarPrice(item.price)
    return price === item.price ? item : { ...item, rawPrice: item.rawPrice ?? usd(item.price), price }
  })
}

export async function loadCatalog(
  onProgress?: (items: CatalogItem[]) => void,
  onStatus?: (status: CatalogStatus) => void,
): Promise<CatalogItem[]> {
  if (!isTauri()) return []
  const keylabPages = (endpoint: 'keyboards' | 'switches') =>
    cached(
      'keylabdb-' + endpoint,
      async (last, save, request) => {
        let page = last?.next ?? 1
        const first = last?.first ?? page
        const merged = new Map((last?.items ?? []).map((item) => [item.id, item]))
        for (let fetched = 1; ; fetched++) {
          try {
            const url = `${keylabdb}/api/${endpoint}?page=${page}&limit=20&sortBy=created_at&sortOrder=desc`
            const payload = JSON.parse(await request(url, page === 1 && fetched === 1))
            if (!Array.isArray(payload?.[endpoint])) throw new Error('Invalid KeyLabDB catalog page')
            const { items, next } = parseKeyLabDB(payload, endpoint, page)
            if (!items.length && (next || payload[endpoint].length || page === 1))
              throw new Error('Empty or invalid KeyLabDB catalog page')
            for (const item of items) merged.set(item.id, item)
            if (page < first && next === first) break
            if (next) page = next
            else if (page >= first && first > 1) page = 1
            else break
            if (fetched % 5 === 0) await save({ items: [...merged.values()], next: page, first, complete: false })
            await new Promise((resolve) => setTimeout(resolve, 250))
          } catch (error) {
            return {
              items: [...merged.values()],
              next: page,
              first,
              complete: false,
              retry: retryDelay,
              error: errorText(error),
            }
          }
        }
        return { items: [...merged.values()], complete: true }
      },
      true,
    )
  const groups: CatalogItem[][] = [[], [], []]
  const report = async (index: number, request: Promise<Cache>) => {
    const { items, outcome } = await request
    groups[index] = items
    if (outcome) onStatus?.({ source: catalogSources[index], count: items.length, ...outcome })
    onProgress?.(groups.flat())
  }
  await Promise.all([
    report(
      0,
      cached('keyboardb', async (_, __, request) => {
        const items = parseKeyboarDB(await request(keyboardb))
        if (!items.length) throw new Error('Empty KeyboarDB catalog')
        return { items }
      }),
    ),
    report(1, keylabPages('keyboards')).then(() => report(2, keylabPages('switches'))),
  ])
  return groups.flat()
}

function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\btenkeyless\b/g, 'tkl')
    .replace(/\bfullsize\b/g, 'full size')
}

function indexItems(items: CatalogItem[], kind: CatalogItem['kind'], matchModelCodes = false) {
  const records = new Map<string, Set<CatalogItem>>()
  for (const item of items) {
    if (item.kind !== kind) continue
    for (const name of [item.name, ...(item.aliases ?? [])]) {
      const key = normalize(name)
      if (!key.includes(' ') && !(matchModelCodes && /^(?=.{4,}$)(?=.*[a-z])(?=.*[0-9])[a-z0-9]+$/.test(key))) continue
      const group = records.get(key) ?? new Set<CatalogItem>()
      group.add(item)
      records.set(key, group)
    }
  }
  return records
}

function unambiguous(items?: Set<CatalogItem>) {
  if (!items || new Set([...items].map((item) => item.credit)).size !== items.size) return []
  return [...items]
}

function nameInText(text: string) {
  const padded = ' ' + normalize(text) + ' '
  return (name: string) => padded.includes(' ' + name + ' ')
}

function fromText(text: string, index: Map<string, Set<CatalogItem>>) {
  const names = [...index.keys()].filter(nameInText(text))
  const longest = names.filter(
    (name) => !names.some((other) => name !== other && (' ' + other + ' ').includes(' ' + name + ' ')),
  )
  return longest.length === 1 ? unambiguous(index.get(longest[0])) : []
}

export function catalogTitleMatcher(items: CatalogItem[]) {
  const names = [...indexItems(items, 'keyboard', true).keys()]
  return (title: string) => names.some(nameInText(title))
}

const boardFields = [
  'layout',
  'caseMaterial',
  'mount',
  'plate',
  'stabilizers',
  'keycapMaterial',
  'keycapProfile',
] as const
const switchFields = ['switchType', 'switchForce', 'switchTravel', 'sound'] as const

export function catalogEnricher(items: CatalogItem[]) {
  const boards = indexItems(items, 'keyboard')
  const switches = indexItems(items, 'switch')
  return (build: Build): Build => {
    const title = build.name.split(/\b(?:from|replaced|replacing)\s+my\s+old\s+/i)[0]
    const board = build.board ? unambiguous(boards.get(normalize(build.board))) : fromText(title, boards)
    const names = build.switches?.split(/[|;,]/) ?? []
    const part =
      names.length === 1
        ? unambiguous(switches.get(normalize(names[0].replace(/\s+\((?:linear|tactile|clicky|silent)\)$/i, ''))))
        : names.length
          ? []
          : fromText([build.name, build.blurb, build.flair].filter(Boolean).join('\n'), switches)
    if (!board.length && !part.length) return build
    const enriched = { ...build }
    const links = new Map((build.databaseLinks ?? []).map((link) => [link.url, link]))
    const fill = (
      records: CatalogItem[],
      fields: readonly ((typeof boardFields)[number] | (typeof switchFields)[number])[],
    ) => {
      for (const field of fields) {
        if (enriched[field] != null) continue
        const candidates = records.filter((record) => record[field])
        if (new Set(candidates.map((record) => normalize(record[field]!))).size === 1) {
          enriched[field] = candidates[0][field]
          for (const { url, credit } of candidates) links.set(url, { url, label: credit })
        }
      }
    }
    if (!enriched.board && board.length) {
      enriched.board = board[0].name
      for (const { url, credit } of board) links.set(url, { url, label: credit })
    }
    if (!enriched.switches && part.length) {
      enriched.switches = part[0].name
      for (const { url, credit } of part) links.set(url, { url, label: credit })
    }
    fill(board, boardFields)
    fill(part, switchFields)
    const details = new Map((build.databaseDetails ?? []).map((entry) => [entry.id, entry]))
    for (const record of [...board, ...part])
      for (const entry of record.databaseDetails ?? []) details.set(entry.id, entry)
    if (details.size) enriched.databaseDetails = [...details.values()]
    if (links.size) enriched.databaseLinks = [...links.values()]
    return enriched
  }
}

export function discoveryNames(items: CatalogItem[], ranked: Recommendation[], random = Math.random) {
  const byId = new Map(items.filter((item) => item.kind === 'keyboard').map((item) => [item.id, item.name]))
  const rated = ranked.filter((item) => item.reasons.length && byId.has(item.id)).slice(0, 8)
  const weights = rated.map((item) => Math.exp(8 * item.score))
  let pick = random() * weights.reduce((sum, weight) => sum + weight, 0)
  const index = weights.findIndex((weight) => (pick -= weight) < 0)
  const preferred = index < 0 ? undefined : byId.get(rated[index].id)
  const remaining = [
    ...new Map([...byId.values()].filter((name) => name !== preferred).map((name) => [normalize(name), name])).values(),
  ]
  const exploratory = remaining[Math.floor(random() * remaining.length)]
  return [preferred, exploratory].filter((name): name is string => Boolean(name))
}

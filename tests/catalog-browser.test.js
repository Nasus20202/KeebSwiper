import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import * as tauri from '@tauri-apps/api/core'
import { browseCatalog, CatalogBrowser } from '../src/CatalogBrowser'
import { catalogEnricher, filterCatalog, loadCatalog, parseKeyboarDB, parseKeyLabDB } from '../src/catalog'
import { defaultFilters, money } from '../src/domain'
import { Detail } from '../src/Panels'
import { rateCatalogItem, readProfile } from '../src/persistence'

vi.mock('@tauri-apps/api/core', { spy: true })

const board = {
  id: 'keyboardb:fixture',
  kind: 'keyboard',
  name: 'Fixture 75',
  credit: 'KeyboarDB',
  url: 'https://keyboardb.com/keyboards/fixture',
  layout: '75%',
  mount: 'Gasket',
  price: 120,
}
const keySwitch = {
  id: 'keylabdb:switches:fixture',
  kind: 'switch',
  name: 'Fixture Switch',
  credit: 'KeyLabDB',
  url: 'https://www.keylabdb.com/en/switches',
  switchType: 'Linear',
  switchTypes: ['Silent'],
  switchForce: '45 gf',
  switchTravel: '3.5 mm',
}
const items = [board, keySwitch]

describe('catalog browser', () => {
  it('combines case-insensitive search, known specs, and a price ceiling', () => {
    expect(
      browseCatalog(items, 'keyboard', 'fixture KEYBOARD', { layout: '75%', mount: 'Gasket', maxPrice: 120 }),
    ).toEqual([board])
    expect(browseCatalog(items, 'keyboard', 'fixture', { maxPrice: 119 })).toEqual([])
    expect(browseCatalog(items, 'switch', '', { maxPrice: 120 })).toEqual([])
    expect(
      browseCatalog(items, 'switch', 'fixture', { switchType: 'Silent', switchForce: '45 gf', switchTravel: '3.5 mm' }),
    ).toEqual([keySwitch])
    expect(browseCatalog(items, 'switch', '', { switchTravel: '4 mm' })).toEqual([])
  })

  it('shows the catalog controls and opens details with a database link and both reactions', () => {
    const noop = () => {}
    const browser = renderToStaticMarkup(
      createElement(CatalogBrowser, { items, loading: false, hidden: false, open: noop, native: true }),
    )
    expect(browser).toContain('Search catalog')
    expect(browser).toContain('Switches')
    expect(browser).toContain('Fixture 75')
    expect(browser).not.toContain('Fixture Switch')
    const detail = renderToStaticMarkup(
      createElement(Detail, {
        build: { ...keySwitch, source: 'Catalog' },
        back: noop,
        autoSound: false,
        catalogRating: { reaction: 'superLike', rate: noop },
      }),
    )
    expect(detail).toContain('https://www.keylabdb.com/en/switches')
    expect(detail).toContain('45 gf')
    expect(detail).toContain('aria-pressed="false">Like')
    expect(detail).toContain('aria-pressed="true">Super like')
  })

  it('explains why the catalog is empty in the web build', () => {
    const browser = renderToStaticMarkup(
      createElement(CatalogBrowser, { items: [], loading: false, hidden: false, open: () => {}, native: false }),
    )
    expect(browser).toContain('Use the desktop or mobile app.')
    expect(browser).not.toContain('Search catalog')
  })

  it('compares unrounded prices from both databases against the budget', () => {
    const keyboards = parseKeyboarDB(
      '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture","p":120.49}]</script>',
    )
    const keylab = parseKeyLabDB(
      {
        keyboards: [
          { id: 'fixture', name: 'Fixture', keyboard_vendors: [{ price_currency: 'USD', price_amount: '120.49' }] },
        ],
      },
      'keyboards',
      1,
    )
    expect(keyboards[0]).toMatchObject({ price: 120, rawPrice: 120.49 })
    expect(keylab.items[0]).toMatchObject({ price: 120, rawPrice: 120.49 })
    expect(browseCatalog([...keyboards, ...keylab.items], 'keyboard', '', { maxPrice: 120 })).toEqual([])
    expect(browseCatalog([...keyboards, ...keylab.items], 'keyboard', '', { maxPrice: 120.49 })).toHaveLength(2)
    expect(filterCatalog([...keyboards, ...keylab.items], { ...defaultFilters(), max: 120 })).toEqual([])
    expect(filterCatalog([...keyboards, ...keylab.items], { ...defaultFilters(), max: 120.49 })).toHaveLength(2)
    expect(money(keyboards[0].price)).toBe('$120')
  })

  it('rounds old fractional prices when restoring profile builds', () => {
    const build = { ...board, price: 120.51, source: 'Catalog' }
    const stored = { votes: [{ build, reaction: 'like' }], saved: [build], deck: { active: build, seen: [] } }
    const profile = readProfile({ getItem: () => JSON.stringify(stored) })
    expect(profile.votes[0].build.price).toBe(121)
    expect(profile.saved[0].price).toBe(121)
    expect(profile.deck.active.price).toBe(121)
  })

  it('retains old catalog entries and resumes the saved KeyLabDB page', async () => {
    const key = 'keebswiper.catalog.v2.keylabdb-keyboards'
    const cache = new Map([
      [key, JSON.stringify({ items: [{ ...board, price: 120.49 }], next: 5, expires: Date.now() + 60_000 })],
    ])
    vi.stubGlobal('localStorage', {
      getItem: (key) => cache.get(key) ?? null,
      setItem: (key, value) => cache.set(key, value),
    })
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockImplementation(async (_, { url }) => {
      if (!url.includes('/api/keyboards')) throw new Error('offline')
      if (new URL(url).searchParams.get('page') === '6') return { status: 429, body: '' }
      return {
        status: 200,
        body: JSON.stringify({ keyboards: [{ id: 'next-board', name: 'Next board' }], pagination: { totalPages: 8 } }),
      }
    })
    try {
      const catalog = await loadCatalog()
      expect(invoke).toHaveBeenCalledWith('source_request', {
        url: 'https://www.keylabdb.com/api/keyboards?page=5&limit=20&sortBy=created_at&sortOrder=desc',
        withStatus: true,
      })
      expect(catalog).toMatchObject([{ id: board.id, price: 120, rawPrice: 120.49 }, { name: 'Next board' }])
      const migrated = JSON.parse(cache.get(key.replace('.v2.', '.v3.')))
      expect(migrated).toMatchObject({ items: JSON.parse(JSON.stringify(catalog)), next: 6 })
    } finally {
      native.mockRestore()
      invoke.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('paces KeyLabDB requests to completion and caches more than 300 entries', async () => {
    const fixtures = Object.fromEntries(
      ['keyboards', 'switches'].map((kind) => [
        kind,
        JSON.parse(readFileSync(new URL(`./fixtures/keylabdb-${kind}.json`, import.meta.url), 'utf8')),
      ]),
    )
    const cache = new Map()
    const requests = []
    vi.useFakeTimers()
    vi.stubGlobal('localStorage', {
      getItem: (key) => cache.get(key) ?? null,
      setItem: (key, value) => cache.set(key, value),
    })
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockImplementation(async (_, { url }) => {
      const target = new URL(url)
      const kind = target.pathname.split('/').at(-1)
      if (!target.searchParams.has('page'))
        return {
          status: 200,
          body: '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture"}]</script>',
        }
      const page = Number(target.searchParams.get('page'))
      requests.push({ kind, page, time: Date.now() })
      const sample = fixtures[kind]
      const offset = (page - 1) * sample.pagination.limit
      return {
        status: 200,
        body: JSON.stringify({
          [kind]: Array.from(
            { length: Math.min(sample.pagination.limit, sample.pagination.total - offset) },
            (_, i) => ({
              ...sample[kind][i % sample[kind].length],
              id: `${page}-${i}`,
            }),
          ),
          pagination: sample.pagination,
        }),
      }
    })
    try {
      const progress = vi.fn()
      const promise = loadCatalog(progress)
      await vi.runAllTimersAsync()
      const catalog = await promise
      expect(catalog.filter(({ credit }) => credit === 'KeyboarDB')).toHaveLength(1)
      expect(progress).toHaveBeenNthCalledWith(1, [expect.objectContaining({ credit: 'KeyboarDB' })])
      for (const [kind, sample] of Object.entries(fixtures)) {
        const category = requests.filter((request) => request.kind === kind)
        expect(category.map(({ page }) => page)).toEqual(
          Array.from({ length: sample.pagination.totalPages }, (_, i) => i + 1),
        )
        expect(category.slice(1).every(({ time }, i) => time - category[i].time >= 250)).toBe(true)
        const stored = JSON.parse(cache.get('keebswiper.catalog.v3.keylabdb-' + kind))
        expect(stored).toMatchObject({ complete: true })
        expect(stored.next).toBeUndefined()
        expect(stored.items).toHaveLength(sample.pagination.total)
        expect(catalog.filter(({ id }) => id.startsWith('keylabdb:' + kind + ':'))).toHaveLength(
          sample.pagination.total,
        )
      }
      invoke.mockClear()
      expect(await loadCatalog()).toEqual(JSON.parse(JSON.stringify(catalog)))
      expect(invoke).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
      native.mockRestore()
      invoke.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('refreshes a legacy empty cache, backs off on a first-page 429 and records each catalog outcome', async () => {
    vi.useFakeTimers()
    const key = 'keebswiper.catalog.v3.keylabdb-keyboards'
    const cache = new Map([[key, JSON.stringify({ items: [], complete: true, expires: Date.now() + 60_000 })]])
    const attempted = []
    vi.stubGlobal('localStorage', {
      getItem: (key) => cache.get(key) ?? null,
      setItem: (key, value) => cache.set(key, value),
    })
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockImplementation(async (_, { url }) => {
      if (url.includes('keyboardb.com'))
        return {
          status: 200,
          body: '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture"}]</script>',
        }
      if (url.includes('/switches?')) return { status: 200, body: '<html>Checkpoint</html>' }
      attempted.push({ page: new URL(url).searchParams.get('page'), time: Date.now() })
      if (attempted.length === 1) return { status: 429, body: '' }
      if (attempted.length === 2) return { status: 503, body: '', retryAfter: '1' }
      return { status: 200, body: JSON.stringify({ keyboards: [{ id: 'recovered', name: 'Recovered keyboard' }] }) }
    })
    try {
      const status = vi.fn()
      const request = loadCatalog(undefined, status)
      await vi.runAllTimersAsync()
      expect((await request).map(({ name }) => name)).toEqual(['Fixture', 'Recovered keyboard'])
      expect(attempted.map(({ page }) => page)).toEqual(['1', '1', '1'])
      expect(attempted[1].time - attempted[0].time).toBe(1_000)
      expect(attempted[2].time - attempted[1].time).toBe(2_000)
      expect(status.mock.calls.flat()).toEqual([
        expect.objectContaining({ source: 'KeyboarDB', count: 1, status: 200 }),
        { source: 'KeyLabDB keyboards', count: 1, status: 200, time: attempted[2].time },
        expect.objectContaining({ source: 'KeyLabDB switches', count: 0, status: 200, error: 'Invalid catalog JSON' }),
      ])
      invoke.mockClear()
      const cachedStatus = vi.fn()
      await loadCatalog(undefined, cachedStatus)
      expect(invoke).not.toHaveBeenCalled()
      expect(cachedStatus.mock.calls).toEqual(status.mock.calls)
    } finally {
      native.mockRestore()
      invoke.mockRestore()
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('does not retry before Retry-After and preserves the first-page cursor and HTTP error', async () => {
    const cache = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key) => cache.get(key) ?? null,
      setItem: (key, value) => cache.set(key, value),
    })
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockResolvedValue({ status: 429, body: '', retryAfter: '1800' })
    try {
      const status = vi.fn()
      await loadCatalog(undefined, status)
      expect(invoke).toHaveBeenCalledTimes(3)
      expect(status).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'KeyLabDB keyboards', status: 429, error: 'HTTP 429', count: 0 }),
      )
      const stored = JSON.parse(cache.get('keebswiper.catalog.v3.keylabdb-keyboards'))
      expect(stored).toMatchObject({ next: 1, complete: false })
      expect(stored.expires - stored.outcome.time).toBeGreaterThanOrEqual(1_800_000)
    } finally {
      native.mockRestore()
      invoke.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('stores one updatable preference vote without changing the swipe deck', () => {
    const profile = readProfile({ getItem: () => null })
    const build = { ...keySwitch, source: 'Catalog' }
    const liked = rateCatalogItem(profile, build, 'like')
    expect(liked.votes).toEqual([{ build, reaction: 'like' }])
    expect(rateCatalogItem(liked, build, 'like')).toBe(liked)
    const superLiked = rateCatalogItem(liked, build, 'superLike')
    expect(superLiked.votes).toEqual([{ build, reaction: 'superLike' }])
    expect(superLiked.deck).toBe(profile.deck)
  })

  it('preserves and shows unmapped database fields on catalog entries and correlated posts', () => {
    const sample = JSON.parse(readFileSync(new URL('./fixtures/keylabdb-keyboards.json', import.meta.url), 'utf8'))
    const [item] = parseKeyLabDB(sample, 'keyboards', 1).items
    const [listed] = parseKeyboarDB(
      '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture Board","manufacturer":{"name":"Fixture Maker"},"polling_rate":1000}]</script>',
    )
    expect(item.databaseDetails[0].fields).toEqual(sample.keyboards[0])
    expect(listed.databaseDetails[0].fields).toMatchObject({
      manufacturer: { name: 'Fixture Maker' },
      polling_rate: 1000,
    })
    const correlated = catalogEnricher([item])({
      id: 'reddit:fixture',
      source: 'Reddit',
      credit: 'r/fixture',
      url: 'https://www.reddit.com/r/fixture',
      name: item.name,
    })
    for (const build of [correlated, { ...item, source: 'Catalog' }]) {
      const detail = renderToStaticMarkup(createElement(Detail, { build, back: () => {}, autoSound: false }))
      expect(detail).toContain('Database details')
      expect(detail).toContain('Manufacturer')
      expect(detail).toContain(sample.keyboards[0].manufacturer)
      expect(detail).toContain('https://www.keylabdb.com/en/keyboards')
    }
  })
})

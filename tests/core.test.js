import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DOMParser } from '@xmldom/xmldom'
import * as tauri from '@tauri-apps/api/core'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Deck } from '../src/Deck'
import { catalogEnricher, discoveryNames, filterCatalog, parseKeyboarDB, parseKeyLabDB } from '../src/catalog'
import { defaultFilters, matches } from '../src/domain'
import { initSync } from '../src/engine/generated/keeb_engine.js'
import { learn } from '../src/engine/model'
import { swipeGesture } from '../src/gestures'
import { fillBoardSpecs, lookupBoard, parseBoardPage } from '../src/keyboardDb'
import { Media } from '../src/Media'
import { ProfilePanel, Suggestions } from '../src/Panels'
import {
  addVote,
  canRememberDeckCard,
  readProfile,
  restoreDeckCard,
  undoVote,
  updateProfile,
  writeProfile,
} from '../src/persistence'
import { discoveryRelevance, relevantBuilds, relevantCard } from '../src/relevance'
import {
  defaultSources,
  fetchFeed,
  learnedQuery,
  manualSearchResults,
  mixBuilds,
  pagingTarget,
  parseInnerTubeShorts,
  parseRedditPosts,
  parseYouTubeShorts,
  sourceIncludesBuild,
} from '../src/sources'
import {
  subscribeToYouTubeErrors,
  youtubeEmbedUrl,
  youtubePlayerEvent,
  youtubePlayerOrigin,
} from '../src/youtubePlayer'

vi.mock('@tauri-apps/api/core', { spy: true })

const builds = [
  {
    id: 'one',
    name: '75% board',
    source: 'Reddit',
    layout: '75%',
    price: 120,
    sound: 'Thocky',
    url: 'https://www.reddit.com/r/CustomKeyboards/comments/one/',
  },
  { id: 'two', name: '65% board', source: 'Reddit', layout: '65%', price: 180, sound: 'Clacky' },
  { id: 'three', name: 'TKL board', source: 'YouTube Shorts', layout: 'TKL' },
]
const listing = (children, after) => ({ data: { after, children: children.map((data) => ({ data })) } })
const post = (id, data = {}) => ({
  id,
  title: 'Keyboard',
  permalink: '/r/CustomKeyboards/comments/' + id + '/',
  ...data,
})

it('retains channel descriptions and specs when a catalog query returns the same clip first', () => {
  const catalogClip = {
    ...builds[2],
    media: {
      type: 'embed',
      url: 'https://www.youtube-nocookie.com/embed/abcdefghijk',
      thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
    },
  }
  const channelClip = {
    ...builds[2],
    credit: '@FixtureChannel',
    blurb: 'Board: Keychron Q1 HE | Mount: Gasket',
    board: 'Keychron Q1 HE',
    mount: 'Gasket',
    media: { type: 'embed', url: catalogClip.media.url },
  }
  expect(mixBuilds([catalogClip, builds[0]], [channelClip])).toEqual([
    { ...channelClip, media: catalogClip.media },
    builds[0],
  ])
})

it('excludes over-budget and filtered layouts before ranking catalog candidates', () => {
  const filters = defaultFilters()
  filters.max = 150
  filters.exclude.layout = ['TKL']
  const catalog = [
    { ...builds[0], kind: 'keyboard' },
    { ...builds[1], kind: 'keyboard', price: 200 },
    { ...builds[2], kind: 'keyboard', price: 100 },
  ]
  expect(filterCatalog(catalog, filters).map((item) => item.id)).toEqual([builds[0].id])
})

it('keeps database keyboard and switch suggestions without playable media when video previews are required', () => {
  const filters = { ...defaultFilters(), soundOnly: true }
  const catalog = [
    { ...builds[0], kind: 'keyboard', media: undefined },
    { ...builds[1], kind: 'switch', media: undefined },
  ]
  expect(filterCatalog(catalog, filters)).toEqual(catalog)
  expect(catalog.some((item) => matches(item, filters))).toBe(false)
})

it('correlates keyboards and switches from public listings and sanitized KeyLabDB responses', () => {
  const payload = (kind) =>
    JSON.parse(readFileSync(new URL(`./fixtures/keylabdb-${kind}.json`, import.meta.url), 'utf8'))
  const keyboards = parseKeyLabDB(payload('keyboards'), 'keyboards', 1)
  const switches = parseKeyLabDB(payload('switches'), 'switches', 1)
  const keyboardb = parseKeyboarDB(
    '<script type="application/json" id="kb-data">[{"id":"keychron-q1-he","n":"Keychron Q1 HE","ls":"75%","cm":"aluminium","p":239.99}]</script>',
  )
  expect(keyboards.next).toBe(2)
  const catalog = [...keyboards.items, ...switches.items, ...keyboardb]
  const enrich = catalogEnricher(catalog)
  const result = enrich({
    ...builds[0],
    name: 'KBDfans Class60 V2 sound test',
    switches: 'Wingtree Nezuko Light (Tactile)',
  })
  expect(result).toMatchObject({
    board: 'Class60 V2',
    layout: '75%',
    mount: 'Top',
    switchForce: '38 gf',
    switchTravel: '4 mm',
    databaseLinks: [
      { label: 'KeyLabDB', url: 'https://www.keylabdb.com/en/keyboards' },
      { label: 'KeyLabDB', url: 'https://www.keylabdb.com/en/switches' },
    ],
  })
  expect(enrich({ ...builds[0], board: 'Keychron Q1', name: 'Keychron Q1 HE' }).caseMaterial).toBeUndefined()
  expect(enrich({ ...builds[0], name: 'Comparing Keychron Q1 HE with Class60 V2' }).board).toBeUndefined()
  const incidental = { ...builds[0], name: 'My new board', blurb: 'I upgraded from my old Keychron Q1 HE.' }
  expect(enrich(incidental)).toBe(incidental)
  const titleMention = { ...builds[0], name: 'I upgraded from my old Keychron Q1 HE' }
  expect(enrich(titleMention)).toBe(titleMention)
  expect(enrich({ ...builds[0], name: 'I replaced my old Keychron Q1 HE' }).board).toBeUndefined()
  expect(enrich({ ...builds[0], name: 'Replacing the switches in my Class60 V2' }).board).toBe('Class60 V2')
  expect(enrich({ ...builds[0], name: 'Replacing the keycaps on my Class60 V2' }).board).toBe('Class60 V2')
  expect(enrich({ ...incidental, board: 'Keychron Q1 HE' }).caseMaterial).toBe('Aluminum')
  expect(discoveryNames(catalog, [{ id: keyboardb[0].id, score: 0.7, reasons: ['Layout · 75%'] }], () => 0)).toEqual([
    'Keychron Q1 HE',
    'Class60 V2',
  ])
})

it.each([true, false])('renders YouTube playback for isTauri=%s', (native) => {
  const platform = vi.spyOn(tauri, 'isTauri').mockReturnValue(native)
  try {
    const build = {
      ...builds[2],
      url: 'https://www.youtube.com/shorts/abcdefghijk',
      media: {
        type: 'embed',
        url: 'https://www.youtube-nocookie.com/embed/abcdefghijk?playsinline=1',
        thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
      },
    }
    const html = renderToStaticMarkup(createElement(Media, { build, portrait: true, controls: true, autoSound: true }))
    expect(html).toContain('<iframe')
    expect(html).toContain('autoplay=1')
    expect(html).toContain('Play clip')
    expect(html).toContain('referrerPolicy="strict-origin-when-cross-origin"')
    expect(html).not.toContain('Open on YouTube')
  } finally {
    platform.mockRestore()
  }
})

it('sets the document origin and accepts errors only from the YouTube frame', () => {
  const embed = youtubePlayerOrigin + '/embed/abcdefghijk'
  const url = new URL(youtubeEmbedUrl(embed, 'https://tauri.localhost/path'))
  expect(url.searchParams.get('origin')).toBe('https://tauri.localhost')
  expect(url.searchParams.get('widget_referrer')).toBe('https://tauri.localhost')
  expect(url.searchParams.get('enablejsapi')).toBe('1')
  expect(new URL(youtubeEmbedUrl(embed, 'tauri://localhost')).searchParams.has('origin')).toBe(false)
  const source = { postMessage: vi.fn() }
  subscribeToYouTubeErrors(source)
  expect(source.postMessage).toHaveBeenCalledWith(
    JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'], id: 'keebswiper' }),
    youtubePlayerOrigin,
  )
  const message = { source, origin: youtubePlayerOrigin, data: JSON.stringify({ event: 'onError', info: 153 }) }
  expect(youtubePlayerEvent(message, source)).toBe('onError')
  expect(youtubePlayerEvent(message, {})).toBeUndefined()
  expect(youtubePlayerEvent({ ...message, origin: 'https://example.com' }, source)).toBeUndefined()
})

it('enriches only unknown specs from an exact KeyboarDB variant', () => {
  const html = readFileSync(new URL('./fixtures/keyboardb-keychron-q1-he.html', import.meta.url), 'utf8')
  const specs = parseBoardPage(html, 'keychron Q1-HE')
  expect(specs).toMatchObject({
    layout: '75%',
    mount: 'Gasket',
    caseMaterial: 'Aluminium',
    plate: 'Aluminum',
    switchType: 'TMR',
  })
  expect(parseBoardPage(html, 'Keychron Q1')).toBeNull()
  expect(specs.pageFields['Polling rate']).toBe('1000 Hz')
  const added = fillBoardSpecs({ ...builds[0], mount: 'Top', switches: 'Custom switches' }, specs)
  expect(added).toEqual({ caseMaterial: 'Aluminium', plate: 'Aluminum' })
})

it('resolves a variant through KeyboarDB even when the listing slug differs from the name', async () => {
  const base = 'https://keyboardb.com/keyboards'
  const url = base + '/razer-huntsman-v3-pro-tkl-8khz'
  const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
  const invoke = vi
    .spyOn(tauri, 'invoke')
    .mockResolvedValueOnce(
      `<h3><a href="/keyboards/razer-huntsman-v3-pro-tkl-8khz">Razer Huntsman V3 Pro Tenkeyless 8KHz</a></h3>
     <h3><a href="/keyboards/razer-huntsman-v3-pro">Razer Huntsman V3 Pro</a></h3>`,
    )
    .mockResolvedValueOnce(
      '<h1>Razer Huntsman V3 Pro Tenkeyless 8KHz</h1><tr><th scope="row">Switch type</th><td>Optical</td></tr>',
    )
  try {
    const build = { ...builds[0], board: 'Razer Huntsman V3 Pro TKL 8KHz' }
    await expect(lookupBoard(build)).resolves.toEqual({ url, added: { switchType: 'Optical' } })
    expect(invoke.mock.calls).toEqual([
      ['source_request', { url: base }],
      ['source_request', { url }],
    ])
    await expect(lookupBoard({ ...build, board: 'Razer Huntsman V3 Pro TKL' })).resolves.toBeUndefined()
    expect(invoke).toHaveBeenCalledTimes(2)
  } finally {
    native.mockRestore()
    invoke.mockRestore()
  }
})

it('uses fresh on-device board specs without consulting KeyboarDB', async () => {
  const url = 'https://keyboardb.com/keyboards/keychron-q1-he'
  const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
  const invoke = vi.spyOn(tauri, 'invoke').mockRejectedValue(new Error('offline'))
  const storage = {
    getItem: vi
      .fn()
      .mockReturnValue(JSON.stringify({ 'keychron-q1-he': { url, checked: Date.now(), specs: { mount: 'Gasket' } } })),
  }
  vi.stubGlobal('localStorage', storage)
  try {
    await expect(lookupBoard({ ...builds[0], board: 'Keychron Q1 HE' })).resolves.toEqual({
      url,
      added: { mount: 'Gasket' },
    })
    expect(invoke).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
    native.mockRestore()
    invoke.mockRestore()
  }
})

it('offers removal for saved builds that are no longer suggestions', () => {
  const html = renderToStaticMarkup(
    createElement(Suggestions, {
      model: { recommendations: [], affinities: [] },
      votedIds: new Set(),
      available: [],
      saved: [builds[0]],
      searchNotes: {},
    }),
  )
  expect(html).toContain('aria-label="Remove 75% board from saved builds"')
})

it('ranks explicit search results that the swipe deck excludes', () => {
  const strong = Array.from({ length: 6 }, (_, i) => ({ ...builds[0], name: 'Keychron Q1 HE', id: `strong-${i}` }))
  const weak = { ...builds[0], id: 'weak', name: 'It sounds thocky' }
  const unrated = { ...builds[0], id: 'unrated', name: 'My Q6' }
  const filtered = { ...builds[0], id: 'filtered', name: 'My Q6 Pro' }
  const eligible = [...strong, weak, unrated]
  expect(relevantBuilds(eligible, discoveryRelevance([]))).toEqual(strong)
  const available = manualSearchResults(eligible, [weak, unrated, filtered])
  const markup = renderToStaticMarkup(
    createElement(Suggestions, {
      model: learn([], available),
      votedIds: new Set(),
      available,
      saved: [],
      query: 'Q6',
      searchNotes: {},
    }),
  )
  expect(markup).toContain('It sounds thocky')
  expect(markup).toContain('My Q6')
  expect(markup).not.toContain('My Q6 Pro')
})

it('places the labeled search input and submit button in the same row', () => {
  const html = renderToStaticMarkup(
    createElement(Suggestions, { votedIds: new Set(), available: [], saved: [], query: 'keyboard', searchNotes: {} }),
  )
  expect(html).toContain('<label for="keyboard-search">Search for keyboards</label>')
  expect(html).toMatch(
    /<div class="keyboard-search-row"><input[^>]+id="keyboard-search"[^>]+><button[^>]+type="submit">Search<\/button><\/div>/,
  )
  expect(html).toContain('Clear search')
})

it.each([
  ['every provider is unavailable', { ok: false, status: 403 }, true],
  ['Reddit responds without matches', { ok: true, text: () => JSON.stringify(listing([])) }, false],
])('distinguishes Suggestions search outcomes when %s', async (_scenario, response, unavailable) => {
  const fetch = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetch)
  try {
    const query = 'keyboard'
    const feed = await fetchFeed(defaultSources(), new AbortController().signal, query)
    expect(fetch.mock.calls[0][0].pathname).toMatch(/\/search\.json$/)
    expect(feed.notes['YouTube Shorts']).toContain('Add an API key')
    expect(feed.builds).toEqual([])
    expect(feed.unavailable).toBe(unavailable)
    const html = renderToStaticMarkup(
      createElement(Suggestions, {
        model: { recommendations: [], affinities: [] },
        votedIds: new Set(),
        available: feed.builds,
        saved: [],
        query,
        searchNotes: feed.notes,
        sourcesUnavailable: feed.unavailable,
        openSources: vi.fn(),
      }),
    )
    if (unavailable) {
      expect(html).toContain('<h2>Search couldn’t run</h2>')
      expect(html).toContain('<button class="button primary">Open sources</button>')
      expect(html).not.toContain('No matching builds')
    } else {
      expect(html).toContain('<h2>No matching builds</h2>')
      expect(html).not.toContain('Open sources')
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([
  [false, 'required in browser'],
  [true, 'optional'],
])('labels the YouTube key correctly when isTauri is %s', (native, requirement) => {
  const platform = vi.spyOn(tauri, 'isTauri').mockReturnValue(native)
  try {
    const html = renderToStaticMarkup(
      createElement(ProfilePanel, {
        votes: [],
        sourceSettings: defaultSources(),
        notes: {},
        loading: false,
        catalogStatus: native
          ? [{ source: 'KeyLabDB keyboards', count: 0, time: Date.UTC(2026, 0, 1), status: 429, error: 'HTTP 429' }]
          : [],
      }),
    )
    expect(html).toContain('YouTube Data API key (' + requirement + ')')
    if (native) {
      expect(html).toContain('Catalog sources')
      expect(html).toContain('KeyLabDB keyboards')
      expect(html).toContain('0 entries')
      expect(html).toContain('HTTP 429')
      expect(html).toContain('2026-01-01T00:00:00.000Z')
    } else expect(html).not.toContain('Catalog sources')
  } finally {
    platform.mockRestore()
  }
})

beforeAll(() => {
  const bytes = readFileSync(new URL('../src/engine/generated/keeb_engine_bg.wasm', import.meta.url))
  initSync({ module: bytes })
})

describe('the deck', () => {
  it('uses defaults when accessing localStorage itself throws', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('Storage denied')
      },
    })
    try {
      const profile = readProfile()
      expect(profile.votes).toEqual([])
      expect(writeProfile(profile)).toBe(false)
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
      else delete globalThis.localStorage
    }
  })

  it('applies settings to the latest saved votes, not the stale tab snapshot', () => {
    let value
    const storage = {
      getItem: () => value,
      setItem: (_, next) => {
        value = next
      },
    }
    const stale = readProfile(storage)
    const vote = { build: builds[0], reaction: 'like' }
    updateProfile(stale, (profile) => ({ ...profile, votes: [vote] }), storage)
    updateProfile(stale, (profile) => ({ ...profile, autoSound: false }), storage)
    expect(readProfile(storage)).toMatchObject({ votes: [vote], autoSound: false })
  })

  it('retries after a failed storage write without losing that swipe or another tab’s swipe', () => {
    let value
    let blocked = false
    const storage = {
      getItem: () => value,
      setItem: (_, next) => {
        if (blocked) throw new Error('Storage quota exceeded')
        value = next
      },
    }
    const initial = readProfile(storage)
    writeProfile(initial, storage)
    blocked = true
    const vote = { build: builds[0], reaction: 'like' }
    const swipe = (profile) => ({ ...profile, votes: addVote(profile.votes, vote) })
    const inMemory = updateProfile(initial, swipe, storage)
    expect(inMemory.persistent).toBe(false)
    blocked = false
    const other = { build: builds[1], reaction: 'superLike' }
    writeProfile({ ...initial, votes: [other] }, storage)
    const retried = updateProfile(inMemory.profile, (profile) => ({ ...profile, autoSound: false }), storage, [swipe])
    expect(retried.persistent).toBe(true)
    expect(readProfile(storage)).toMatchObject({ votes: [other, vote], autoSound: false })
  })

  it('gives each direction a distinct action and ignores taps', () => {
    expect(swipeGesture(85, 10)).toBe('like')
    expect(swipeGesture(-85, 10)).toBe('reject')
    expect(swipeGesture(10, -85)).toBe('superLike')
    expect(swipeGesture(10, 85)).toBe('details')
    expect(swipeGesture(13, 23)).toBeUndefined()
  })

  it('excludes selected traits and filters unknown prices only when a cap is set', () => {
    const filters = defaultFilters()
    const build = builds[0]
    expect(matches(build, filters)).toBe(true)
    filters.exclude.layout.push(build.layout)
    expect(matches(build, filters)).toBe(false)
    const unknown = { ...build, layout: undefined, price: undefined }
    expect(matches(unknown, filters)).toBe(true)
    filters.max = 300
    expect(matches(unknown, filters)).toBe(false)
  })

  it('preserves likes, rejects and super likes after restoring the local profile', () => {
    const entries = new Map()
    const storage = { getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value) }
    const profile = readProfile(storage)
    for (const [index, reaction] of ['like', 'reject', 'superLike'].entries()) {
      profile.votes = addVote(profile.votes, { build: builds[index], reaction })
    }
    profile.votes = addVote(profile.votes, { build: builds[0], reaction: 'superLike' })
    expect(writeProfile(profile, storage)).toBe(true)
    expect(readProfile(storage).votes.map((vote) => vote.reaction)).toEqual(['like', 'reject', 'superLike'])
  })

  it('stores the current live card and previously seen IDs across reloads', () => {
    let value
    const storage = {
      getItem: () => value,
      setItem: (_, next) => {
        value = next
      },
    }
    const deck = { active: builds[1], seen: [builds[0].id, builds[1].id] }
    updateProfile(readProfile(storage), (profile) => ({ ...profile, deck }), storage)
    expect(readProfile(storage).deck).toEqual(deck)
  })

  it('keeps the vote when undo cannot restore the filtered card', () => {
    const profile = readProfile({ getItem: () => null })
    profile.votes = [{ build: builds[0], reaction: 'superLike' }]
    profile.filters.max = 50
    expect(undoVote(profile, builds[0])).toBe(profile)
    profile.filters.max = 150
    expect(undoVote(profile, builds[0])).toMatchObject({ votes: [], deck: { active: builds[0] } })
  })

  it('restores a persisted or undone card missing from a refreshed feed', () => {
    const profile = readProfile({ getItem: () => null })
    const [active, refreshed] = builds
    const resolve = (card) => [refreshed].find((item) => item.id === card.id) ?? card
    profile.deck.active = active
    expect(restoreDeckCard(profile, resolve)).toEqual(active)
    profile.votes = [{ build: active, reaction: 'like' }]
    expect(restoreDeckCard(profile, resolve)).toBeUndefined()
    const undone = undoVote(profile, active, resolve)
    expect(restoreDeckCard(undone, resolve)).toEqual(active)
    undone.filters.max = 50
    expect(restoreDeckCard(undone, resolve)).toBeUndefined()
    undone.filters.max = 150
    undone.sources.Reddit.enabled = false
    expect(restoreDeckCard(undone, resolve)).toBeUndefined()
  })

  it('does not restore or undo off-topic cards missing from the latest feed', () => {
    const profile = readProfile({ getItem: () => null })
    const relevant = { ...builds[0], name: 'Mode Sonnet build' }
    const offTopic = { ...relevant, name: 'My gaming desk tour' }
    const resolve = (card) => relevantCard(card, discoveryRelevance([]))
    profile.deck.active = relevant
    expect(restoreDeckCard(profile, resolve)).toEqual(relevant)
    profile.deck.active = offTopic
    expect(restoreDeckCard(profile, resolve)).toBeUndefined()
    profile.votes = [{ build: offTopic, reaction: 'like' }]
    expect(undoVote(profile, offTopic, resolve)).toBe(profile)
    profile.votes = [{ build: relevant, reaction: 'like' }]
    expect(restoreDeckCard(undoVote(profile, relevant, resolve), resolve)).toEqual(relevant)
  })

  it('keeps a saved model-only card when the feed loads before the catalog', () => {
    const profile = readProfile({ getItem: () => null })
    const saved = { ...builds[0], name: 'My Fixture 75' }
    const fallback = { ...builds[0], id: 'fallback', name: 'Keychron Q1 HE build' }
    const restore = (catalog) => restoreDeckCard(profile, (card) => relevantCard(card, discoveryRelevance(catalog)))
    profile.deck.active = saved
    expect(restore([])).toBeUndefined()
    expect(canRememberDeckCard(profile.deck.active.id, fallback.id, true)).toBe(false)

    const catalog = parseKeyboarDB(
      '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture 75"}]</script>',
    )
    expect(restore(catalog)).toEqual(saved)
    expect(canRememberDeckCard(profile.deck.active.id, saved.id, false)).toBe(false)
    expect(canRememberDeckCard(profile.deck.active.id, fallback.id, false)).toBe(true)
  })

  it('keeps the vote when a newly known layout would hide the restored card', () => {
    const profile = readProfile({ getItem: () => null })
    const vote = { build: { ...builds[0], layout: undefined }, reaction: 'superLike' }
    profile.votes = [vote]
    const resolve = (build) => ({ ...build, layout: 'TKL' })
    profile.filters.exclude.layout = ['TKL']
    expect(undoVote(profile, vote.build, resolve)).toBe(profile)
    profile.filters.exclude.layout = []
    expect(undoVote(profile, vote.build, resolve)).toMatchObject({
      votes: [],
      deck: { active: { id: vote.build.id, layout: 'TKL' } },
    })
  })

  it('filters both properties of silent linear switches and excludes static galleries from playable media', () => {
    const build = parseRedditPosts(
      listing([
        post('one', {
          title: 'Silent linear switches',
          gallery_data: { items: [{ media_id: 'a' }, { media_id: 'b' }] },
          media_metadata: { a: { s: { u: 'https://i.redd.it/a.jpg' } }, b: { s: { u: 'https://i.redd.it/b.jpg' } } },
        }),
      ]),
      'CustomKeyboards',
    )[0]
    expect(build.media).toEqual({ type: 'gallery', urls: ['https://i.redd.it/a.jpg', 'https://i.redd.it/b.jpg'] })
    for (const excluded of ['Silent', 'Linear']) {
      const filters = defaultFilters()
      filters.exclude.switchType = [excluded]
      expect(matches(build, filters)).toBe(false)
    }
    expect(matches(build, { ...defaultFilters(), soundOnly: true })).toBe(false)
  })
})

describe('configured sources', () => {
  it('keeps model comparisons relevant but leaves their catalog attribution ambiguous', () => {
    const catalog = parseKeyboarDB(
      '<script type="application/json" id="kb-data">[{"id":"one","n":"Fixture 75"},{"id":"two","n":"Sample 96"}]</script>',
    )
    const comparison = { ...builds[0], name: 'Fixture 75 vs Sample 96' }
    expect(relevantBuilds([comparison], discoveryRelevance(catalog))).toEqual([comparison])
    expect(catalogEnricher(catalog)(comparison)).toBe(comparison)
  })

  it('prefers catalog keyboard models and excludes generic Shorts and Reddit noise even in a short deck', () => {
    const fixture = readFileSync(new URL('./fixtures/youtube-innertube-shorts.json', import.meta.url), 'utf8')
    const [short] = parseInnerTubeShorts(JSON.parse(fixture)).builds
    const [unrelatedShort] = parseInnerTubeShorts(
      JSON.parse(fixture.replace('Keyboard sound comparison', 'My gaming desk tour')),
    ).builds
    const [namedShort] = parseInnerTubeShorts(
      JSON.parse(fixture.replace('Keyboard sound comparison', 'Keychron Q1 Pro sound test')),
    ).builds
    const catalog = parseKeyboarDB(
      '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture 75"}]</script>',
    )
    const titles = [
      ['model', 'My Fixture 75 desk setup'],
      ['desk', 'My keyboard desk setup'],
      ['sale', 'Fixture 75 for sale'],
      ['question', 'Should I buy a Fixture 75?'],
      ['meme', 'When you buy another keyboard', 'Meme'],
      ['description', 'My new gear'],
      ['weak', 'It sounds so thocky'],
    ]
    const reddit = parseRedditPosts(
      {
        data: {
          children: titles.map(([id, title, link_flair_text]) => ({
            data: {
              id,
              title,
              link_flair_text,
              selftext: 'Fixture 75 mechanical keyboard',
              permalink: `/r/MechanicalKeyboards/comments/${id}/`,
            },
          })),
        },
      },
      'MechanicalKeyboards',
    )
    const relevance = discoveryRelevance(catalog)
    expect(relevantBuilds([short, ...reddit, unrelatedShort], relevance).map(({ id }) => id)).toEqual(['reddit:model'])
    const strong = Array.from({ length: 6 }, (_, i) => ({ ...namedShort, id: `short-${i}` }))
    expect(relevantBuilds([...strong, ...reddit], relevance)).toEqual([reddit[0], ...strong])
  })

  it('loads and paginates native InnerTube Shorts, preserving available metadata', async () => {
    const fixture = readFileSync(new URL('./fixtures/youtube-innertube-shorts.json', import.meta.url), 'utf8')
    const [short] = parseInnerTubeShorts(JSON.parse(fixture)).builds
    expect(short).toMatchObject({
      id: 'youtube:abcdefghijk',
      name: 'Keyboard sound comparison',
      views: '2K views',
      media: { thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/oardefault.jpg' },
    })
    expect(short.duration).toBeUndefined()
    const continuation = {
      onResponseReceivedCommands: [
        {
          appendContinuationItemsAction: {
            continuationItems: [
              {
                videoRenderer: {
                  videoId: 'zyxwvutsrqp',
                  title: { runs: [{ text: 'A second Short' }] },
                  lengthText: { simpleText: '0:45' },
                  viewCountText: { simpleText: '123 views' },
                  navigationEndpoint: { reelWatchEndpoint: { videoId: 'zyxwvutsrqp' } },
                },
              },
            ],
          },
        },
      ],
    }
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi
      .spyOn(tauri, 'invoke')
      .mockResolvedValueOnce(fixture)
      .mockResolvedValueOnce(JSON.stringify(continuation))
    try {
      const config = defaultSources()
      config.Reddit.enabled = false
      const feed = await fetchFeed(config, new AbortController().signal, 'keyboard sounds')
      expect(feed.builds.map((build) => build.id)).toEqual(['youtube:abcdefghijk'])
      const page = await feed.more()
      expect(page.builds).toMatchObject([{ id: 'youtube:zyxwvutsrqp', duration: '0:45', views: '123 views' }])
      expect(page.more).toBeUndefined()
      expect(invoke.mock.calls).toEqual([
        ['youtube_shorts_search', { query: 'keyboard sounds', continuation: undefined }],
        ['youtube_shorts_search', { query: 'keyboard sounds', continuation: 'fixture-page-2' }],
      ])
    } finally {
      native.mockRestore()
      invoke.mockRestore()
    }
  })

  it('falls back to public-page search when native InnerTube is unavailable', async () => {
    const fixture = readFileSync(new URL('./fixtures/youtube-innertube-shorts.json', import.meta.url), 'utf8')
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi
      .spyOn(tauri, 'invoke')
      .mockRejectedValueOnce(new Error('HTTP 503'))
      .mockResolvedValueOnce('<script>var ytInitialData = ' + fixture + ';</script>')
    try {
      const config = defaultSources()
      config.Reddit.enabled = false
      const feed = await fetchFeed(config, new AbortController().signal, 'keyboard sounds')
      expect(feed.builds.map((build) => build.id)).toEqual(['youtube:abcdefghijk'])
      expect(invoke.mock.calls.map(([command]) => command)).toEqual(['youtube_shorts_search', 'source_request'])
    } finally {
      native.mockRestore()
      invoke.mockRestore()
    }
  })

  it('keeps InnerTube continuations on empty pages but stops after two consecutive follow-ups', async () => {
    const fixture = readFileSync(new URL('./fixtures/youtube-innertube-shorts.json', import.meta.url), 'utf8')
    const empty = (token) => ({
      contents: [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } } }],
    })
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockImplementation(async (command, { continuation }) => {
      if (command === 'source_request') return ''
      if (continuation === 'first-empty') return fixture
      const next = { 'fixture-page-2': 'page-3', 'page-3': 'page-4', 'page-4': 'page-5' }
      return JSON.stringify(empty(next[continuation] ?? 'first-empty'))
    })
    try {
      const config = defaultSources()
      config.Reddit.enabled = false
      const first = await fetchFeed(config, new AbortController().signal, 'keyboard sounds')
      expect(first.builds).toEqual([])
      const found = await first.more()
      expect(found.builds.map((build) => build.id)).toEqual(['youtube:abcdefghijk'])
      const emptyPage = await found.more()
      expect(emptyPage.builds).toEqual([])
      const secondEmptyPage = await emptyPage.more()
      expect(secondEmptyPage.builds).toEqual([])
      const lastPage = await secondEmptyPage.more()
      expect(lastPage.more).toBeUndefined()
      expect(
        invoke.mock.calls
          .filter(([command]) => command === 'youtube_shorts_search')
          .map(([, args]) => args.continuation),
      ).toEqual([undefined, 'first-empty', 'fixture-page-2', 'page-3', 'page-4'])
    } finally {
      native.mockRestore()
      invoke.mockRestore()
    }
  })

  it('keeps posts and restored cards from an aggregate Reddit feed', () => {
    for (const aggregate of ['all', 'popular']) {
      const sources = defaultSources()
      sources.Reddit.input = 'r/' + aggregate
      const [card] = parseRedditPosts(listing([post('one')]), aggregate)
      expect(card.url).toContain('/r/CustomKeyboards/')
      expect(sourceIncludesBuild(sources, card)).toBe(true)
      const restored = JSON.parse(JSON.stringify(card))
      expect(sourceIncludesBuild(sources, restored)).toBe(true)
      sources.Reddit.input = 'BudgetKeebs'
      expect(sourceIncludesBuild(sources, restored)).toBe(false)
    }
  })
  it('does not keep a cached Reddit card after its subreddit is removed', () => {
    const sources = defaultSources()
    sources.Reddit.input = '/r/customkeyboards, BudgetKeebs'
    expect(sourceIncludesBuild(sources, builds[0])).toBe(true)
    sources.Reddit.input = 'BudgetKeebs'
    expect(sourceIncludesBuild(sources, builds[0])).toBe(false)
  })
  it('continues a filtered-out manual search even while unrelated cards fill the base deck', () => {
    const base = { builds, notes: {} }
    const search = { builds: [builds[2]], notes: {}, more: async () => base }
    const filters = defaultFilters()
    filters.exclude.layout.push('TKL')
    expect(pagingTarget(3, search.builds.filter((build) => matches(build, filters)).length, base, search)).toBe(
      'search',
    )
    expect(pagingTarget(3, undefined, base, search)).toBeUndefined()
  })
  it('takes Shorts lockups only and rejects lookalike thumbnail hostnames', () => {
    const contents = [
      { videoRenderer: { videoId: 'zyxwvutsrqp' } },
      {
        shortsLockupViewModel: {
          overlayMetadata: { primaryText: { content: 'Electrocapacitive switches' } },
          onTap: {
            innertubeCommand: {
              reelWatchEndpoint: {
                videoId: 'abcdefghijk',
                thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com.example.org/one.jpg' }] },
              },
            },
          },
        },
      },
    ]
    const shorts = parseYouTubeShorts('<script>var ytInitialData = ' + JSON.stringify({ contents }) + ';</script>')
    expect(shorts).toHaveLength(1)
    expect(shorts[0]).toMatchObject({ source: 'YouTube Shorts', switchType: 'Electrocapacitive' })
    expect(shorts[0].media.thumbnail).toBeUndefined()
  })

  it('takes first-party Reddit media and learns only traits stated in the post', () => {
    const first = {
      id: 'one',
      title: '65% board, linear switches and thocky',
      permalink: '/r/CustomKeyboards/comments/test/',
      url: 'https://i.redd.it/keyboard.jpg',
    }
    const builds = parseRedditPosts(
      { data: { children: [{ data: first }, { data: { ...first, id: 'two', over_18: true } }] } },
      'CustomKeyboards',
    )
    expect(builds).toHaveLength(1)
    expect(builds[0]).toMatchObject({ layout: '65%', switchType: 'Linear', sound: 'Thocky', media: { type: 'image' } })
    expect(builds[0].stabilizers).toBeUndefined()
  })

  it('shows source failures without manufacturing fallback builds', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }))
    try {
      const settings = defaultSources()
      settings['YouTube Shorts'].enabled = true
      settings.youtubeKey = 'test'
      const feed = await fetchFeed(settings, new AbortController().signal)
      expect(feed.builds).toEqual([])
      expect(feed.notes.Reddit).toContain('blocked')
      expect(feed.notes['YouTube Shorts']).toContain('unavailable')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('shows separate Reddit and browser YouTube reasons when the deck cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }))
    try {
      const feed = await fetchFeed(defaultSources(), new AbortController().signal)
      const markup = renderToStaticMarkup(createElement(Deck, { status: Object.values(feed.notes), loading: false }))
      expect(markup).toContain('<h2>No cards could be loaded</h2>')
      expect(markup).toContain('<p>Reddit: Requests from this network were blocked.</p>')
      expect(markup).toContain(
        '<p>YouTube: Add an API key in Sources to use it in this browser, or use the desktop or mobile app.</p>',
      )
      expect(markup).toContain('Open sources')
      expect(markup).toContain('Refresh')
      expect(markup).toContain('Search more')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('searches enabled Reddit communities and follows the returned cursor', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, text: () => JSON.stringify(listing([post('one')], 't3_one')) })
      .mockResolvedValueOnce({ ok: true, text: () => JSON.stringify(listing([post('two')])) })
    vi.stubGlobal('fetch', fetch)
    try {
      const settings = defaultSources()
      settings.Reddit.input = 'CustomKeyboards'
      settings['YouTube Shorts'].enabled = false
      const query = learnedQuery([
        { feature: 'Layout · 75%', weight: 1 },
        { feature: 'Sound · Thocky', weight: 0.6 },
        { feature: 'Switch type · Clicky', weight: -0.5 },
      ])
      const feed = await fetchFeed(settings, new AbortController().signal, query)
      expect(fetch.mock.calls[0][0].pathname).toBe('/r/CustomKeyboards/search.json')
      expect(fetch.mock.calls[0][0].searchParams.get('q')).toBe('75% thocky mechanical keyboard')
      expect(feed.builds[0].id).toBe('reddit:one')
      const next = await feed.more()
      expect(fetch.mock.calls[1][0].searchParams.get('after')).toBe('t3_one')
      expect(next.builds[0].id).toBe('reddit:two')
      expect(next.more).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each(['', 'gasket'])(
    'loads images, galleries and videos in native Reddit discovery for query "%s"',
    async (query) => {
      const fixture = readFileSync(new URL('./fixtures/reddit-media-listing.json', import.meta.url), 'utf8')
      const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
      const invoke = vi.spyOn(tauri, 'invoke').mockResolvedValue({ status: 200, body: fixture })
      try {
        const config = defaultSources()
        config.Reddit.input = 'CustomKeyboards'
        config['YouTube Shorts'].enabled = false
        const feed = await fetchFeed(config, new AbortController().signal, query)
        const [command, { url }] = invoke.mock.calls[0]
        expect(command).toBe('source_request')
        expect(new URL(url).pathname).toBe('/r/CustomKeyboards/' + (query ? 'search' : 'hot') + '.json')
        expect(new URL(url).searchParams.get('q')).toBe(query || null)
        expect(feed.builds.map(({ media }) => media)).toEqual([
          { type: 'image', url: 'https://i.redd.it/example-image.jpg' },
          {
            type: 'gallery',
            urls: [
              'https://i.redd.it/gallery-first.jpg',
              'https://preview.redd.it/gallery-second.jpg?width=640&format=pjpg',
            ],
          },
          {
            type: 'video',
            url: 'https://v.redd.it/example/DASH_720.mp4',
            hls: 'https://v.redd.it/example/HLSPlaylist.m3u8',
          },
        ])
      } finally {
        invoke.mockRestore()
        native.mockRestore()
      }
    },
  )

  it.each(['', 'gasket'])('loads Atom media after both native JSON endpoints fail for "%s"', async (query) => {
    const body = readFileSync(new URL('./fixtures/reddit-media-feed.xml', import.meta.url), 'utf8')
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi
      .spyOn(tauri, 'invoke')
      .mockRejectedValueOnce('HTTP 403')
      .mockRejectedValueOnce('HTTP 302')
      .mockResolvedValueOnce({ status: 200, body })
    vi.stubGlobal('DOMParser', DOMParser)
    try {
      const config = defaultSources()
      config.Reddit.input = 'CustomKeyboards'
      config['YouTube Shorts'].enabled = false
      const feed = await fetchFeed(config, new AbortController().signal, query)
      const attempted = invoke.mock.calls.map(([, { url }]) => new URL(url))
      expect(attempted.map((url) => url.hostname)).toEqual(['www.reddit.com', 'old.reddit.com', 'www.reddit.com'])
      expect(attempted[2].pathname).toBe('/r/CustomKeyboards/' + (query ? 'search/' : '') + '.rss')
      expect(attempted[2].searchParams.get('q')).toBe(query || null)
      expect(feed.builds.map((build) => build.media)).toEqual([
        {
          type: 'gallery',
          urls: [
            'https://i.redd.it/example-image.jpg',
            'https://preview.redd.it/example-second.jpg?width=640&format=pjpg',
          ],
        },
        {
          type: 'video',
          url: 'https://v.redd.it/example/HLSPlaylist.m3u8',
          hls: 'https://v.redd.it/example/HLSPlaylist.m3u8',
        },
        { type: 'image', url: 'https://preview.redd.it/example-video.jpg' },
      ])
      expect(feed.redditAttempts).toContain(
        `old.reddit.com/r/CustomKeyboards/${query ? 'search' : 'hot'}.json (HTTP 302)`,
      )
      expect(feed.redditAttempts).toContain(attempted[2].host + attempted[2].pathname + ' (HTTP 200)')
      expect(feed.builds.find(({ id }) => id === 'reddit:fixturevideo')).toMatchObject({
        board: 'Keychron Q1 HE',
        keycaps: 'GMK Dots',
        switches: 'Oil King',
      })
    } finally {
      vi.unstubAllGlobals()
      invoke.mockRestore()
      native.mockRestore()
    }
  })

  it('stops native fallback requests when Reddit rate-limits the current listing', async () => {
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockRejectedValue('HTTP 429')
    try {
      const config = defaultSources()
      config.Reddit.input = 'CustomKeyboards'
      config.redditMirrors = ''
      config['YouTube Shorts'].enabled = false
      const feed = await fetchFeed(config, new AbortController().signal)
      expect(invoke).toHaveBeenCalledTimes(1)
      expect(feed.redditAttempts).toEqual(['www.reddit.com/r/CustomKeyboards/hot.json (HTTP 429)'])
    } finally {
      invoke.mockRestore()
      native.mockRestore()
    }
  })

  it('tries mirror RSS after direct Reddit rate-limits without using another direct endpoint', async () => {
    const body = readFileSync(new URL('./fixtures/redlib-hot-feed.xml', import.meta.url), 'utf8')
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi
      .spyOn(tauri, 'invoke')
      .mockRejectedValueOnce('HTTP 429')
      .mockResolvedValueOnce({ status: 200, body })
    vi.stubGlobal('DOMParser', DOMParser)
    try {
      const config = defaultSources()
      config.Reddit.input = 'MechanicalKeyboards'
      config['YouTube Shorts'].enabled = false
      const feed = await fetchFeed(config, new AbortController().signal)
      expect(invoke).toHaveBeenCalledTimes(2)
      expect(invoke).toHaveBeenNthCalledWith(2, 'reddit_mirror_request', {
        host: 'redlib.hbubli.cc',
        mirrorHosts: ['redlib.hbubli.cc', 'redlib.reallyaweso.me', 'redlib.utilibre.org'],
        subreddit: 'MechanicalKeyboards',
        rss: true,
      })
      expect(feed.redditAttempts).toEqual([
        'www.reddit.com/r/MechanicalKeyboards/hot.json (HTTP 429)',
        'redlib.hbubli.cc/r/MechanicalKeyboards/hot.rss (HTTP 200)',
      ])
      expect(feed.builds).toMatchObject([
        {
          id: 'reddit:fixturephoto',
          url: 'https://www.reddit.com/r/MechanicalKeyboards/comments/fixturephoto/fixture_board/',
          media: { type: 'image', url: 'https://i.redd.it/fixture-board.jpeg' },
          board: 'Keychron Q1 HE',
          keycaps: 'GMK Dots',
        },
        {
          id: 'reddit:fixturepreview',
          media: { type: 'image', url: 'https://preview.redd.it/fixture-preview.jpeg?width=640&format=pjpg' },
        },
        {
          id: 'reddit:fixturephotos',
          board: 'Keychron Q1 HE',
          switches: 'Oil King',
          media: {
            type: 'gallery',
            urls: ['https://preview.redd.it/fixture-first.jpeg', 'https://preview.redd.it/fixture-second.jpeg'],
          },
        },
        {
          id: 'reddit:fixturevideo',
          media: {
            type: 'video',
            url: 'https://v.redd.it/fixturevideo/CMAF/480.mp4',
            hls: 'https://v.redd.it/fixturevideo/HLSPlaylist.m3u8',
          },
        },
      ])
      expect(feed.more).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
      invoke.mockRestore()
      native.mockRestore()
    }
  })

  it('tries RSS then HTML per configured mirror after direct Reddit fails', async () => {
    const body = readFileSync(new URL('./fixtures/redlib-hot-listing.html', import.meta.url), 'utf8')
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi
      .spyOn(tauri, 'invoke')
      .mockRejectedValueOnce('HTTP 403')
      .mockRejectedValueOnce('HTTP 302')
      .mockRejectedValueOnce('HTTP 404')
      .mockRejectedValueOnce('HTTP 404')
      .mockRejectedValueOnce('HTTP 403')
      .mockRejectedValueOnce('HTTP 404')
      .mockResolvedValueOnce({ status: 200, body })
    vi.stubGlobal('document', {
      createElement: () => ({
        set innerHTML(value) {
          this.content = new DOMParser({ onError: () => {} }).parseFromString(value, 'text/html')
        },
      }),
    })
    try {
      const config = defaultSources()
      config.Reddit.input = 'MechanicalKeyboards'
      config.redditMirrors = 'mirror.example, https://ignored.example/path, redlib.utilibre.org'
      config['YouTube Shorts'].enabled = false
      const feed = await fetchFeed(config, new AbortController().signal, 'switch test')
      expect(feed.redditAttempts).toEqual([
        'www.reddit.com/r/MechanicalKeyboards/search.json (HTTP 403)',
        'old.reddit.com/r/MechanicalKeyboards/search.json (HTTP 302)',
        'www.reddit.com/r/MechanicalKeyboards/search/.rss (HTTP 404)',
        'mirror.example/r/MechanicalKeyboards/hot.rss (HTTP 404)',
        'mirror.example/r/MechanicalKeyboards/hot (HTTP 403)',
        'redlib.utilibre.org/r/MechanicalKeyboards/hot.rss (HTTP 404)',
        'redlib.utilibre.org/r/MechanicalKeyboards/hot (HTTP 200)',
      ])
      expect(invoke.mock.calls.slice(3).every(([, input]) => !('bearer' in input))).toBe(true)
      expect(feed.builds).toMatchObject([
        {
          id: 'reddit:fixturegallery',
          name: 'Fixture gallery preview',
          media: { type: 'image', url: 'https://preview.redd.it/fixture-gallery.jpeg?width=140&height=140' },
        },
        {
          id: 'reddit:fixtureclip',
          board: 'Keychron Q1 HE',
          switches: 'Oil King',
          media: {
            type: 'video',
            url: 'https://v.redd.it/fixturevideo/CMAF/480.mp4',
            hls: 'https://v.redd.it/fixturevideo/HLSPlaylist.m3u8',
          },
        },
        {
          id: 'reddit:fixturecdn',
          media: { type: 'image', url: 'https://i.redd.it/fixture-cdn.jpg' },
        },
      ])
    } finally {
      vi.unstubAllGlobals()
      invoke.mockRestore()
      native.mockRestore()
    }
  })

  it('explains native Reddit OAuth failure even if the public listing is also blocked', async () => {
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockRejectedValue('HTTP 403')
    try {
      const config = defaultSources()
      config.Reddit.input = 'CustomKeyboards'
      config.redditClientId = 'fixture-client'
      config['YouTube Shorts'].enabled = false
      const feed = await fetchFeed(config, new AbortController().signal)
      expect(invoke).toHaveBeenNthCalledWith(1, 'reddit_access_token', {
        clientId: 'fixture-client',
        deviceId: 'DO_NOT_TRACK_THIS_DEVICE',
      })
      expect(invoke).toHaveBeenNthCalledWith(2, 'source_request', expect.objectContaining({ bearer: undefined }))
      expect(feed.notes.Reddit).toContain('Reddit OAuth unavailable (HTTP 403); trying public listings.')
      expect(feed.notes.Reddit).toContain('Requests from this network were blocked.')
    } finally {
      invoke.mockRestore()
      native.mockRestore()
    }
  })

  it('reuses the device ID while caching and refreshing an approved Reddit app token', async () => {
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    })
    let time = 1_000
    let issued = 0
    const now = vi.spyOn(Date, 'now').mockImplementation(() => time)
    const invoke = vi
      .spyOn(tauri, 'invoke')
      .mockImplementation(async (command) =>
        command === 'reddit_access_token'
          ? { access_token: 'fixture-token-' + ++issued, expires_in: 120 }
          : { status: 200, body: JSON.stringify(listing([])) },
      )
    try {
      const config = defaultSources()
      config.Reddit.input = 'CustomKeyboards'
      config.redditClientId = 'approved-fixture'
      config['YouTube Shorts'].enabled = false
      const signal = new AbortController().signal
      const first = await fetchFeed(config, signal)
      await fetchFeed(config, signal, 'gasket')
      time += 61_000
      await fetchFeed(config, signal)
      const grants = invoke.mock.calls.filter(([command]) => command === 'reddit_access_token')
      expect(grants).toEqual([
        ['reddit_access_token', { clientId: 'approved-fixture', deviceId: expect.stringMatching(/^[a-f0-9]{32}$/) }],
        grants[0],
      ])
      expect(
        invoke.mock.calls
          .filter(([command]) => command === 'source_request')
          .map(([, args]) => [new URL(args.url).origin, new URL(args.url).pathname, args.bearer]),
      ).toEqual([
        ['https://oauth.reddit.com', '/r/CustomKeyboards/hot', 'fixture-token-1'],
        ['https://oauth.reddit.com', '/r/CustomKeyboards/search', 'fixture-token-1'],
        ['https://oauth.reddit.com', '/r/CustomKeyboards/hot', 'fixture-token-2'],
      ])
      expect(first.redditAttempts).toEqual(['oauth.reddit.com/r/CustomKeyboards/hot (HTTP 200)'])
    } finally {
      invoke.mockRestore()
      now.mockRestore()
      native.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('loads the native channel feed even when the optional YouTube API search succeeds', async () => {
    const native = vi.spyOn(tauri, 'isTauri').mockReturnValue(true)
    const invoke = vi.spyOn(tauri, 'invoke').mockImplementation(async (_, { url }) => {
      if (url.includes('googleapis'))
        return JSON.stringify({
          items: [{ id: { videoId: 'abcdefghijk' }, snippet: { title: 'API result' } }],
          nextPageToken: 'page2',
        })
      if (url.includes('videos.xml')) return ''
      const contents = {
        shortsLockupViewModel: {
          overlayMetadata: { primaryText: { content: 'Channel Short' } },
          onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 'zyxwvutsrqp' } } },
        },
      }
      return '<script>var ytInitialData = ' + JSON.stringify({ contents }) + ';</script>'
    })
    try {
      const config = defaultSources()
      config.Reddit.enabled = false
      config.youtubeChannels = 'UCabcdefghijklmnopqrstuv'
      config.youtubeKey = 'test'
      const result = await fetchFeed(config, new AbortController().signal)
      expect(result.builds.map((build) => build.name)).toEqual(['Channel Short', 'API result'])
      expect(invoke.mock.calls.some(([command]) => command === 'youtube_shorts_search')).toBe(false)
      expect(invoke.mock.calls.some(([, { url }]) => url.includes('/feeds/videos.xml'))).toBe(true)
      expect(result.more).toBeTypeOf('function')
    } finally {
      invoke.mockRestore()
      native.mockRestore()
    }
  })

  it('keeps the source clip, its Reddit audio manifest and the video fallback', () => {
    const [build] = parseRedditPosts(
      listing([
        post('video', {
          media: {
            reddit_video: {
              fallback_url: 'https://v.redd.it/keyb/DASH_720.mp4',
              hls_url: 'https://v.redd.it/keyb/HLSPlaylist.m3u8',
            },
          },
        }),
      ]),
      'CustomKeyboards',
    )
    expect(build.media).toMatchObject({
      type: 'video',
      hls: 'https://v.redd.it/keyb/HLSPlaylist.m3u8',
      url: 'https://v.redd.it/keyb/DASH_720.mp4',
    })
    expect(matches(build, { ...defaultFilters(), soundOnly: true })).toBe(true)
  })
})

it('runs the actual Rust/WASM model and returns a personalized live ranking', () => {
  const neutral = learn([], builds)
  expect(neutral.affinities).toEqual([])
  const updated = learn([{ build: builds[0], reaction: 'superLike' }], builds)
  expect(updated.recommendations[0]).toMatchObject({ id: builds[0].id })
  expect(updated.recommendations[0].score).toBeGreaterThan(neutral.recommendations[0].score)
  expect(updated.affinities.some((item) => item.feature === 'Sound · Thocky')).toBe(true)
})

it('ranks only unvoted personalized suggestions while preserving explicit search results', () => {
  const votes = [
    { build: builds[0], reaction: 'like' },
    { build: builds[1], reaction: 'superLike' },
    { build: builds[2], reaction: 'reject' },
  ]
  const available = [
    ...builds.map((build) => ({ ...build, name: 'Updated ' + build.name })),
    { id: 'neutral', name: 'Unvoted neutral' },
    { id: 'similar', name: 'Unvoted 65%', layout: '65%', sound: 'Clacky' },
  ]
  const props = {
    model: learn(votes, available),
    votedIds: new Set(votes.map(({ build }) => build.id)),
    available,
    saved: [],
    searchNotes: {},
  }
  const render = (query) => renderToStaticMarkup(createElement(Suggestions, { ...props, query }))
  const personalized = render('')
  expect(personalized.match(/<h2>[^<]+<\/h2>/g)).toEqual(['<h2>Unvoted 65%</h2>', '<h2>Unvoted neutral</h2>'])
  expect(render('keyboard')).toContain('<h2>Updated 65% board</h2>')
})

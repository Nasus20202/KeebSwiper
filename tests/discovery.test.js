import { readFileSync } from 'node:fs'
import { DOMParser } from '@xmldom/xmldom'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { parseKeyboarDB } from '../src/catalog'
import { Deck } from '../src/Deck'
import { initSync } from '../src/engine/generated/keeb_engine.js'
import { swipeGesture } from '../src/gestures'
import { discoveryRelevance, relevantBuilds, relevantCard } from '../src/relevance'
import {
  catalogDiscoveryFeed,
  pagingTarget,
  parseInnerTubeShorts,
  parseRedditFeed,
  parseRedditPosts,
} from '../src/sources'

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const catalog = parseKeyboarDB(
  '<script type="application/json" id="kb-data">[{"id":"fixture","n":"Fixture 75"},{"id":"sample","n":"Sample 96"}]</script>',
)
const card = (name, fields) => ({ id: name, name, source: 'Reddit', ...fields })
const strict = discoveryRelevance(catalog)

beforeAll(() => {
  initSync({ module: readFileSync(new URL('../src/engine/generated/keeb_engine_bg.wasm', import.meta.url)) })
})

describe('concrete keyboard discovery', () => {
  it.each([
    'Mode Sonnet with Oil Kings',
    'Keychron Q1 Pro sound test',
    '[photos] GMMK Pro w/ Gateron Ink Blacks',
    'First impressions of my Keychron Q1 HE',
    'Fixture 75 vs Sample 96',
    'My Neo65 desk setup',
    'Wooting 60HE',
    'Akko 5075B',
    'NuPhy Air75 V2',
    'NuPhy Air 75',
    'Royal Kludge RK-61',
    'Royal Kludge RK 61',
    'Keychron Q‑1 HE',
    'Ｌｏｇｉｔｅｃｈ MX Mechanical',
    'I rebuilt a Zoom TKL',
  ])('accepts named builds: %s', (name) => {
    expect(strict(card(name))).toBeGreaterThan(0)
    expect(strict(card(name, { source: 'YouTube Shorts' }))).toBeGreaterThan(0)
  })

  it.each([
    'My build',
    'My new 65% keyboard',
    'Keyboard sound comparison',
    'Crossposted sound test',
    'Thock compilation',
    'Tactile switch comparison',
    'Gaming desk tour',
    'My Keychron',
    'My NuPhy',
    'NuPhy Air',
    'NuPhy Air 75%',
    'My Royal Kludge',
    'Royal Kludge RK',
    'Keychron 75% wireless keyboard',
    'Keychron M3 mouse',
    'Logitech G502 mouse unboxing',
    'Footage in a Zoom 75% window',
    'What keyboard should I buy',
    'Should I buy a Keychron Q1 Pro',
    'Keychron Q1 Pro?',
    'Mode Sonnet meme',
    'Keychron Q1 Pro for sale',
    '[META] GMMK Pro thread',
  ])('rejects generic or off-topic titles: %s', (name) => {
    expect(relevantCard(card(name), strict)).toBeUndefined()
    expect(strict(card(name, { source: 'YouTube Shorts' }))).toBe(0)
  })

  it.each([
    [{ link_flair_text: 'Keychron Q1 HE' }, true],
    [{ link_flair_text: 'Fixture 75' }, true],
    [{ selftext: '**Board:** GMMK Pro\n**Switches:** Oil King' }, true],
    [{ selftext: '**Brand:** Keychron | **Model:** Q1 HE' }, true],
    [{ selftext: 'Board: Sample 96' }, true],
    [{ selftext: 'Switches: Oil King | Keycaps: GMK Dots' }, false],
    [{ selftext: 'Board: my keyboard' }, false],
    [{ selftext: 'It sounds like the Mode Sonnet I saw yesterday' }, false],
    [{ selftext: 'Board: Keychron Q1 HE', link_flair_text: 'Meme' }, false],
  ])('requires usable Reddit flair or labeled specs: %j', (fields, accepted) => {
    const [post] = parseRedditPosts(
      {
        data: {
          children: [
            { data: { id: 'one', title: 'My build', permalink: '/r/MechanicalKeyboards/comments/one/', ...fields } },
          ],
        },
      },
      'MechanicalKeyboards',
    )
    expect(strict(post) > 0).toBe(accepted)
  })

  it('does not use YouTube description specs, and leaves Catalog entries outside automatic Swipe', () => {
    const fields = { board: 'Keychron Q1 Pro', flair: 'Fixture 75', blurb: 'Board: Mode Sonnet' }
    expect(strict(card('Quick look', { source: 'YouTube Shorts', ...fields }))).toBe(0)
    expect(strict(card('Keychron Q1 Pro', { source: 'Catalog' }))).toBe(0)
  })

  it('filters sanitized Reddit JSON, RSS, and InnerTube cards without promoting unnamed media', () => {
    vi.stubGlobal('DOMParser', DOMParser)
    try {
      const posts = parseRedditPosts(JSON.parse(fixture('reddit-media-listing.json')), 'CustomKeyboards')
      const rss = parseRedditFeed(fixture('redlib-hot-feed.xml'), 'MechanicalKeyboards', 'redlib.hbubli.cc')
      const shorts = parseInnerTubeShorts(JSON.parse(fixture('youtube-innertube-shorts.json'))).builds
      expect(posts).toHaveLength(3)
      expect(shorts).toHaveLength(1)
      expect(relevantBuilds([...posts, ...rss, ...shorts], strict).map((build) => build.name)).toEqual([
        'Fixture board with Dots',
        'Fixture photo set',
      ])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('pages catalog searches when unnamed cards are filtered out, then shows the named-keyboard empty state', async () => {
    const generic = card('Keyboard sound test')
    const named = card('Mode Sonnet')
    const empty = { builds: [], notes: {} }
    const failed = vi.fn().mockRejectedValue(new Error('offline'))
    const next = vi.fn().mockResolvedValue({ ...empty, builds: [generic, named] })
    const catalog = catalogDiscoveryFeed([
      { ...empty, builds: [generic], more: next },
      { ...empty, more: failed },
    ])
    const filtered = relevantBuilds(catalog.builds, strict)
    expect(filtered).toEqual([])
    expect(pagingTarget(filtered.length, undefined, empty, empty, catalog)).toBe('catalog')
    const page = await catalog.more()
    expect(next).toHaveBeenCalledOnce()
    expect(failed).toHaveBeenCalledOnce()
    expect(relevantBuilds(page.builds, strict)).toEqual([named])
    expect(pagingTarget(0, undefined, empty, empty, page)).toBeUndefined()
    const markup = renderToStaticMarkup(
      createElement(Deck, { build: filtered[0], total: 0, progress: 0, loading: false, noConcreteKeyboards: true }),
    )
    expect(markup).toContain('No named keyboards found')
    expect(markup).toContain('Swipe only shows posts and videos that name a specific keyboard.')
    expect(markup).not.toContain(generic.name)
  })

  it.each([
    [false, ['base', 'catalog', 'base', 'catalog']],
    [true, ['search', 'base', 'catalog', 'search']],
  ])('shares the low-deck paging budget with search available: %s', (hasSearch, expected) => {
    const empty = { builds: [], notes: {} }
    const feed = { ...empty, more: async () => feed }
    const targets = []
    let lastTarget
    for (let page = 0; page < 4; page++) {
      lastTarget = pagingTarget(0, undefined, feed, hasSearch ? feed : empty, feed, lastTarget)
      targets.push(lastTarget)
    }
    expect(targets).toEqual(expected)
  })
})

describe('Swipe card zones', () => {
  it.each([
    [0, -27, true, undefined],
    [0, -27, false, undefined],
    [0, -28, true, 'details'],
    [0, -28, false, 'superLike'],
    [-12, -54, true, 'details'],
    [-12, -54, false, 'superLike'],
    [0, -55, false, 'superLike'],
    [0, -55, true, 'superLike'],
    [45, -37, true, undefined],
    [-55, -28, true, 'reject'],
    [55, -28, false, 'like'],
    [0, 28, true, undefined],
    [0, 55, false, 'details'],
  ])('maps dx:%i dy:%i lower:%s to %s', (dx, dy, lower, action) => {
    expect(swipeGesture(dx, dy, lower)).toBe(action)
  })
})

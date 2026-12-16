import { readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { catalog } from '../src/catalog'
import { defaultFilters, matches } from '../src/domain'
import { initSync } from '../src/engine/generated/keeb_engine.js'
import { learn } from '../src/engine/model'
import { swipeGesture } from '../src/gestures'
import { addVote, readProfile, updateProfile, writeProfile } from '../src/persistence'
import { clipFromLink, defaultSources, fetchFeed, parseRedditPosts } from '../src/sources'

describe('the deck', () => {
  it('uses defaults when accessing localStorage itself throws', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, get() { throw new Error('Storage denied') },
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
    const storage = { getItem: () => value, setItem: (_, next) => { value = next } }
    const stale = readProfile(storage)
    const vote = { build: catalog[0], reaction: 'like' }
    updateProfile(stale, profile => ({ ...profile, votes: [vote] }), storage)
    updateProfile(stale, profile => ({ ...profile, autoSound: false }), storage)
    expect(readProfile(storage)).toMatchObject({ votes: [vote], autoSound: false })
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
    const build = catalog[0]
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
    const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) }
    const profile = readProfile(storage)
    for (const [index, reaction] of ['like', 'reject', 'superLike'].entries()) {
      profile.votes = addVote(profile.votes, { build: catalog[index], reaction })
    }
    profile.votes = addVote(profile.votes, { build: catalog[0], reaction: 'superLike' })
    expect(writeProfile(profile, storage)).toBe(true)
    expect(readProfile(storage).votes.map(vote => vote.reaction)).toEqual(['like', 'reject', 'superLike'])
  })
})

describe('configured sources', () => {
  it('normalizes public clip links and rejects lookalike hostnames', () => {
    expect(clipFromLink('TikTok', 'https://www.tiktok.com/@keeb/video/1234?lang=en')?.media.url)
      .toBe('https://www.tiktok.com/player/v1/1234?autoplay=1')
    expect(clipFromLink('Instagram Reels', 'https://www.instagram.com/reel/abc/')).toMatchObject({ source: 'Instagram Reels' })
    expect(clipFromLink('YouTube Shorts', 'https://www.youtube.com/shorts/abcdefghijk')).toMatchObject({ source: 'YouTube Shorts' })
    expect(clipFromLink('YouTube Shorts', 'https://youtube.com.example.org/shorts/abcdefghijk')).toBeUndefined()
  })

  it('takes first-party Reddit media and learns only traits stated in the post', () => {
    const first = { id: 'one', title: '65% board, linear switches and thocky', permalink: '/r/CustomKeyboards/comments/test/',
      url: 'https://i.redd.it/keyboard.jpg' }
    const builds = parseRedditPosts({ data: { children: [{ data: first }, { data: { ...first, id: 'two', over_18: true } }] } }, 'CustomKeyboards')
    expect(builds).toHaveLength(1)
    expect(builds[0]).toMatchObject({ layout: '65%', switchType: 'Linear', sound: 'Thocky', media: { type: 'image' } })
    expect(builds[0].stabilizers).toBeUndefined()
  })

  it('preserves viable linked clips when Reddit and YouTube search fail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403 }))
    try {
      const settings = defaultSources()
      settings['YouTube Shorts'].enabled = true
      settings.youtubeLinks = 'https://www.youtube.com/shorts/abcdefghijk'
      settings.youtubeKey = 'test'
      settings['Instagram Reels'] = { enabled: true, input: 'https://www.instagram.com/reel/abc/' }
      const feed = await fetchFeed(settings, new AbortController().signal)
      expect(feed.builds.map(build => build.source)).toEqual(['YouTube Shorts', 'Instagram Reels'])
      expect(feed.notes.Reddit).toContain('blocked')
      expect(feed.notes['YouTube Shorts']).toContain('unavailable')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

it('runs the actual Rust/WASM model and returns a personalized catalog ranking', async () => {
  const bytes = await readFile(new URL('../src/engine/generated/keeb_engine_bg.wasm', import.meta.url))
  initSync({ module: bytes })
  const neutral = learn([], catalog)
  expect(neutral.affinities).toEqual([])
  const updated = learn([{ build: catalog[0], reaction: 'superLike' }], catalog)
  expect(updated.recommendations[0]).toMatchObject({ id: catalog[0].id })
  expect(updated.recommendations[0].score).toBeGreaterThan(neutral.recommendations[0].score)
  expect(updated.affinities.some(item => item.feature === 'Sound · Thocky')).toBe(true)
})

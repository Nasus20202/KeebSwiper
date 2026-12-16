import { invoke, isTauri } from '@tauri-apps/api/core'
import { SOURCES, type Build, type SocialSource } from './domain'

interface SourceConfig { enabled: boolean; input: string }
export type SourcesConfig = Record<SocialSource, SourceConfig> & { youtubeKey: string; youtubeLinks: string }
export const defaultSources = (): SourcesConfig => ({
  Reddit: { enabled: true, input: 'MechanicalKeyboards, CustomKeyboards, BudgetKeebs' },
  'YouTube Shorts': { enabled: false, input: 'custom mechanical keyboard sound test #shorts' },
  'Instagram Reels': { enabled: false, input: '' },
  TikTok: { enabled: false, input: '' },
  youtubeKey: '',
  youtubeLinks: '',
})

export type Feed = { builds: Build[]; notes: Partial<Record<SocialSource, string>> }
export const splitEntries = (raw: string) => [...new Set(raw.split(/[,\s]+/).filter(Boolean))]
const youtubeId = /^[\w-]{11}$/

function parseUrl(raw: string) {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : undefined
  } catch {
    return undefined
  }
}

export function clipFromLink(source: Exclude<SocialSource, 'Reddit'>, raw: string): Build | undefined {
  const url = parseUrl(raw)
  if (!url) return
  const host = url.hostname.replace(/^www\./, '')
  let pathname: string
  let id: string | undefined
  if (source === 'YouTube Shorts' && (host === 'youtube.com' || host === 'm.youtube.com')) {
    id = url.pathname.match(/^\/shorts\/([\w-]+)\/?$/)?.[1]
    if (!id || !youtubeId.test(id)) return
    return youtubeClip(id)
  } else if (source === 'Instagram Reels' && host === 'instagram.com') {
    id = url.pathname.match(/^\/reels?\/([\w-]+)\/?$/)?.[1]
    pathname = `/reel/${id}/`
  } else if (source === 'TikTok' && host === 'tiktok.com') {
    const match = url.pathname.match(/^\/@([\w.]+)\/video\/(\d+)\/?$/)
    id = match?.[2]
    pathname = `/@${match?.[1]}/video/${id}`
  } else return
  if (!id) return
  const embed = source === 'TikTok'
    ? `https://www.tiktok.com/player/v1/${id}?autoplay=1`
    : `https://www.instagram.com${pathname}embed/`
  return {
    id: `${source}:${id}`, name: source === 'TikTok' ? 'Keyboard TikTok' : 'Keyboard Reel',
    credit: source, source, url: `https://www.${host}${pathname}`,
    media: { type: 'embed', url: embed },
  }
}

function youtubeClip(id: string, info?: { title: string; channelTitle: string }): Build {
  return {
    id: `YouTube Shorts:${id}`, source: 'YouTube Shorts', credit: info?.channelTitle || 'YouTube Shorts',
    name: info?.title || 'Keyboard Short', url: `https://www.youtube.com/shorts/${id}`,
    media: { type: 'embed', url: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1` },
  }
}

export function explicitSpecs(text: string) {
  const layout = text.match(/\b(?:40%|60%|65%|75%|96%|TKL)(?!\w)/i)?.[0].toUpperCase()
    ?? (text.match(/\b(?:alice|split|full-size) (?:layout|keyboard|board)\b/i)?.[0].split(' ')[0])
  const switchType = text.match(/\b(linear|tactile|silent|clicky|magnetic) switch(?:es)?\b/i)?.[1]
  const sound = text.match(/\b(thocky|clacky|creamy|marbly|quiet)\b/i)?.[0]
  const asTitle = (value?: string) => value && value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()
  return {
    layout: layout?.toUpperCase() === 'TKL' ? 'TKL' : asTitle(layout),
    switchType: asTitle(switchType), sound: asTitle(sound),
  }
}

interface RedditPost {
  id?: string; title?: string; permalink?: string; selftext?: string; subreddit?: string
  over_18?: boolean; stickied?: boolean; url?: string
  media?: { reddit_video?: { fallback_url?: string } }
  preview?: { images?: { source?: { url?: string } }[] }
}

export function parseRedditPosts(response: unknown, subreddit: string): Build[] {
  const posts = (response as { data?: { children?: { data?: RedditPost }[] } } | null)?.data?.children
  if (!Array.isArray(posts)) return []
  return posts.flatMap(({ data: post }) => {
    if (!post?.id || !post.title || !post.permalink?.startsWith('/r/') || post.stickied || post.over_18) return []
    const video = parseUrl(post.media?.reddit_video?.fallback_url ?? '')
    const image = parseUrl((post.preview?.images?.[0]?.source?.url || post.url || '').replaceAll('&amp;', '&'))
    const media = video?.hostname === 'v.redd.it' ? { type: 'video' as const, url: video.href }
      : image && ['i.redd.it', 'preview.redd.it'].includes(image.hostname) ? { type: 'image' as const, url: image.href }
        : undefined
    return [{
      id: `reddit:${post.id}`, source: 'Reddit', name: post.title,
      credit: `r/${post.subreddit || subreddit}`, url: `https://www.reddit.com${post.permalink}`,
      blurb: post.selftext?.slice(0, 1500), media,
      ...explicitSpecs(`${post.title} ${post.selftext || ''}`),
    }]
  })
}

async function json(url: URL | string, signal: AbortSignal): Promise<unknown> {
  const result = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) })
  if (!result.ok) throw new Error(`HTTP ${result.status}`)
  return result.json()
}

async function reddit(input: string, signal: AbortSignal) {
  const names = splitEntries(input).map(name => name.replace(/^(?:\/?r\/)/i, ''))
    .filter(name => /^[\w]{2,21}$/.test(name)).slice(0, 8)
  if (!names.length) return { builds: [], note: 'Enter a subreddit name to load posts.' }
  const results = await Promise.allSettled(names.map(async name => {
    const listing = isTauri()
      ? await invoke('reddit_listing', { subreddit: name })
      : await json(`https://www.reddit.com/r/${name}/hot.json?limit=12&raw_json=1`, signal)
    return parseRedditPosts(listing, name)
  }))
  const builds = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
  const errors = results.filter(result => result.status === 'rejected').length
  return {
    builds,
    note: errors ? `Reddit blocked or could not load ${errors === names.length ? 'the public feed' : 'some communities'}; try again later.`
      : builds.length ? `${builds.length} posts loaded` : 'No eligible posts found.',
  }
}

async function youtube(config: SourcesConfig, signal: AbortSignal) {
  const links = splitEntries(config.youtubeLinks)
  const imported = links.flatMap(link => clipFromLink('YouTube Shorts', link) ?? [])
  const skipped = links.length - imported.length
  const linkNote = skipped ? ` ${skipped} invalid Shorts link(s) skipped.` : ''
  const query = config['YouTube Shorts'].input.trim()
  if (!config.youtubeKey.trim() || !query) {
    return {
      builds: imported,
      note: (imported.length ? `${imported.length} linked Shorts.` : 'Add Shorts links or a YouTube API key and search.') + linkNote,
    }
  }
  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.search = new URLSearchParams({
    part: 'snippet', type: 'video', videoDuration: 'short', videoEmbeddable: 'true',
    safeSearch: 'strict', maxResults: '12', q: query, key: config.youtubeKey.trim(),
  }).toString()
  try {
    const result = await json(url, signal) as { items?: { id: { videoId?: string }; snippet: { title: string; channelTitle: string } }[] }
    const found = (result.items ?? []).flatMap(({ id, snippet }) =>
      id.videoId && youtubeId.test(id.videoId)
        ? [{ ...youtubeClip(id.videoId, snippet), ...explicitSpecs(snippet.title) }]
        : [])
    return { builds: [...found, ...imported], note: `${found.length} short-video search matches · ${imported.length} linked Shorts.${linkNote}` }
  } catch {
    return { builds: imported, note: 'YouTube search unavailable; check the API key, restrictions or quota.' + linkNote }
  }
}

async function linked(source: 'Instagram Reels' | 'TikTok', input: string, signal: AbortSignal) {
  const links = splitEntries(input).slice(0, 20)
  const builds = links.flatMap(link => clipFromLink(source, link) ?? [])
  const enriched = source === 'TikTok' ? await Promise.all(builds.map(async build => {
    try {
      const endpoint = new URL('https://www.tiktok.com/oembed')
      endpoint.searchParams.set('url', build.url)
      const info = await json(endpoint, signal) as { title?: string; author_name?: string }
      return info.title ? { ...build, name: info.title, credit: info.author_name || build.credit, ...explicitSpecs(info.title) } : build
    } catch {
      return build
    }
  })) : builds
  const skipped = links.length - builds.length
  return { builds: enriched, note: builds.length || skipped
    ? `${builds.length} linked clips.${skipped ? ` ${skipped} invalid links skipped.` : ''}`
    : 'Add public clip links to see them here.' }
}

export async function fetchFeed(config: SourcesConfig, signal: AbortSignal): Promise<Feed> {
  const feed: Feed = { builds: [], notes: {} }
  const active = SOURCES.filter(source => config[source].enabled)
  const results = await Promise.all(active.map(async source => {
    const input = config[source].input
    try {
      if (source === 'Reddit') return await reddit(input, signal)
      if (source === 'YouTube Shorts') return await youtube(config, signal)
      return await linked(source, input, signal)
    } catch {
      return { builds: [], note: 'Could not load this source. Try again later.' }
    }
  }))
  const seen = new Set<string>()
  const rows = Math.max(0, ...results.map(({ builds }) => builds.length))
  for (let row = 0; row < rows; row++) {
    for (const result of results) {
      const build = result.builds[row]
      if (build && !seen.has(build.id)) {
        seen.add(build.id)
        feed.builds.push(build)
      }
    }
  }
  results.forEach((result, i) => { feed.notes[active[i]] = result.note })
  return feed
}

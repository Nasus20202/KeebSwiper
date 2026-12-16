import { invoke, isTauri } from '@tauri-apps/api/core'
import { SOURCES, specs, type Affinity, type Build, type Media, type SocialSource } from './domain'
import { extractSpecs } from './engine/model'

interface SourceConfig {
  enabled: boolean
  input: string
}
export type SourcesConfig = Record<SocialSource, SourceConfig> & {
  youtubeKey: string
  youtubeChannels: string
  redditClientId: string
  redditMirrors: string
}
export const defaultSources = (): SourcesConfig => ({
  Reddit: { enabled: true, input: 'MechanicalKeyboards, CustomKeyboards, BudgetKeebs' },
  'YouTube Shorts': { enabled: true, input: 'custom mechanical keyboard sound test' },
  youtubeKey: '',
  youtubeChannels: '',
  redditClientId: '',
  redditMirrors: 'redlib.hbubli.cc, redlib.reallyaweso.me, redlib.utilibre.org',
})

export type Feed = {
  builds: Build[]
  notes: Partial<Record<SocialSource, string>>
  redditAttempts?: string[]
  unavailable?: boolean
  more?: () => Promise<Feed>
}
const splitEntries = (raw: string) => [...new Set(raw.split(/[,\s]+/).filter(Boolean))]
const redditMirrorHosts = (input: string) =>
  [
    ...new Set(
      splitEntries(input.toLowerCase()).filter(
        (host) => /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host) && host.length <= 253,
      ),
    ),
  ].slice(0, 8)
const subredditNames = (input: string) =>
  splitEntries(input)
    .map((name) => name.replace(/^\/?r\//i, ''))
    .filter((name) => /^\w{2,21}$/.test(name))
    .slice(0, 8)
const youtubeId = /^[\w-]{11}$/

export function sourceIncludesBuild(config: SourcesConfig, build: Build) {
  if (build.source === 'Catalog') return false
  if (!config[build.source]?.enabled) return false
  if (build.source !== 'Reddit') return true
  const subreddit = build.url?.match(/^https:\/\/www\.reddit\.com\/r\/(\w+)\/comments\//i)?.[1].toLowerCase()
  const feed = build.redditFeed?.toLowerCase()
  return subredditNames(config.Reddit.input).some((name) => [subreddit, feed].includes(name.toLowerCase()))
}

function providerUrl(raw: string | undefined, hosts: string[]) {
  if (typeof raw !== 'string') return
  try {
    const url = new URL(raw.replaceAll('&amp;', '&'))
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && hosts.includes(url.hostname))
      return url.href
  } catch {
    return undefined
  }
}

const redditImage = (url?: string) => providerUrl(url, ['i.redd.it', 'preview.redd.it'])

interface RedditVideo {
  fallback_url?: string
  hls_url?: string
}

interface RedditPost {
  id?: string
  title?: string
  permalink?: string
  selftext?: string
  subreddit?: string
  link_flair_text?: string
  over_18?: boolean
  stickied?: boolean
  url?: string
  media?: { reddit_video?: RedditVideo }
  secure_media?: { reddit_video?: RedditVideo }
  preview?: { images?: { source?: { url?: string } }[] }
  gallery_data?: { items?: { media_id: string }[] }
  media_metadata?: Record<string, { s?: { u?: string } }>
  crosspost_parent_list?: RedditPost[]
}

function redditPostMedia(post: RedditPost): Media | undefined {
  const fallback = providerUrl(
    post.secure_media?.reddit_video?.fallback_url ?? post.media?.reddit_video?.fallback_url,
    ['v.redd.it'],
  )
  const hls = providerUrl(post.secure_media?.reddit_video?.hls_url ?? post.media?.reddit_video?.hls_url, ['v.redd.it'])
  if (hls || fallback) return { type: 'video', url: fallback ?? hls!, hls }
  const images = (post.gallery_data?.items ?? []).flatMap(
    (item) => redditImage(post.media_metadata?.[item.media_id]?.s?.u) ?? [],
  )
  if (images.length > 1) return { type: 'gallery', urls: images }
  const image = images[0] ?? redditImage(post.url) ?? redditImage(post.preview?.images?.[0]?.source?.url)
  if (image) return { type: 'image', url: image }
}

export function parseRedditPosts(response: unknown, subreddit: string): Build[] {
  const posts = (response as { data?: { children?: { data?: RedditPost }[] } } | null)?.data?.children
  if (!Array.isArray(posts)) return []
  return posts.flatMap((entry) => {
    const post = entry?.data
    if (
      !post?.id ||
      typeof post.title !== 'string' ||
      typeof post.permalink !== 'string' ||
      !/^\/r\/\w+\/comments\/\w+(?:\/|$)/.test(post.permalink) ||
      post.stickied ||
      post.over_18
    )
      return []
    const parent = post.crosspost_parent_list?.[0]
    const media = (parent && !parent.over_18 ? redditPostMedia(parent) : undefined) ?? redditPostMedia(post)
    return [
      {
        id: 'reddit:' + post.id,
        source: 'Reddit',
        redditFeed: subreddit,
        name: post.title,
        credit: 'r/' + (post.subreddit || subreddit),
        url: 'https://www.reddit.com' + post.permalink,
        blurb: post.selftext?.slice(0, 1500),
        flair: post.link_flair_text?.slice(0, 200),
        media,
        ...extractSpecs({ title: post.title, flair: post.link_flair_text, selftext: post.selftext }),
      },
    ]
  })
}

function mirrorLink(raw: string, host: string) {
  try {
    return providerUrl(new URL(raw, 'https://' + host).href, [host])
  } catch {
    return undefined
  }
}

function mirrorMediaUrl(raw: string, host: string) {
  const resolved = mirrorLink(raw.replaceAll('&amp;', '&'), host)
  if (!resolved) return
  const url = new URL(resolved)
  const routes = [
    ['/img/', 'i.redd.it'],
    ['/preview/pre/', 'preview.redd.it'],
    ['/vid/', 'v.redd.it'],
  ]
  for (const [prefix, cdn] of routes) {
    const path = url.pathname.slice(prefix.length)
    if (url.pathname.startsWith(prefix) && path && /^[\w./-]+$/.test(path) && !path.startsWith('/'))
      return 'https://' + cdn + '/' + path + url.search
  }
}

function redditLinkedMedia(raw: string[], mirrorHost?: string): Media | undefined {
  const urls = mirrorHost
    ? raw.flatMap((url) => {
        const cdn = mirrorMediaUrl(url, mirrorHost)
        if (!cdn) return [url]
        const id = cdn.match(/^https:\/\/v\.redd\.it\/([\w-]+)\/CMAF\/\d+\.mp4(?:\?|$)/)?.[1]
        return id ? [cdn, 'https://v.redd.it/' + id + '/HLSPlaylist.m3u8'] : [cdn]
      })
    : raw
  const clips = urls.flatMap((url) => providerUrl(url, ['v.redd.it']) ?? [])
  const fallback = clips.find((url) => new URL(url).pathname.endsWith('.mp4'))
  const hls = clips.find((url) => new URL(url).pathname.endsWith('.m3u8'))
  if (fallback || hls) return { type: 'video', url: fallback ?? hls!, hls }
  const images = [...new Set(urls.flatMap((url) => redditImage(url) ?? []))]
  if (images.length > 1) return { type: 'gallery', urls: images }
  if (images.length) return { type: 'image', url: images[0] }
}

function redditFeedMedia(entry: Element, html: string, mirrorHost?: string): Media | undefined {
  const embedded = [...html.matchAll(/<(?:a|img|source|video)\b[^>]*?\s(?:href|src)\s*=\s*["']([^"'<>]+)["']/gi)].map(
    (match) => match[1],
  )
  const tagged = ['media:thumbnail', 'media:content', 'enclosure'].flatMap((tag) =>
    Array.from(entry.getElementsByTagName(tag), (element) => element.getAttribute('url') ?? ''),
  )
  return redditLinkedMedia([...embedded, ...tagged], mirrorHost)
}

function redditPermalink(raw: string | undefined, mirrorHost?: string) {
  const url =
    providerUrl(raw, ['www.reddit.com', 'old.reddit.com', 'reddit.com']) ??
    (raw && mirrorHost ? mirrorLink(raw, mirrorHost) : undefined)
  if (!url) return
  const { pathname } = new URL(url)
  const match = pathname.match(/^\/r\/(\w+)\/comments\/(\w+)(?:\/|$)/)
  if (match) return { id: 'reddit:' + match[2], credit: 'r/' + match[1], url: 'https://www.reddit.com' + pathname }
}

const redditBody = (html: string) =>
  html
    .replace(/<br\b[^>]*>|<\/(?:p|li)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .trim()

export function parseRedditFeed(xml: string, subreddit: string, mirrorHost?: string): Build[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  if (!root || !['feed', 'rss'].includes(root.localName) || doc.getElementsByTagName('parsererror').length)
    throw new Error('Invalid Reddit feed')
  return Array.from(root.getElementsByTagName(root.localName === 'feed' ? 'entry' : 'item')).flatMap((entry) => {
    const child = (name: string) => entry.getElementsByTagName(name)[0]
    const href = child('link')?.getAttribute('href') || child('link')?.textContent?.trim()
    const post = redditPermalink(href ?? undefined, mirrorHost)
    const title = child('title')?.textContent?.trim()
    if (!post || !title) return []
    const html =
      entry.getElementsByTagNameNS('http://purl.org/rss/1.0/modules/content/', 'encoded')[0]?.textContent?.trim() ||
      child('content')?.textContent ||
      child('description')?.textContent ||
      ''
    return [
      {
        ...post,
        name: title,
        source: 'Reddit',
        redditFeed: subreddit,
        media: redditFeedMedia(entry, html, mirrorHost),
        ...extractSpecs({ title, selftext: redditBody(html) }),
      },
    ]
  })
}

function parseRedditMirrorHtml(html: string, subreddit: string, host: string): Build[] {
  const template = document.createElement('template')
  template.innerHTML = html
  const hasClass = (element: Element, token: string) =>
    (element.getAttribute('class') ?? '').split(/\s+/).includes(token)
  function descendants(node: Node): Element[] {
    return Array.from(node.childNodes).flatMap((child) =>
      child.nodeType === 1 ? [child as Element, ...descendants(child)] : [],
    )
  }
  function postText(node: Node): string {
    if (node.nodeType === 3) return node.textContent ?? ''
    if (node.nodeType !== 1) return ''
    const text = Array.from(node.childNodes, postText).join('')
    return ['br', 'p', 'li'].includes((node as Element).localName) ? text + '\n' : text
  }
  return descendants(template.content).flatMap((entry) => {
    if (!hasClass(entry, 'post') || hasClass(entry, 'stickied') || hasClass(entry, 'nsfw')) return []
    const elements = descendants(entry)
    const heading = elements.find((element) => hasClass(element, 'post_title'))
    const link =
      heading && descendants(heading).find((element) => element.localName === 'a' && !hasClass(element, 'post_flair'))
    const post = redditPermalink(link?.getAttribute('href') ?? undefined, host)
    const title = link?.textContent?.trim()
    if (!post || !title) return []
    const body = elements.find((element) => hasClass(element, 'post_body'))
    const selftext = body && postText(body).trim()
    const flair = elements.find((element) => hasClass(element, 'post_flair'))?.textContent?.trim()
    const media = (className: string) =>
      elements
        .filter((element) => hasClass(element, className))
        .flatMap((element) =>
          descendants(element).map(
            (child) => child.getAttribute('src') || (child.localName === 'a' && child.getAttribute('href')) || '',
          ),
        )
    return [
      {
        ...post,
        source: 'Reddit',
        redditFeed: subreddit,
        name: title,
        flair,
        blurb: selftext?.slice(0, 1500),
        media: redditLinkedMedia(media('post_media_content'), host) ?? redditLinkedMedia(media('post_thumbnail'), host),
        ...extractSpecs({ title, flair, selftext }),
      },
    ]
  })
}

function youtubeClip(
  id: string,
  title: string,
  options: {
    credit?: string
    thumbnail?: string
    description?: string
    shorts?: boolean
    duration?: string
    views?: string
  } = {},
): Build {
  return {
    id: 'youtube:' + id,
    source: 'YouTube Shorts',
    name: title,
    credit: options.credit || 'YouTube',
    url: 'https://www.youtube.com/' + (options.shorts === false ? 'watch?v=' : 'shorts/') + id,
    blurb: options.description?.slice(0, 1500),
    ...(options.duration ? { duration: options.duration } : {}),
    ...(options.views ? { views: options.views } : {}),
    media: {
      type: 'embed',
      url: 'https://www.youtube-nocookie.com/embed/' + id + '?playsinline=1',
      thumbnail: providerUrl(options.thumbnail, ['i.ytimg.com']),
    },
    ...extractSpecs({ title, description: options.description }),
  }
}

interface ShortsLockup {
  overlayMetadata?: {
    primaryText?: { content?: string }
    secondRow?: { metadataParts?: { text?: { content?: string } }[] }
  }
  thumbnailViewModel?: { thumbnailViewModel?: { image?: { sources?: { url?: string }[] } } }
  onTap?: {
    innertubeCommand?: {
      reelWatchEndpoint?: {
        videoId?: string
        thumbnail?: { thumbnails?: { url?: string }[] }
      }
    }
  }
}

function parseShortsLockup(lockup: ShortsLockup, credit?: string) {
  const video = lockup.onTap?.innertubeCommand?.reelWatchEndpoint
  const id = video?.videoId
  const title = lockup.overlayMetadata?.primaryText?.content
  if (typeof id !== 'string' || !youtubeId.test(id) || typeof title !== 'string') return
  const metadata = lockup.overlayMetadata?.secondRow?.metadataParts?.flatMap((part) =>
    typeof part.text?.content === 'string' ? part.text.content.split(' · ') : [],
  )
  return youtubeClip(id, title, {
    credit,
    thumbnail:
      video?.thumbnail?.thumbnails?.[0]?.url ?? lockup.thumbnailViewModel?.thumbnailViewModel?.image?.sources?.[0]?.url,
    duration: metadata?.find((text) => /^(?:\d+:)?\d{1,2}:\d\d$/.test(text)),
    views: metadata?.find((text) => /\bviews?$/i.test(text)),
  })
}

type YouTubeText = { simpleText?: string; runs?: { text?: string }[] }

function youtubeText(value?: YouTubeText) {
  return value?.simpleText || value?.runs?.map((run) => run.text ?? '').join('')
}

function parseShortsVideo(video: {
  videoId?: string
  title?: YouTubeText
  thumbnail?: { thumbnails?: { url?: string }[] }
  lengthText?: YouTubeText
  viewCountText?: YouTubeText
  shortViewCountText?: YouTubeText
  navigationEndpoint?: { reelWatchEndpoint?: unknown; commandMetadata?: { webCommandMetadata?: { url?: string } } }
}) {
  const id = video.videoId
  const title = youtubeText(video.title)
  if (!id || !youtubeId.test(id) || !title) return
  const endpoint = video.navigationEndpoint
  if (
    !endpoint?.reelWatchEndpoint &&
    endpoint?.commandMetadata?.webCommandMetadata?.url?.split(/[?#]/)[0] !== '/shorts/' + id
  )
    return
  return youtubeClip(id, title, {
    thumbnail: video.thumbnail?.thumbnails?.[0]?.url,
    duration: youtubeText(video.lengthText),
    views: youtubeText(video.viewCountText) || youtubeText(video.shortViewCountText),
  })
}

export function parseInnerTubeShorts(response: unknown) {
  const data = response as {
    contents?: unknown
    onResponseReceivedCommands?: unknown
    onResponseReceivedActions?: unknown
  } | null
  const pending = [data?.onResponseReceivedActions, data?.onResponseReceivedCommands, data?.contents]
  const videos = new Map<string, Build>()
  let next: string | undefined
  while (pending.length) {
    const value = pending.pop()
    if (!value || typeof value !== 'object') continue
    const node = value as {
      shortsLockupViewModel?: ShortsLockup
      videoRenderer?: Parameters<typeof parseShortsVideo>[0]
      continuationItemRenderer?: { continuationEndpoint?: { continuationCommand?: { token?: unknown } } }
    }
    if (node.shortsLockupViewModel || node.videoRenderer) {
      const build = node.shortsLockupViewModel
        ? parseShortsLockup(node.shortsLockupViewModel)
        : parseShortsVideo(node.videoRenderer!)
      if (build && !videos.has(build.id)) videos.set(build.id, build)
    } else if (node.continuationItemRenderer) {
      const token = node.continuationItemRenderer.continuationEndpoint?.continuationCommand?.token
      if (typeof token === 'string' && token) next ??= token
    } else {
      for (const child of Object.values(node).reverse()) pending.push(child)
    }
  }
  return { builds: [...videos.values()], next }
}

export function parseYouTubeShorts(html: string, credit?: string): Build[] {
  const payload = html.match(/\bytInitialData\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/)?.[1]
  if (!payload) return []
  const data = JSON.parse(payload) as { contents?: unknown }
  const builds: Build[] = []
  const seen = new Set<string>()
  const pending = [data.contents]
  while (pending.length && builds.length < 12) {
    const node = pending.pop()
    if (!node || typeof node !== 'object') continue
    const lockup = (node as { shortsLockupViewModel?: ShortsLockup }).shortsLockupViewModel
    if (!lockup) {
      for (const child of Object.values(node).reverse()) pending.push(child)
      continue
    }
    const build = parseShortsLockup(lockup, credit)
    if (build && !seen.has(build.id)) {
      seen.add(build.id)
      builds.push(build)
    }
  }
  return builds
}

export function parseYouTubeSearch(response: unknown): Build[] {
  const items = (
    response as {
      items?: {
        id?: { videoId?: string }
        snippet?: {
          title?: string
          channelTitle?: string
          description?: string
          thumbnails?: { high?: { url?: string } }
        }
      }[]
    } | null
  )?.items
  if (!Array.isArray(items)) return []
  return items.flatMap((item) => {
    const videoId = item?.id?.videoId
    const snippet = item?.snippet
    if (typeof videoId !== 'string' || !youtubeId.test(videoId) || typeof snippet?.title !== 'string') return []
    return youtubeClip(videoId, snippet.title, {
      credit: snippet.channelTitle,
      description: snippet.description,
      thumbnail: snippet.thumbnails?.high?.url,
      shorts: false,
    })
  })
}

function endpoint(base: string, params: Record<string, string> = {}) {
  const url = new URL(base)
  url.search = new URLSearchParams(params).toString()
  return url
}

async function request(url: URL, signal: AbortSignal, bearer?: string): Promise<string> {
  signal.throwIfAborted()
  if (isTauri()) return invoke('source_request', { url: url.href, bearer })
  const result = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) })
  if (!result.ok) throw new Error('HTTP ' + result.status)
  return result.text()
}

async function redditRequest(url: URL, signal: AbortSignal, bearer?: string) {
  signal.throwIfAborted()
  if (isTauri())
    return invoke<{ status: number; body: string }>('source_request', { url: url.href, bearer, withStatus: true })
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return { status: response.status, body: await response.text() }
}

async function json(url: URL, signal: AbortSignal, bearer?: string): Promise<unknown> {
  return JSON.parse(await request(url, signal, bearer))
}

const failure = (error: unknown) => {
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : ''
  return /^HTTP \d{3}$/.test(message) ? ' (' + message + ')' : ''
}
type SourceResult = {
  builds: Build[]
  note: string
  unavailable?: boolean
  cursors?: Record<string, string>
  redditAttempts?: string[]
}

const deviceIdKey = 'keebswiper.reddit.deviceId'
function redditDeviceId() {
  try {
    const saved = localStorage.getItem(deviceIdKey)
    if (saved && /^[a-f0-9]{32}$/.test(saved)) return saved
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    localStorage.setItem(deviceIdKey, id)
    return id
  } catch {
    return 'DO_NOT_TRACK_THIS_DEVICE'
  }
}

let oauth: { id: string; expires: number; token: Promise<string>; accessToken?: string } | undefined
function redditToken(id: string) {
  if (oauth?.id === id && oauth.expires > Date.now()) return oauth.token
  const entry: NonNullable<typeof oauth> = {
    id,
    expires: Infinity,
    token: invoke<{ access_token: string; expires_in?: number }>('reddit_access_token', {
      clientId: id,
      deviceId: redditDeviceId(),
    })
      .then((result) => {
        entry.expires = Date.now() + Math.max(0, (result.expires_in ?? 3600) - 60) * 1000
        return (entry.accessToken = result.access_token)
      })
      .catch((error: unknown) => {
        if (oauth === entry) oauth = undefined
        throw error
      }),
  }
  oauth = entry
  return entry.token
}

async function reddit(
  config: SourcesConfig,
  query: string,
  signal: AbortSignal,
  cursors?: Record<string, string>,
): Promise<SourceResult> {
  const names = subredditNames(config.Reddit.input).filter((name) => !cursors || Object.hasOwn(cursors, name))
  if (!names.length) return { builds: [], note: 'Reddit: Enter a subreddit name in Sources.', unavailable: true }
  const clientId = config.redditClientId.trim()
  let token: string | undefined
  let oauthNote = ''
  if (clientId && isTauri()) {
    try {
      token = await redditToken(clientId)
    } catch (error) {
      oauthNote = 'Reddit OAuth unavailable' + failure(error) + '; trying public listings. '
    }
  }
  const native = isTauri()
  const mirrorHosts = native ? redditMirrorHosts(config.redditMirrors) : []
  const results = await Promise.all(
    names.map(async (name) => {
      const params: Record<string, string> = { limit: '12', raw_json: '1' }
      if (query) Object.assign(params, { q: query, restrict_sr: 'on', sort: 'relevance' })
      if (cursors) params.after = cursors[name]
      const action = query ? 'search' : 'hot'
      const endpoints = [
        ...(token ? [{ host: 'oauth.reddit.com', path: action, bearer: token }] : []),
        { host: 'www.reddit.com', path: action + '.json' },
        ...(native
          ? [
              { host: 'old.reddit.com', path: action + '.json' },
              ...(!cursors ? [{ host: 'www.reddit.com', path: query ? 'search/.rss' : '.rss' }] : []),
            ]
          : []),
      ]
      const attempts: string[] = []
      const errors: string[] = []
      for (const { host, path, bearer } of endpoints) {
        const url = endpoint(`https://${host}/r/${name}/${path}`, params)
        const label = url.host + url.pathname
        let status = ''
        try {
          signal.throwIfAborted()
          const response = await redditRequest(url, signal, bearer)
          status = 'HTTP ' + response.status
          let builds: Build[]
          let after: unknown
          if (path.endsWith('.rss')) {
            builds = parseRedditFeed(response.body, name)
          } else {
            const listing = JSON.parse(response.body)
            if (!Array.isArray(listing?.data?.children)) throw new Error('Invalid Reddit listing')
            builds = parseRedditPosts(listing, name)
            after = listing.data.after
          }
          attempts.push(label + ' (' + status + ')')
          return {
            builds,
            after: typeof after === 'string' && after !== cursors?.[name] ? after : '',
            name,
            attempts,
            errors,
            ok: true,
          }
        } catch (error) {
          signal.throwIfAborted()
          const http = failure(error).replace(/[()]/g, '').trim()
          if (http === 'HTTP 401' && bearer && oauth?.id === clientId && oauth.accessToken === bearer) oauth = undefined
          errors.push(http)
          attempts.push(label + ' (' + (http || (status ? status + ', invalid response' : 'request failed')) + ')')
          if (http === 'HTTP 429') break
        }
      }
      for (const host of mirrorHosts) {
        for (const rss of [true, false]) {
          signal.throwIfAborted()
          const label = host + '/r/' + name + (rss ? '/hot.rss' : '/hot')
          let status = ''
          try {
            const response = await invoke<{ status: number; body: string }>('reddit_mirror_request', {
              host,
              mirrorHosts,
              subreddit: name,
              rss,
            })
            signal.throwIfAborted()
            status = 'HTTP ' + response.status
            const builds = rss
              ? parseRedditFeed(response.body, name, host)
              : parseRedditMirrorHtml(response.body, name, host)
            attempts.push(label + ' (' + status + (builds.length ? ')' : ', no posts)'))
            if (builds.length) return { builds, name, attempts, errors, ok: true }
          } catch (error) {
            signal.throwIfAborted()
            const http = failure(error).replace(/[()]/g, '').trim()
            attempts.push(label + ' (' + (http || (status ? status + ', invalid response' : 'request failed')) + ')')
            if (http === 'HTTP 429') break
          }
        }
      }
      return { builds: [], name, attempts, errors, ok: false }
    }),
  )
  const builds = results.flatMap((result) => result.builds)
  const next = Object.fromEntries(results.flatMap((result) => (result.after ? [[result.name, result.after]] : [])))
  const errors = results.filter((result) => !result.ok)
  const note = errors.length
    ? builds.length
      ? 'Reddit: Some communities could not be loaded.'
      : errors.every(({ errors }) => errors.includes('HTTP 403'))
        ? 'Reddit: Requests from this network were blocked.'
        : 'Reddit: Could not load posts on this network.'
    : builds.length
      ? builds.length + ' Reddit posts loaded.'
      : 'Reddit: No matching posts were found.'
  return {
    builds,
    note: oauthNote + note,
    redditAttempts: results.flatMap(({ attempts }) => attempts),
    unavailable: errors.length === results.length,
    cursors: next,
  }
}

async function youtubeChannel(channel: string, signal: AbortSignal) {
  const id = /^UC[\w-]{22}$/.test(channel) ? channel : undefined
  const base = 'https://www.youtube.com/'
  const page = request(endpoint(base + (id ? 'channel/' + id : channel) + '/shorts'), signal)
  const rss = id ? request(endpoint(base + 'feeds/videos.xml', { channel_id: id }), signal).catch(() => '') : ''
  const [html, xml] = await Promise.all([page, rss])
  const clips = parseYouTubeShorts(html, channel)
  if (!xml) return clips
  // Channel RSS includes regular uploads. Enrich only IDs verified by the Shorts tab.
  const document = new DOMParser().parseFromString(xml, 'application/xml')
  const entries = new Map(
    Array.from(document.getElementsByTagName('entry')).map((entry) => [
      entry.getElementsByTagName('yt:videoId')[0]?.textContent,
      entry.getElementsByTagName('media:description')[0]?.textContent,
    ]),
  )
  return clips.map((clip) => {
    const description = entries.get(clip.id.slice('youtube:'.length))
    return description
      ? { ...clip, blurb: description.slice(0, 1500), ...extractSpecs({ title: clip.name, description }) }
      : clip
  })
}

async function youtube(
  config: SourcesConfig,
  query: string,
  signal: AbortSignal,
  cursors?: Record<string, string>,
): Promise<SourceResult> {
  const phrase = query || config['YouTube Shorts'].input.trim()
  const key = config.youtubeKey.trim()
  const native = isTauri()
  const channels =
    !native || query || cursors
      ? []
      : splitEntries(config.youtubeChannels)
          .filter((channel) => /^(?:@[\w.-]{1,64}|UC[\w-]{22})$/.test(channel))
          .slice(0, 4)
  const tasks = channels.map((channel) => youtubeChannel(channel, signal))
  const channelResults = Promise.allSettled(tasks)
  let search: SourceResult | undefined
  let note = ''
  let apiSucceeded = false
  if (key && phrase && !cursors?.inner) {
    try {
      const result = await json(
        endpoint('https://www.googleapis.com/youtube/v3/search', {
          part: 'snippet',
          type: 'video',
          videoDuration: 'short',
          videoEmbeddable: 'true',
          safeSearch: 'strict',
          maxResults: '12',
          q: phrase + ' #shorts',
          key,
          ...(cursors ? { pageToken: cursors.page } : {}),
        }),
        signal,
      )
      const builds = parseYouTubeSearch(result)
      apiSucceeded = true
      const page = (result as { nextPageToken?: string } | null)?.nextPageToken
      if (builds.length)
        search = {
          builds,
          note: builds.length + ' YouTube results; the Data API also returns regular short videos.',
          cursors: typeof page === 'string' && page !== cursors?.page ? { page } : undefined,
        }
      else note = 'YouTube: No matching videos were found.'
    } catch (error) {
      note = 'YouTube: The API is unavailable. Check your key or quota.'
    }
  }
  if (!native)
    return (
      search ?? {
        builds: [],
        unavailable: !apiSucceeded,
        note: !key
          ? 'YouTube: Add an API key in Sources to use it in this browser, or use the desktop or mobile app.'
          : note || 'YouTube: Enter a search phrase in Sources.',
      }
    )
  let innerSucceeded = false
  let innerCursors: Record<string, string> | undefined
  if (!search && phrase && (!cursors || cursors.inner)) {
    try {
      signal.throwIfAborted()
      const raw = await invoke<string>('youtube_shorts_search', { query: phrase, continuation: cursors?.inner })
      const { builds, next } = parseInnerTubeShorts(JSON.parse(raw))
      innerSucceeded = true
      const emptyPages = builds.length ? 0 : Number(cursors?.emptyPages ?? 0) + 1
      if (next && next !== cursors?.inner && emptyPages <= 2)
        innerCursors = { inner: next, emptyPages: String(emptyPages) }
      if (builds.length) {
        search = {
          builds,
          note: builds.length + ' YouTube Shorts loaded.',
          cursors: innerCursors,
        }
      }
    } catch {
      note ||= 'YouTube: Could not load Shorts. Try again later.'
    }
  }
  if (cursors)
    return (
      search ?? {
        builds: [],
        note: note || (innerCursors ? 'No Shorts on this page.' : 'No additional YouTube results.'),
        unavailable: !apiSucceeded && !innerSucceeded,
        cursors: innerCursors,
      }
    )
  const publicSearch =
    !search && phrase
      ? Promise.allSettled([
          request(
            endpoint('https://www.youtube.com/results', {
              search_query: phrase,
              sp: 'EgQQCRAM',
            }),
            signal,
          ).then((html) => parseYouTubeShorts(html)),
        ])
      : []
  const [fromChannels, fromSearch] = await Promise.all([channelResults, publicSearch])
  const results = [...fromChannels, ...fromSearch]
  const builds = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
  const errors = results.filter((result) => result.status === 'rejected')
  const allBuilds = mixBuilds(builds, search?.builds ?? [])
  return {
    builds: allBuilds,
    unavailable: !apiSucceeded && !innerSucceeded && errors.length === results.length,
    cursors: search?.cursors ?? innerCursors,
    note: allBuilds.length
      ? (search?.note ?? builds.length + ' YouTube Shorts loaded.')
      : errors.length
        ? 'YouTube: Could not load Shorts. Try again later.'
        : note || 'YouTube: No matching Shorts were found.',
  }
}

function mergeDuplicate(first: Build, second: Build): Build {
  const richness = (build: Build) => specs(build).filter(([, value]) => value).length
  const longerDescription = (second.blurb?.length ?? 0) > (first.blurb?.length ?? 0) ? second : first
  const difference = richness(second) - richness(first)
  const preferred = difference > 0 ? second : difference < 0 ? first : longerDescription
  const other = preferred === first ? second : first
  const defined = Object.fromEntries(
    Object.entries(preferred).filter(
      ([, value]) => value != null && value !== '' && (!Array.isArray(value) || value.length),
    ),
  )
  const result: Build = { ...other, ...defined, blurb: longerDescription.blurb }
  if (first.redditFeed) result.redditFeed = first.redditFeed
  if (result.media?.type === 'embed' && other.media?.type === 'embed' && !result.media.thumbnail) {
    result.media = { ...result.media, thumbnail: other.media.thumbnail }
  }
  return result
}

export function mixBuilds(...lists: Build[][]): Build[] {
  const builds = new Map<string, Build>()
  for (let row = 0; row < Math.max(0, ...lists.map((list) => list.length)); row++) {
    for (const list of lists) {
      const build = list[row]
      if (!build) continue
      const first = builds.get(build.id)
      builds.set(build.id, first ? mergeDuplicate(first, build) : build)
    }
  }
  return [...builds.values()]
}

export function manualSearchResults(eligible: Build[], results: Build[]) {
  const ids = new Set(results.map((build) => build.id))
  return eligible.filter((build) => ids.has(build.id))
}

export function catalogDiscoveryFeed(feeds: Feed[]): Feed {
  const continuations = feeds.flatMap((feed) => (feed.more ? [feed.more] : []))
  return {
    builds: mixBuilds(...feeds.map((feed) => feed.builds)),
    notes: {},
    more: continuations.length
      ? async () => {
          const results = await Promise.allSettled(continuations.map((next) => next()))
          return catalogDiscoveryFeed(
            results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])),
          )
        }
      : undefined,
  }
}

const pagingTargets = ['search', 'base', 'catalog'] as const
export type PagingTarget = (typeof pagingTargets)[number]

export function pagingTarget(
  deckCount: number,
  manualResultCount: number | undefined,
  base: Feed,
  search: Feed,
  catalog?: Feed,
  lastTarget?: PagingTarget,
) {
  if (deckCount > 1) return search.more && manualResultCount === 0 ? 'search' : undefined
  const continuations = { search: search.more, base: base.more, catalog: catalog?.more }
  const lastIndex = lastTarget ? pagingTargets.indexOf(lastTarget) : -1
  for (let offset = 1; offset <= pagingTargets.length; offset++) {
    const target = pagingTargets[(lastIndex + offset) % pagingTargets.length]
    if (continuations[target]) return target
  }
}

export function learnedQuery(affinities: Affinity[] = []) {
  const categories = new Set<string>()
  const terms = affinities
    .flatMap(({ feature, weight }) => {
      const [category, value] = feature.split(' · ', 2)
      if (
        weight <= 0 ||
        !value ||
        categories.has(category) ||
        !['Layout', 'Mount', 'Switch type', 'Sound', 'Case'].includes(category)
      )
        return []
      categories.add(category)
      return value.toLowerCase()
    })
    .slice(0, 4)
  return terms.length ? terms.join(' ') + ' mechanical keyboard' : ''
}

export async function fetchFeed(
  config: SourcesConfig,
  signal: AbortSignal,
  query = '',
  cursors?: Partial<Record<SocialSource, Record<string, string>>>,
): Promise<Feed> {
  const active = SOURCES.filter((source) => config[source].enabled && (!cursors || cursors[source]))
  const results = await Promise.all(
    active.map(async (source): Promise<SourceResult> => {
      try {
        return source === 'Reddit'
          ? await reddit(config, query, signal, cursors?.[source])
          : await youtube(config, query, signal, cursors?.[source])
      } catch {
        return { builds: [], note: source + ': Could not load posts. Try again later.', unavailable: true }
      }
    }),
  )
  const notes: Feed['notes'] = {}
  const next: NonNullable<typeof cursors> = {}
  results.forEach((result, i) => {
    notes[active[i]] = result.note
    if (result.cursors && Object.keys(result.cursors).length) next[active[i]] = result.cursors
  })
  return {
    builds: mixBuilds(...results.map((result) => result.builds)),
    notes,
    redditAttempts: results.find((result) => result.redditAttempts)?.redditAttempts,
    unavailable: results.length > 0 && results.every((result) => result.unavailable),
    more: Object.keys(next).length ? () => fetchFeed(config, signal, query, next) : undefined,
  }
}

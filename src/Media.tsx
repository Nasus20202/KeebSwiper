import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Film, Keyboard, Pause, Play } from 'lucide-react'
import type { Build } from './domain'
import { ExternalLink } from './ExternalLink'
import { subscribeToYouTubeErrors, youtubeEmbedUrl, youtubePlayerEvent, youtubePlayerOrigin } from './youtubePlayer'

export function Media({
  build,
  portrait = false,
  autoSound = false,
  controls = false,
}: {
  build: Build
  portrait?: boolean
  autoSound?: boolean
  controls?: boolean
}) {
  const frame = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const iframe = useRef<HTMLIFrameElement>(null)
  const [aspect, setAspect] = useState(0)
  const [frameAspect, setFrameAspect] = useState(0)
  const [pan, setPan] = useState(50)
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [photo, setPhoto] = useState(0)
  const [videoPlaying, setVideoPlaying] = useState(false)
  const media = build.media
  const embed = controls && !failed && media?.type === 'embed' && (expanded || autoSound) ? media.url : undefined
  const embedUrl = embed && youtubeEmbedUrl(embed, globalThis.location?.href)
  const clip = media?.type === 'video' ? media : undefined
  const image = media?.type === 'image' ? media.url : media?.type === 'gallery' ? media.urls[photo] : undefined

  useEffect(() => {
    const element = iframe.current
    if (!embedUrl || !element) return
    const listen = () =>
      element.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'keebswiper' }), youtubePlayerOrigin)
    const interval = window.setInterval(listen, 500)
    let subscribed = false
    const receive = (message: MessageEvent) => {
      const player = element.contentWindow
      const event = youtubePlayerEvent(message, player)
      if (event === 'onError') {
        setFailed(true)
      } else if (event && player && !subscribed) {
        subscribeToYouTubeErrors(player)
        subscribed = true
        window.clearInterval(interval)
      }
    }
    window.addEventListener('message', receive)
    listen()
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('message', receive)
    }
  }, [embedUrl])

  useEffect(() => {
    if (!frame.current || !controls) return
    const observer = new ResizeObserver(([entry]) => {
      setFrameAspect(entry.contentRect.width / entry.contentRect.height)
    })
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [controls])

  useEffect(() => {
    const player = video.current
    if (!player || !clip || failed) return
    const play = () => {
      if (autoSound) void player.play().catch(() => {})
    }
    const fallback = () => {
      player.src = clip.url
      play()
    }
    if (!clip.hls) return fallback()
    if (player.canPlayType('application/vnd.apple.mpegurl')) {
      player.src = clip.hls
      play()
      return
    }
    const manifest = clip.hls
    let canceled = false
    let dispose: (() => void) | undefined
    void import('hls.js')
      .then(({ default: Hls }) => {
        if (canceled) return
        if (!Hls.isSupported()) {
          fallback()
          return
        }
        const hls = new Hls({ enableWorker: false })
        dispose = () => hls.destroy()
        hls.on(Hls.Events.MANIFEST_PARSED, play)
        hls.on(Hls.Events.ERROR, (_, error) => {
          if (!error.fatal) return
          dispose?.()
          dispose = undefined
          if (clip.url === manifest) {
            setFailed(true)
            return
          }
          fallback()
        })
        hls.loadSource(manifest)
        hls.attachMedia(player)
      })
      .catch(() => {
        if (!canceled) fallback()
      })
    return () => {
      canceled = true
      dispose?.()
    }
  }, [autoSound, clip, failed])

  const style = { objectPosition: `${pan}% 50%` }
  return (
    <div className={`media${portrait ? ' portrait' : ''}`} ref={frame}>
      {image && !failed ? (
        <img
          src={image}
          alt={build.name}
          style={style}
          draggable={false}
          onError={() => setFailed(true)}
          onLoad={(event) => setAspect(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)}
        />
      ) : clip && !failed && controls ? (
        <video
          ref={video}
          playsInline
          controls={!portrait}
          preload="metadata"
          style={style}
          onError={() => setFailed(true)}
          onPlay={() => setVideoPlaying(true)}
          onPause={() => setVideoPlaying(false)}
          onEnded={() => setVideoPlaying(false)}
          onLoadedMetadata={(event) => setAspect(event.currentTarget.videoWidth / event.currentTarget.videoHeight)}
        />
      ) : media?.type === 'embed' ? (
        failed && controls ? (
          <>
            {media.thumbnail && <img src={media.thumbnail} alt={build.name} />}
            <div className="media-message embed-external">
              <ExternalLink href={build.url}>Open on YouTube</ExternalLink>
            </div>
          </>
        ) : embedUrl ? (
          <iframe
            ref={iframe}
            style={{ pointerEvents: portrait && !expanded ? 'none' : undefined }}
            src={embedUrl}
            title={build.name}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            onError={() => setFailed(true)}
          />
        ) : !controls && media.thumbnail ? (
          <img src={media.thumbnail} alt={build.name} loading="lazy" />
        ) : (
          <div className="media-message">
            <Film size={38} />
            {controls && (
              <button className="button" onClick={() => setExpanded(true)}>
                Play clip
              </button>
            )}
          </div>
        )
      ) : (
        <div className="media-message">
          <Keyboard size={44} />
          <span>{failed ? 'Media unavailable' : clip ? 'Video post' : 'No preview in this post'}</span>
        </div>
      )}
      {portrait && embedUrl && !expanded && (
        <button className="button media-play" onClick={() => setExpanded(true)}>
          <Play size={15} /> Play clip
        </button>
      )}
      {controls && media?.type === 'gallery' && (
        <div className="gallery-controls" aria-label="Gallery">
          <button
            className="button"
            aria-label="Previous photo"
            disabled={photo === 0}
            onClick={() => {
              setPhoto(photo - 1)
              setFailed(false)
              setPan(50)
            }}
          >
            ‹
          </button>
          <button
            className="button"
            aria-label="Next photo"
            disabled={photo === media.urls.length - 1}
            onClick={() => {
              setPhoto(photo + 1)
              setFailed(false)
              setPan(50)
            }}
          >
            ›
          </button>
        </div>
      )}
      {controls && portrait && !failed && media?.type === 'video' && (
        <button
          className="button media-play"
          onClick={() => {
            if (videoPlaying) video.current?.pause()
            else void video.current?.play().catch(() => {})
          }}
        >
          {videoPlaying ? <Pause size={15} /> : <Play size={15} />}
          {videoPlaying ? 'Pause' : 'Play video'}
        </button>
      )}
      {controls && !failed && media?.type !== 'embed' && aspect > frameAspect && frameAspect > 0 && (
        <label className="pan" title="Pan across media">
          <ArrowLeftRight size={16} />
          <input
            aria-label="Pan media left or right"
            type="range"
            min="0"
            max="100"
            value={pan}
            onChange={(event) => setPan(Number(event.currentTarget.value))}
          />
        </label>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Film, Keyboard, Pause, Play } from 'lucide-react'
import type { Build } from './domain'
import { ExternalLink } from './ExternalLink'
import { KeyboardArt } from './KeyboardArt'

export function Media({ build, portrait = false, autoSound = false, controls = false }: {
  build: Build; portrait?: boolean; autoSound?: boolean; controls?: boolean
}) {
  const frame = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [aspect, setAspect] = useState(0)
  const [frameAspect, setFrameAspect] = useState(0)
  const [pan, setPan] = useState(50)
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [videoPlaying, setVideoPlaying] = useState(false)
  const media = build.media

  useEffect(() => {
    if (!frame.current || !controls) return
    const observer = new ResizeObserver(([entry]) => {
      setFrameAspect(entry.contentRect.width / entry.contentRect.height)
    })
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [controls])

  useEffect(() => {
    if (!video.current) return
    if (autoSound) void video.current.play().catch(() => {})
    else video.current.pause()
  }, [autoSound, expanded, failed])

  const style = { objectPosition: `${pan}% 50%` }
  return <div className={`media${portrait ? ' portrait' : ''}`} ref={frame}>
    {media?.type === 'image' && !failed
      ? <img src={media.url} alt={build.name} style={style} draggable={false}
        onError={() => setFailed(true)}
        onLoad={event => setAspect(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)} />
      : media?.type === 'video' && !failed
        ? <video ref={video} src={media.url} playsInline controls={controls && !portrait}
          preload="metadata" style={style} onError={() => setFailed(true)}
          onPlay={() => setVideoPlaying(true)} onPause={() => setVideoPlaying(false)} onEnded={() => setVideoPlaying(false)}
          onLoadedMetadata={event => setAspect(event.currentTarget.videoWidth / event.currentTarget.videoHeight)} />
        : media?.type === 'embed'
          ? expanded
            ? <iframe src={media.url} title={build.name} allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
            : <div className="media-message">
              <Film size={38} />
              <button className="button" onClick={() => setExpanded(true)}>Play clip</button>
              <ExternalLink href={build.url}>Open on {build.source}</ExternalLink>
            </div>
          : build.source === 'Catalog'
            ? <KeyboardArt theme={build.theme} layout={build.layout} portrait={portrait} />
            : <div className="media-message"><Keyboard size={44} /><span>{failed ? 'Media unavailable' : 'No preview in this post'}</span></div>}
    {controls && portrait && !failed && media?.type === 'video' &&
      <button className="button media-play" onClick={() => {
        if (videoPlaying) video.current?.pause()
        else void video.current?.play().catch(() => {})
      }}>{videoPlaying ? <Pause size={15} /> : <Play size={15} />}{videoPlaying ? 'Pause' : 'Play video'}</button>}
    {controls && !failed && media?.type !== 'embed' && aspect > frameAspect * 1.15 &&
      <label className="pan" title="Pan across media">
        <ArrowLeftRight size={16} />
        <input aria-label="Pan media left or right" type="range" min="0" max="100" value={pan}
          onChange={event => setPan(Number(event.currentTarget.value))} />
      </label>}
  </div>
}

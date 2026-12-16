import { useEffect, useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import type { Build } from './domain'
import { playPreview, stopPreview } from './sound'

export function AudioPreview({ build, autoSound }: { build: Build; autoSound: boolean }) {
  const [playing, setPlaying] = useState(false)
  const [needsTap, setNeedsTap] = useState(false)
  const generation = useRef(0)
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined)
  const audio = useRef<HTMLAudioElement>(null)

  async function play() {
    const attempt = ++generation.current
    clearTimeout(timeout.current)
    try {
      if (audio.current) await audio.current.play()
      else await playPreview(build.sound)
      if (attempt !== generation.current) return
      setNeedsTap(false)
      setPlaying(true)
      if (!audio.current) timeout.current = setTimeout(() => setPlaying(false), 2100)
    } catch {
      if (attempt === generation.current) setNeedsTap(true)
    }
  }

  useEffect(() => {
    const player = audio.current
    if (autoSound) void play()
    return () => {
      generation.current++
      clearTimeout(timeout.current)
      player?.pause()
      stopPreview()
    }
  }, [autoSound, build.sound])

  return <>{build.recording && <audio ref={audio} preload="none" src={import.meta.env.BASE_URL + build.recording.file}
    onEnded={() => setPlaying(false)} />}
    <button className="sound-button" aria-label={playing ? 'Stop sound preview' : 'Play sound preview'}
    aria-pressed={playing} title={build.recording ? 'Recorded typing test' : 'Synthesized sound preview; not a recording.'}
    onClick={() => {
      if (playing) {
        generation.current++
        clearTimeout(timeout.current)
        if (audio.current) { audio.current.pause(); audio.current.currentTime = 0 }
        stopPreview()
        setPlaying(false)
      } else {
        void play()
      }
    }}>
    {playing ? <Square size={13} fill="currentColor" /> : <Volume2 size={15} />}
    {playing ? 'Playing' : needsTap ? 'Tap for sound' : build.recording ? 'Typing test' : 'Sound preview'}
  </button></>
}

import { useEffect, useRef, type PointerEvent, type WheelEvent } from 'react'
import { ChevronDown, Heart, RotateCcw, Star, X } from 'lucide-react'
import type { Build, Reaction } from './domain'
import { swipeGesture, type Gesture } from './gestures'
import { Media } from './Media'
import { Empty, Tags } from './Panels'

export function Actions({ vote, rewind }: { vote: (reaction: Reaction) => void; rewind?: () => void }) {
  return (
    <div className="actions" aria-label="Swipe actions">
      {rewind && (
        <button aria-label="Undo last swipe" className="undo" onClick={rewind}>
          <RotateCcw size={23} />
        </button>
      )}
      <button aria-label="Pass" className="reject" onClick={() => vote('reject')}>
        <X size={35} strokeWidth={2.9} />
      </button>
      <button aria-label="Super like" className="superLike" onClick={() => vote('superLike')}>
        <Star size={24} fill="currentColor" />
      </button>
      <button aria-label="Like" className="like" onClick={() => vote('like')}>
        <Heart size={29} fill="currentColor" />
      </button>
    </div>
  )
}

export function Deck({
  build,
  total,
  progress,
  autoSound,
  gesture,
  rewind,
  filters,
  sources,
  refresh,
  search,
  loading,
  status,
  noConcreteKeyboards,
}: {
  build?: Build
  total: number
  progress: number
  autoSound: boolean
  gesture: (value: Gesture, wheel?: boolean) => void
  rewind?: () => void
  filters: () => void
  sources: () => void
  refresh: () => void
  search: () => void
  loading: boolean
  status?: string | string[]
  noConcreteKeyboards?: boolean
}) {
  const drag = useRef<{ x: number; y: number; pointerId: number; lowerHalf: boolean }>(undefined)
  const wheel = useRef({ at: 0, delta: 0, triggered: false })
  const card = useRef<HTMLElement>(null)

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (!build || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
      if (event.target instanceof Element && event.target.closest('button, a, input, video, iframe, [contenteditable]'))
        return
      const mapping: Record<string, Gesture> = {
        ArrowLeft: 'reject',
        ArrowRight: 'like',
        ArrowUp: 'superLike',
        ArrowDown: 'details',
      }
      const action = mapping[event.key]
      if (action) {
        event.preventDefault()
        gesture(action)
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [build, gesture])

  function start(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button, a, input, label, iframe'))
      return
    const { top, height } = event.currentTarget.getBoundingClientRect()
    const lowerHalf = event.clientY >= top + height / 2
    drag.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, lowerHalf }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent<HTMLElement>) {
    const point = drag.current
    if (!point || point.pointerId !== event.pointerId || !card.current) return
    const dx = event.clientX - point.x
    const dy = event.clientY - point.y
    const [x, y] = [dx * 0.27, dy * 0.14]
    card.current.style.transform = `translate(${x}px, ${y}px) rotate(${dx * 0.025}deg)`
    const action = swipeGesture(dx, dy, point.lowerHalf)
    if (action) card.current.dataset.gesture = action
    else delete card.current.dataset.gesture
  }

  function end(event: PointerEvent<HTMLElement>, canceled = false) {
    const point = drag.current
    if (!point || point.pointerId !== event.pointerId) return
    drag.current = undefined
    if (card.current) {
      card.current.style.transform = ''
      delete card.current.dataset.gesture
    }
    const action = !canceled && swipeGesture(event.clientX - point.x, event.clientY - point.y, point.lowerHalf)
    if (action) gesture(action)
  }

  function scroll(event: WheelEvent) {
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    if (event.target instanceof Element && event.target.closest('input, iframe')) return
    const now = performance.now()
    if (now - wheel.current.at > 190) wheel.current = { at: now, delta: 0, triggered: false }
    wheel.current.at = now
    if (wheel.current.triggered) return
    wheel.current.delta += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 64 : 1)
    if (Math.abs(wheel.current.delta) >= 54) {
      const delta = wheel.current.delta
      wheel.current.triggered = true
      gesture(delta > 0 ? 'details' : 'superLike', true)
    }
  }

  if (!build)
    return (
      <div className="panel deck-empty">
        <Empty
          title={
            loading
              ? 'Loading keyboards…'
              : status
                ? 'No cards could be loaded'
                : noConcreteKeyboards
                  ? 'No named keyboards found'
                  : "You're all caught up"
          }
          note={
            loading
              ? 'Looking for keyboards on your enabled sources.'
              : status ||
                (noConcreteKeyboards
                  ? 'Swipe only shows posts and videos that name a specific keyboard. Refresh or search for a model.'
                  : 'Widen your filters, refresh your sources, or undo your last swipe.')
          }
        >
          <div className="button-row">
            {status ? (
              <button className="button primary" onClick={sources}>
                Open sources
              </button>
            ) : (
              <button className="button primary" onClick={filters}>
                Change filters
              </button>
            )}
            <button className="button secondary" onClick={refresh} disabled={loading}>
              Refresh
            </button>
            <button className="button secondary" onClick={search}>
              Search more
            </button>
            {!status && (
              <button className="button secondary" onClick={sources}>
                Open sources
              </button>
            )}
            {rewind && (
              <button className="button secondary" onClick={rewind}>
                Undo swipe
              </button>
            )}
          </div>
        </Empty>
      </div>
    )

  return (
    <section className="deck" onWheel={scroll} aria-label="Swipe deck">
      <article
        key={build.id}
        ref={card}
        className="swipe-card"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={(event) => end(event, true)}
        onLostPointerCapture={(event) => end(event, true)}
      >
        <Media build={build} portrait autoSound={autoSound} controls />
        <div className="card-top" aria-hidden="true">
          <div className="story">
            {Array.from({ length: Math.min(5, total + progress) }, (_, i) => (
              <i key={i} className={i === progress % 5 ? 'active' : undefined} />
            ))}
          </div>
          <span>{build.source}</span>
        </div>
        <span className="swipe-stamp reject" aria-hidden="true">
          PASS
        </span>
        <span className="swipe-stamp like" aria-hidden="true">
          LIKE
        </span>
        <span className="swipe-stamp superLike" aria-hidden="true">
          SUPER LIKE
        </span>
        <div className="card-copy">
          <div className="card-credit">{build.credit}</div>
          <h1>{build.name}</h1>
          <Tags build={build} />
          <button className="details-button" aria-label="Show build details" onClick={() => gesture('details')}>
            <ChevronDown size={26} />
          </button>
        </div>
      </article>
      <Actions vote={gesture} rewind={rewind} />
      <span className="deck-hint">
        Swipe to decide <i /> Scroll down for build specs
      </span>
    </section>
  )
}

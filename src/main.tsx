import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Heart, Keyboard, Layers2, SlidersHorizontal, Sparkles, UserRound } from 'lucide-react'
import { catalog } from './catalog'
import { Actions, Deck } from './Deck'
import { matches, type Build, type Filters, type Profile, type Reaction } from './domain'
import { learn, loadEngine } from './engine/model'
import type { Gesture } from './gestures'
import { Detail, FilterPanel, Likes, ProfilePanel, Suggestions } from './Panels'
import { addVote, readProfile, updateProfile, type LocalProfile } from './persistence'
import { fetchFeed, type Feed, type SourcesConfig } from './sources'
import './styles.css'

const tabs = [
  ['Swipe', Layers2],
  ['Filters', SlidersHorizontal],
  ['My likes', Heart],
  ['Suggestions', Sparkles],
  ['Profile', UserRound],
] as const
type Tab = typeof tabs[number][0]

function App() {
  const [profile, setProfile] = useState(readProfile)
  const [persistent, setPersistent] = useState(true)
  const [tab, setTab] = useState<Tab>('Swipe')
  const [detail, setDetail] = useState<Build>()
  const [currentId, setCurrentId] = useState<string>()
  const [feed, setFeed] = useState<Feed>({ builds: [], notes: {} })
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [model, setModel] = useState<Profile>()
  const [modelError, setModelError] = useState(false)
  const [toast, setToast] = useState('')
  const main = useRef<HTMLElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const lastVote = useRef(0)
  const currentProfile = useRef(profile)

  function changeProfile(change: (profile: LocalProfile) => LocalProfile) {
    const result = updateProfile(currentProfile.current, change)
    currentProfile.current = result.profile
    setProfile(result.profile)
    setPersistent(result.persistent)
  }

  const sourceSettings = profile.sources
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void fetchFeed(sourceSettings, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setFeed(result)
      setLoading(false)
    })
    return () => controller.abort()
  }, [sourceSettings, refresh])

  const votes = profile.votes
  const filters = profile.filters
  useEffect(() => {
    let canceled = false
    void loadEngine().then(() => {
      if (!canceled) setModel(learn(votes, catalog))
    }).catch(() => {
      if (!canceled) setModelError(true)
    })
    return () => { canceled = true }
  }, [votes])

  useEffect(() => { if (main.current) main.current.scrollTop = 0 }, [tab, detail])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const history = new Set(votes.map(vote => vote.build.id))
  const offline = catalog.filter(build => matches(build, filters))
  const online = feed.builds.filter(build => build.source !== 'Catalog' && sourceSettings[build.source].enabled && matches(build, filters))
  const deck: Build[] = []
  for (let i = 0; i < Math.max(offline.length, online.length); i++) {
    for (const build of [offline[i], online[i]]) {
      if (build && !history.has(build.id)) deck.push(build)
    }
  }
  const current = deck.find(build => build.id === currentId) ?? deck[0]

  function announce(message: string) {
    clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = setTimeout(() => setToast(''), 1700)
  }

  function select(next: Tab) {
    clearTimeout(toastTimer.current)
    setToast('')
    setDetail(undefined)
    setTab(next)
  }

  function vote(build: Build, reaction: Reaction) {
    const now = performance.now()
    if (now - lastVote.current < 325 && lastVote.current !== 0) return
    lastVote.current = now
    changeProfile(previous => ({ ...previous, votes: addVote(previous.votes, { build, reaction }) }))
    setCurrentId(deck[deck.indexOf(build) + 1]?.id)
    setDetail(undefined)
    announce({ reject: 'Passed', like: 'Added to My likes', superLike: 'Super liked ★' }[reaction])
  }

  function gesture(action: Gesture) {
    if (!current) return
    if (action === 'details') setDetail(current)
    else vote(current, action)
  }

  function undo() {
    const previous = votes.at(-1)
    if (!previous) return
    lastVote.current = 0
    changeProfile(state => ({ ...state, votes: state.votes.filter(vote => vote.build.id !== previous.build.id) }))
    setCurrentId(previous.build.id)
    announce('Last swipe undone')
  }

  function apply(next: Filters, sources: SourcesConfig) {
    changeProfile(previous => ({ ...previous, filters: next, sources }))
    setCurrentId(undefined)
    setRefresh(value => value + 1)
    select('Swipe')
    announce('Filters applied')
  }

  const isDeck = tab === 'Swipe' && !detail
  return <div className="app">
    <header className="topbar">
      <button className="brand" onClick={() => select('Swipe')} aria-label="KeebSwiper home"><Keyboard size={25} strokeWidth={2.45} /><span>keebswiper</span></button>
      <button className="icon-button" onClick={() => select('Filters')} aria-label="Discovery settings"><SlidersHorizontal size={21} /></button>
    </header>
    {!persistent && <div className="storage-warning" role="alert">Local storage is unavailable. Swipes may be lost when the app closes.</div>}
    <main ref={main} className={isDeck ? 'deck-main' : undefined}>
      {detail ? <Detail build={detail} back={() => setDetail(undefined)} autoSound={profile.autoSound} />
        : tab === 'Swipe' ? <Deck build={current} total={deck.length} autoSound={profile.autoSound}
          gesture={gesture} rewind={votes.length ? undo : undefined} filters={() => select('Filters')} />
          : tab === 'Filters' ? <FilterPanel filters={filters} sourceSettings={sourceSettings} notes={feed.notes} loading={loading} apply={apply} />
            : tab === 'My likes' ? <Likes votes={votes} open={setDetail} />
              : tab === 'Suggestions' ? <Suggestions model={model} modelError={modelError} voted={votes.length > 0}
                available={catalog.filter(build => matches(build, { ...filters, catalog: true }))} saved={profile.saved} open={setDetail}
                save={id => changeProfile(previous => ({ ...previous,
                  saved: previous.saved.includes(id) ? previous.saved.filter(item => item !== id) : [...previous.saved, id],
                }))} />
                : <ProfilePanel votes={votes} model={model} autoSound={profile.autoSound}
                  setAutoSound={autoSound => changeProfile(previous => ({ ...previous, autoSound }))}
                  reset={() => { setCurrentId(undefined); changeProfile(previous => ({ ...previous, votes: [], saved: [] })); announce('Taste profile reset') }} />}
    </main>
    {detail && tab === 'Swipe' && <div className="detail-actions"><Actions vote={reaction => vote(detail, reaction)} /></div>}
    <nav className="bottom" aria-label="Main navigation">
      {tabs.map(([label, Icon]) => <button key={label} onClick={() => select(label)} aria-current={label === tab ? 'page' : undefined}>
        <Icon size={22} strokeWidth={label === tab ? 2.35 : 1.8} /><span>{label}</span>
      </button>)}
    </nav>
    <div className="toast" role="status">{toast}</div>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)

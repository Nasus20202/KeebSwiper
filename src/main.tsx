import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { exit, onBackButtonPress } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Keyboard, SlidersHorizontal } from 'lucide-react'
import { CatalogBrowser } from './CatalogBrowser'
import {
  catalogEnricher,
  discoveryNames,
  filterCatalog,
  loadCatalog,
  type CatalogItem,
  type CatalogStatus,
} from './catalog'
import { Actions, Deck } from './Deck'
import { matches, type Build, type Filters, type Profile, type Reaction } from './domain'
import { learn, loadEngine } from './engine/model'
import type { Gesture } from './gestures'
import { MainNavigation, type Screen } from './MainNavigation'
import { backDestination } from './navigation'
import { Detail, FilterPanel, Likes, ProfilePanel, Suggestions } from './Panels'
import {
  addVote,
  canRememberDeckCard,
  rateCatalogItem,
  readProfile,
  restoreDeckCard,
  undoVote,
  updateProfile,
  type ProfileChange,
} from './persistence'
import { discoveryRelevance, relevantBuilds, relevantCard } from './relevance'
import {
  catalogDiscoveryFeed,
  fetchFeed,
  learnedQuery,
  manualSearchResults,
  mixBuilds,
  pagingTarget,
  type PagingTarget,
  sourceIncludesBuild,
  type Feed,
  type SourcesConfig,
} from './sources'
import './styles.css'

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function transitionPage(update: () => void) {
  if (typeof document.startViewTransition !== 'function' || reduceMotion()) {
    update()
    return
  }
  document.startViewTransition(() => flushSync(update))
}

function App() {
  const [profile, setProfile] = useState(readProfile)
  const [persistent, setPersistent] = useState(true)
  const [tab, setTab] = useState<Screen>('Swipe')
  const [detail, setDetail] = useState<Build>()
  const [confirmReset, setConfirmReset] = useState(false)
  const [currentId, setCurrentId] = useState<string>()
  const [progress, setProgress] = useState(0)
  const [feed, setFeed] = useState<Feed>({ builds: [], notes: {} })
  const [searchFeed, setSearchFeed] = useState<Feed>({ builds: [], notes: {} })
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [discovered, setDiscovered] = useState<Feed>({ builds: [], notes: {} })
  const [discovering, setDiscovering] = useState(false)
  const [manualQuery, setManualQuery] = useState('')
  const [searchLoading, setSearchLoading] = useState(false)
  const [paging, setPaging] = useState(false)
  const [pagination, setPagination] = useState<{ count: number; lastTarget?: PagingTarget }>({ count: 0 })
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [model, setModel] = useState<Profile>()
  const [modelError, setModelError] = useState(false)
  const [toast, setToast] = useState('')
  const main = useRef<HTMLElement>(null)
  const catalogScroll = useRef(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const currentProfile = useRef(profile)
  const pendingChanges = useRef<ProfileChange[]>([])
  const wheelDetails = useRef(0)

  function changeProfile(change: ProfileChange) {
    const result = updateProfile(currentProfile.current, change, undefined, pendingChanges.current)
    if (result.persistent) pendingChanges.current = []
    else pendingChanges.current.push(change)
    currentProfile.current = result.profile
    setProfile(result.profile)
    setPersistent(result.persistent)
    return result.profile
  }

  const sourceSettings = profile.sources
  useEffect(() => {
    let active = true
    void loadCatalog(
      (items) => {
        if (active) setCatalog(items)
      },
      (status) => {
        if (active)
          setCatalogStatus((previous) => [...previous.filter((entry) => entry.source !== status.source), status])
      },
    )
      .catch(() => {})
      .finally(() => {
        if (active) setCatalogLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const enrich = useMemo(() => catalogEnricher(catalog), [catalog])
  useEffect(() => {
    setDiscovered({ builds: [], notes: {} })
    setDiscovering(catalog.length > 0)
    if (!catalog.length) return
    const controller = new AbortController()
    void loadEngine()
      .then(() => {
        if (controller.signal.aborted) return []
        const history = currentProfile.current.votes.map((vote) => ({ ...vote, build: enrich(vote.build) }))
        const names = discoveryNames(catalog, learn(history, catalog).recommendations)
        return Promise.all(names.map((name) => fetchFeed(sourceSettings, controller.signal, name)))
      })
      .then((pages) => {
        if (!controller.signal.aborted) setDiscovered(catalogDiscoveryFeed(pages))
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setDiscovering(false)
      })
    return () => controller.abort()
  }, [catalog, enrich, sourceSettings, refresh])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    void loadEngine()
      .then(() => fetchFeed(sourceSettings, controller.signal))
      .then((result) => {
        if (controller.signal.aborted) return
        setFeed(result)
        setLoading(false)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setFeed({ builds: [], notes: {} })
        setLoading(false)
        setModelError(true)
      })
    return () => controller.abort()
  }, [sourceSettings, refresh])

  const votes = profile.votes
  const filters = profile.filters
  const eligibleCatalog = useMemo(() => filterCatalog(catalog, filters), [catalog, filters])
  const query = manualQuery || learnedQuery(model?.affinities)
  useEffect(() => {
    setSearchFeed({ builds: [], notes: {} })
    if (!query) {
      setSearchLoading(false)
      return
    }
    const controller = new AbortController()
    setSearchLoading(true)
    const timer = setTimeout(
      () => {
        void loadEngine()
          .then(() => fetchFeed(sourceSettings, controller.signal, query))
          .then((result) => {
            if (!controller.signal.aborted) setSearchFeed(result)
          })
          .catch(() => {})
          .finally(() => {
            if (!controller.signal.aborted) setSearchLoading(false)
          })
      },
      manualQuery ? 0 : 750,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [sourceSettings, query, manualQuery, refresh])

  const liveBuilds = useMemo(
    () => mixBuilds(searchFeed.builds, discovered.builds, feed.builds).map(enrich),
    [searchFeed, discovered, feed, enrich],
  )
  const eligible = useMemo(
    () => liveBuilds.filter((build) => sourceIncludesBuild(sourceSettings, build) && matches(build, filters)),
    [liveBuilds, sourceSettings, filters],
  )
  const relevance = useMemo(() => discoveryRelevance(catalog), [catalog])
  const available = useMemo(() => relevantBuilds(eligible, relevance), [eligible, relevance])
  const manualResults = useMemo(
    () => (manualQuery ? manualSearchResults(eligible, searchFeed.builds) : undefined),
    [manualQuery, eligible, searchFeed.builds],
  )
  const suggestionBuilds = manualResults ?? available
  useEffect(() => {
    let canceled = false
    void loadEngine()
      .then(() => {
        if (!canceled)
          setModel(
            learn(
              votes.map((vote) => ({ ...vote, build: enrich(vote.build) })),
              [...suggestionBuilds, ...eligibleCatalog],
            ),
          )
      })
      .catch(() => {
        if (!canceled) setModelError(true)
      })
    return () => {
      canceled = true
    }
  }, [votes, suggestionBuilds, eligibleCatalog, enrich])

  useLayoutEffect(() => {
    const page = main.current
    if (!page) return
    page.scrollTop = tab === 'Catalog' && !detail ? catalogScroll.current : 0
    if (typeof document.startViewTransition === 'function' || reduceMotion()) return
    const animation = page.animate(
      [
        { opacity: 0.65, translate: '0 6px' },
        { opacity: 1, translate: 'none' },
      ],
      {
        duration: 190,
        easing: 'ease-out',
      },
    )
    return () => animation.cancel()
  }, [tab, detail])
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const androidBack = useEffectEvent(() => {
    switch (backDestination({ detail: !!detail, confirmReset, onSwipe: tab === 'Swipe' })) {
      case 'closeDetails':
        showDetails()
        break
      case 'cancelReset':
        setConfirmReset(false)
        break
      case 'swipe':
        select('Swipe')
        break
      case 'exit':
        void exit().catch(() => announce('Could not close KeebSwiper'))
    }
  })

  useEffect(() => {
    if (!isTauri() || !/\bAndroid\b/i.test(navigator.userAgent)) return
    const listener = onBackButtonPress(() => androidBack()).catch(() => undefined)
    return () => {
      void listener.then((handle) => handle?.unregister()).catch(() => {})
    }
  }, [])

  const history = new Set(votes.map((vote) => vote.build.id))
  const lastSwipe = votes.filter((vote) => vote.build.source !== 'Catalog').at(-1)
  const deck = relevantBuilds(
    eligible.filter((build) => !history.has(build.id)),
    relevance,
  )
  const resolveCard = (build: Build) =>
    relevantCard(liveBuilds.find((item) => item.id === build.id) ?? enrich(build), relevance)
  const savedCard = restoreDeckCard(profile, resolveCard)
  const activeCardId = profile.deck.active?.id
  const current =
    deck.find((build) => build.id === currentId) ??
    savedCard ??
    deck.find((build) => !profile.deck.seen.includes(build.id)) ??
    deck[0]
  const liveCount = liveBuilds.length
  const noConcreteKeyboards = !current && liveCount > 0 && !liveBuilds.some(relevance)
  const sourceNotes = Object.values({ ...feed.notes, ...searchFeed.notes })
  const deckStatus = modelError
    ? 'The on-device engine could not start. Reload the app to try again.'
    : liveCount
      ? undefined
      : sourceNotes.length
        ? sourceNotes
        : 'Turn on a source to discover keyboards.'

  useEffect(() => {
    if (!current || !canRememberDeckCard(activeCardId, current.id, catalogLoading)) return
    changeProfile((state) => ({
      ...state,
      deck: {
        active: current,
        seen: [...new Set([...state.deck.seen, current.id])].slice(-500),
      },
    }))
  }, [current, activeCardId, catalogLoading])

  useEffect(() => {
    setPagination({ count: 0 })
  }, [sourceSettings, refresh, query])
  const target = pagingTarget(deck.length, manualResults?.length, feed, searchFeed, discovered, pagination.lastTarget)
  const nextPage =
    target === 'search'
      ? searchFeed.more
      : target === 'catalog'
        ? discovered.more
        : target === 'base'
          ? feed.more
          : undefined
  useEffect(() => {
    if (!nextPage || pagination.count >= 4 || loading || searchLoading) return
    let stale = false
    setPaging(true)
    const applyPage = target === 'search' ? setSearchFeed : target === 'catalog' ? setDiscovered : setFeed
    void nextPage()
      .then((next) => {
        if (stale) return
        applyPage((previous) =>
          previous.more === nextPage
            ? {
                ...previous,
                builds: [...new Map([...previous.builds, ...next.builds].map((build) => [build.id, build])).values()],
                notes: { ...previous.notes, ...next.notes },
                more: next.more,
              }
            : previous,
        )
        setPagination(({ count }) => ({ count: count + 1, lastTarget: target }))
      })
      .finally(() => {
        if (!stale) setPaging(false)
      })
    return () => {
      stale = true
      setPaging(false)
    }
  }, [nextPage, target, loading, searchLoading, pagination.count])

  useLayoutEffect(() => {
    const element = main.current
    if (!detail || !element) return
    const preventMomentum = (event: WheelEvent) => {
      if (performance.now() < wheelDetails.current) event.preventDefault()
    }
    element.addEventListener('wheel', preventMomentum, { passive: false })
    return () => element.removeEventListener('wheel', preventMomentum)
  }, [detail])

  function announce(message: string) {
    clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = setTimeout(() => setToast(''), 1700)
  }

  function select(next: Screen) {
    clearTimeout(toastTimer.current)
    setToast('')
    if (next === tab && !detail) return
    transitionPage(() => {
      if (next !== tab) catalogScroll.current = 0
      setDetail(undefined)
      setConfirmReset(false)
      setTab(next)
    })
  }

  function showDetails(build?: Build) {
    transitionPage(() => {
      if (tab === 'Catalog' && build && !detail) catalogScroll.current = main.current?.scrollTop ?? 0
      setDetail(build)
    })
  }

  function vote(build: Build, reaction: Reaction) {
    if (currentProfile.current.votes.some((item) => item.build.id === build.id)) return
    const following = deck[deck.indexOf(build) + 1] ?? deck.find((item) => item.id !== build.id)
    changeProfile((previous) => ({
      ...previous,
      votes: addVote(previous.votes, { build, reaction }),
      deck: {
        active: following,
        seen: [...new Set([...previous.deck.seen, build.id])].slice(-500),
      },
    }))
    setProgress((count) => count + 1)
    setCurrentId(following?.id)
    if (detail) showDetails()
    announce({ reject: 'Passed', like: 'Added to My likes', superLike: 'Super liked ★' }[reaction])
  }

  function gesture(action: Gesture, wheel = false) {
    if (!current) return
    if (action === 'details') {
      wheelDetails.current = wheel ? performance.now() + 300 : 0
      showDetails(current)
    } else vote(current, action)
  }

  function undo() {
    const previous = lastSwipe
    if (!previous) return
    const result = changeProfile((state) => undoVote(state, previous.build, resolveCard))
    if (result.votes.some((vote) => vote.build.id === previous.build.id)) {
      announce('This card is no longer eligible for the swipe deck')
      return
    }
    setProgress((count) => Math.max(0, count - 1))
    setCurrentId(previous.build.id)
    announce('Last swipe undone')
  }

  function apply(next: Filters) {
    changeProfile((previous) => ({ ...previous, filters: next, deck: { ...previous.deck, active: undefined } }))
    setCurrentId(undefined)
    setRefresh((value) => value + 1)
    select('Swipe')
    announce('Filters applied')
  }

  const isDeck = tab === 'Swipe' && !detail
  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => select('Swipe')} aria-label="KeebSwiper home">
          <Keyboard size={25} strokeWidth={2.45} />
          <span>keebswiper</span>
        </button>
        <button className="icon-button" onClick={() => select('Filters')} aria-label="Discovery settings">
          <SlidersHorizontal size={21} />
        </button>
      </header>
      {!persistent && (
        <div className="storage-warning" role="alert">
          Local storage is unavailable. Swipes may be lost when the app closes.
        </div>
      )}
      <main ref={main} className={isDeck ? 'deck-main' : undefined}>
        {tab === 'Catalog' && (
          <CatalogBrowser
            items={catalog}
            loading={catalogLoading}
            hidden={!!detail}
            open={showDetails}
            native={isTauri()}
          />
        )}
        {detail ? (
          <Detail
            build={detail.source === 'Catalog' ? detail : enrich(detail)}
            back={() => showDetails()}
            autoSound={profile.autoSound}
            catalogRating={
              detail.source === 'Catalog'
                ? {
                    reaction: votes.find((vote) => vote.build.id === detail.id)?.reaction,
                    rate: (reaction) => {
                      changeProfile((previous) => rateCatalogItem(previous, detail, reaction))
                      announce(reaction === 'like' ? 'Added to My likes' : 'Super liked ★')
                    },
                  }
                : undefined
            }
          />
        ) : tab === 'Swipe' ? (
          <Deck
            build={current}
            total={Math.max(deck.length, current ? 1 : 0)}
            progress={progress}
            autoSound={profile.autoSound}
            gesture={gesture}
            rewind={lastSwipe ? undo : undefined}
            filters={() => select('Filters')}
            sources={() => select('Profile')}
            refresh={() => setRefresh((value) => value + 1)}
            search={() => select('Suggestions')}
            loading={loading || searchLoading || discovering || paging}
            status={deckStatus}
            noConcreteKeyboards={noConcreteKeyboards}
          />
        ) : tab === 'Filters' ? (
          <FilterPanel filters={filters} apply={apply} />
        ) : tab === 'My likes' ? (
          <Likes votes={votes} open={showDetails} />
        ) : tab === 'Suggestions' ? (
          <Suggestions
            model={model}
            modelError={modelError}
            votedIds={history}
            available={suggestionBuilds}
            catalog={eligibleCatalog}
            saved={profile.saved}
            open={showDetails}
            query={manualQuery}
            learned={learnedQuery(model?.affinities)}
            search={(value) => {
              setManualQuery(value)
              setRefresh((count) => count + 1)
            }}
            searching={query ? searchLoading || (paging && target === 'search') : loading}
            searchNotes={searchFeed.notes}
            sourcesUnavailable={query ? searchFeed.unavailable : feed.unavailable}
            openSources={() => select('Profile')}
            save={(build) =>
              changeProfile((previous) => ({
                ...previous,
                saved: previous.saved.some((item) => item.id === build.id)
                  ? previous.saved.filter((item) => item.id !== build.id)
                  : [...previous.saved, build],
              }))
            }
          />
        ) : tab === 'Profile' ? (
          <ProfilePanel
            votes={votes}
            model={model}
            autoSound={profile.autoSound}
            sourceSettings={sourceSettings}
            notes={feed.notes}
            redditAttempts={feed.redditAttempts}
            catalogStatus={catalogStatus}
            loading={loading}
            confirmReset={confirmReset}
            setConfirmReset={setConfirmReset}
            saveSources={(sources: SourcesConfig) => {
              changeProfile((previous) => ({
                ...previous,
                sources,
                deck:
                  previous.deck.active && !sourceIncludesBuild(sources, previous.deck.active)
                    ? { ...previous.deck, active: undefined }
                    : previous.deck,
              }))
              setRefresh((value) => value + 1)
            }}
            setAutoSound={(autoSound) => changeProfile((previous) => ({ ...previous, autoSound }))}
            reset={() => {
              setProgress(0)
              setCurrentId(undefined)
              changeProfile((previous) => ({ ...previous, votes: [], saved: [], deck: { seen: [] } }))
              announce('Taste profile reset')
            }}
          />
        ) : null}
      </main>
      {detail && tab === 'Swipe' && (
        <div className="detail-actions">
          <Actions vote={(reaction) => vote(detail, reaction)} />
        </div>
      )}
      <MainNavigation screen={tab} select={select} />
      <div className="toast" role="status">
        {toast}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)

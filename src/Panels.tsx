import { isTauri } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import { Heart, Keyboard, Sparkles, Star, UserRound } from 'lucide-react'
import type { CatalogItem, CatalogStatus } from './catalog'
import { databaseSections, type DetailRow } from './databaseDetails'
import {
  defaultFilters,
  FILTER_GROUPS,
  MAX_BUDGET,
  money,
  SOURCES,
  specs,
  type Build,
  type Filters,
  type Profile,
  type Reaction,
  type Vote,
} from './domain'
import { ExternalLink } from './ExternalLink'
import { lookupBoard } from './keyboardDb'
import { Media } from './Media'
import { defaultSources, type Feed, type SourcesConfig } from './sources'

export function Tags({ build }: { build: Build }) {
  return (
    <div className="chips">
      {[build.layout, build.sound, build.switchType].filter(Boolean).map((tag) => (
        <span className="chip" key={tag}>
          {tag}
        </span>
      ))}
    </div>
  )
}

export function Empty({
  title,
  note,
  children,
}: {
  title: string
  note: string | string[]
  children?: React.ReactNode
}) {
  return (
    <div className="empty">
      <Keyboard size={33} />
      <h2>{title}</h2>
      {[note].flat().map((line) => (
        <p key={line}>{line}</p>
      ))}
      {children}
    </div>
  )
}

function DatabaseFields({ rows }: { rows: DetailRow[] }) {
  return (
    <dl className="parts">
      {rows.map(({ key, label, value }) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            <DatabaseValue value={value} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function DatabaseValue({ value }: { value: DetailRow['value'] }) {
  if (typeof value === 'string') return value
  if ('rows' in value) return <DatabaseFields rows={value.rows} />
  return (
    <ol>
      {value.items.map((item, index) => (
        <li key={index}>
          <DatabaseValue value={item} />
        </li>
      ))}
    </ol>
  )
}

export function Detail({
  build,
  back,
  autoSound,
  catalogRating,
}: {
  build: Build
  back: () => void
  autoSound: boolean
  catalogRating?: { reaction?: Reaction; rate: (reaction: Exclude<Reaction, 'reject'>) => void }
}) {
  const [lookup, setLookup] = useState<{ build: Build; result: Awaited<ReturnType<typeof lookupBoard>> }>()
  useEffect(() => {
    if (build.source === 'Catalog' && build.credit !== 'KeyboarDB') return
    let active = true
    void lookupBoard(build, true).then((result) => {
      if (active) setLookup({ build, result })
    })
    return () => {
      active = false
    }
  }, [build])
  const enrichment = lookup?.build === build ? lookup.result : undefined
  const databaseDetails = [...(build.databaseDetails ?? []), ...(enrichment?.details ? [enrichment.details] : [])]
  return (
    <section className="detail">
      <button className="button secondary back" onClick={back}>
        ← Back
      </button>
      {build.source !== 'Catalog' && <Media key={build.id} build={build} controls autoSound={autoSound} />}
      <div className="panel">
        <div className="heading-row">
          <h1>{build.name}</h1>
          {build.price !== undefined && <span className="chip">~{money(build.price)}</span>}
        </div>
        <ExternalLink href={build.url}>{build.credit}</ExternalLink>
        {(build.duration || build.views) && (
          <p className="muted">{[build.duration, build.views].filter(Boolean).join(' · ')}</p>
        )}
        {catalogRating && (
          <div className="button-row">
            <button
              className="button secondary"
              aria-pressed={catalogRating.reaction === 'like'}
              onClick={() => catalogRating.rate('like')}
            >
              Like
            </button>
            <button
              className="button secondary"
              aria-pressed={catalogRating.reaction === 'superLike'}
              onClick={() => catalogRating.rate('superLike')}
            >
              Super like
            </button>
          </div>
        )}
        {build.blurb && <p className="blurb">{build.blurb}</p>}
        <h2 className="section-title">{build.source === 'Catalog' ? 'Specifications' : 'Build specs'}</h2>
        <dl className="specs">
          {specs({ ...build, ...enrichment?.added }).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value ?? 'Unknown'}</dd>
            </div>
          ))}
        </dl>
        {enrichment && <ExternalLink href={enrichment.url}>Board specs from KeyboarDB</ExternalLink>}
        {build.databaseLinks
          ?.filter(({ url }) => enrichment?.url !== url)
          .map(({ label, url }) => (
            <div key={url}>
              <ExternalLink href={url}>Specs from {label}</ExternalLink>
            </div>
          ))}
        <h2 className="section-title">Sound profile</h2>
        <p className="muted">{build.sound || 'Unknown'}</p>
        {!!databaseDetails.length && (
          <section>
            <h2 className="section-title">Database details</h2>
            {databaseDetails.map((record) => (
              <section className="filter-group" key={record.id}>
                <h3>{record.title}</h3>
                <ExternalLink href={record.url}>{record.label}</ExternalLink>
                {databaseSections(record).map(({ section, rows }) => (
                  <section className="database-group" key={section}>
                    <h4>{section}</h4>
                    <DatabaseFields rows={rows} />
                  </section>
                ))}
              </section>
            ))}
          </section>
        )}
      </div>
    </section>
  )
}

export function FilterPanel({ filters, apply }: { filters: Filters; apply: (filters: Filters) => void }) {
  const [draft, setDraft] = useState(filters)
  return (
    <form
      className="panel"
      onSubmit={(event) => {
        event.preventDefault()
        apply(draft)
      }}
    >
      <div className="eyebrow">Discovery settings</div>
      <h1>Filters</h1>
      <p className="intro">Tap the traits you want to exclude from your deck and suggestions.</p>
      {FILTER_GROUPS.map(([name, field, options]) => (
        <section className="filter-group" key={field}>
          <h2>{name}</h2>
          <div className="chips">
            {options.map((value) => {
              const excluded = draft.exclude[field].includes(value)
              return (
                <button
                  type="button"
                  className="chip"
                  key={value}
                  aria-pressed={excluded}
                  onClick={() =>
                    setDraft((previous) => ({
                      ...previous,
                      exclude: {
                        ...previous.exclude,
                        [field]: excluded
                          ? previous.exclude[field].filter((item) => item !== value)
                          : [...previous.exclude[field], value],
                      },
                    }))
                  }
                >
                  {excluded && '− '}
                  {value}
                </button>
              )
            })}
          </div>
        </section>
      ))}
      <section className="filter-group">
        <label className="heading-row" htmlFor="budget">
          <strong>Max budget</strong>
          <span className="accent">{draft.max === MAX_BUDGET ? 'Any price' : money(draft.max)}</span>
        </label>
        <input
          id="budget"
          type="range"
          min="50"
          max={MAX_BUDGET}
          step="5"
          value={draft.max}
          onChange={(event) => setDraft({ ...draft, max: Number(event.currentTarget.value) })}
        />
        <small>With a budget set, listings without prices are hidden.</small>
      </section>
      <label className="filter-group switch-row">
        <span>
          <strong>Has a video preview</strong>
          <small>Show videos or embedded clips. Providers may block playback.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={draft.soundOnly}
          onChange={(event) => setDraft({ ...draft, soundOnly: event.currentTarget.checked })}
        />
      </label>
      <div className="filter-dock">
        <button type="button" className="button secondary" onClick={() => setDraft(defaultFilters())}>
          Reset
        </button>
        <button className="button primary" type="submit">
          Apply filters
        </button>
      </div>
    </form>
  )
}

function SourcesPanel({
  sourceSettings,
  notes,
  redditAttempts,
  catalogStatus,
  loading,
  save,
}: {
  sourceSettings: SourcesConfig
  notes: Feed['notes']
  redditAttempts: Feed['redditAttempts']
  catalogStatus: CatalogStatus[]
  loading: boolean
  save: (sources: SourcesConfig) => void
}) {
  const [sources, setSources] = useState(sourceSettings)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save(sources)
      }}
    >
      <h2 className="section-title">Sources</h2>
      {SOURCES.map((source) => (
        <section className="filter-group source-group" key={source}>
          <label className="switch-row">
            <span>
              <strong>{source}</strong>
              <small>
                {source === 'Reddit' ? 'Live posts from your subreddits.' : 'Live search and optional channel feeds.'}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={sources[source].enabled}
              onChange={(event) =>
                setSources({ ...sources, [source]: { ...sources[source], enabled: event.currentTarget.checked } })
              }
            />
          </label>
          {sources[source].enabled && (
            <>
              <label>
                {source === 'Reddit' ? 'Subreddits' : 'Default search phrase'}
                <input
                  value={sources[source].input}
                  maxLength={250}
                  onChange={(event) =>
                    setSources({ ...sources, [source]: { ...sources[source], input: event.currentTarget.value } })
                  }
                />
              </label>
              {source === 'Reddit' && (
                <label>
                  Reddit installed-app client ID (optional, Tauri only)
                  <input
                    value={sources.redditClientId}
                    autoComplete="off"
                    onChange={(event) => setSources({ ...sources, redditClientId: event.currentTarget.value })}
                  />
                  <small>If public listings are blocked, use an approved Reddit app ID for authenticated access.</small>
                </label>
              )}
              {source === 'Reddit' && (
                <label>
                  Reddit mirror hosts (optional, Tauri only)
                  <input
                    value={sources.redditMirrors}
                    maxLength={2048}
                    onChange={(event) => setSources({ ...sources, redditMirrors: event.currentTarget.value })}
                  />
                  <small>
                    Comma-separated hostnames used if direct Reddit fails. Clear the list to disable mirrors.
                  </small>
                </label>
              )}
              {source === 'YouTube Shorts' && (
                <>
                  <label>
                    YouTube Data API key ({isTauri() ? 'optional' : 'required in browser'})
                    <input
                      type="password"
                      autoComplete="off"
                      value={sources.youtubeKey}
                      onChange={(event) => setSources({ ...sources, youtubeKey: event.currentTarget.value })}
                    />
                  </label>
                  <label>
                    YouTube channel IDs or @handles (optional, Tauri only)
                    <input
                      value={sources.youtubeChannels}
                      onChange={(event) => setSources({ ...sources, youtubeChannels: event.currentTarget.value })}
                    />
                  </label>
                </>
              )}
              {(loading || notes[source]) && (
                <small role="status">{loading ? 'Loading sources…' : notes[source]}</small>
              )}
              {source === 'Reddit' && !loading && !!redditAttempts?.length && (
                <small>Endpoints tried: {redditAttempts.join('; ')}.</small>
              )}
            </>
          )}
        </section>
      ))}
      {!!catalogStatus.length && (
        <section className="filter-group source-group">
          <h2>Catalog sources</h2>
          {catalogStatus.map(({ source, count, time, status, error }) => {
            const date = new Date(time)
            const result = status === undefined ? error : `HTTP ${status}`
            return (
              <p key={source}>
                <strong>{source}</strong> — {count.toLocaleString()} {count === 1 ? 'entry' : 'entries'}
                <br />
                <small>
                  Last fetch: <time dateTime={date.toISOString()}>{date.toLocaleString()}</time>
                  {result && ` · ${result}`}
                  {error && error !== result && ` · ${error}`}
                </small>
              </p>
            )
          })}
        </section>
      )}
      <div className="filter-dock">
        <button type="button" className="button secondary" onClick={() => setSources(defaultSources())}>
          Reset sources
        </button>
        <button className="button primary" type="submit">
          Save sources
        </button>
      </div>
    </form>
  )
}

export function Likes({ votes, open }: { votes: Vote[]; open: (build: Build) => void }) {
  const likes = votes.filter((vote) => vote.reaction !== 'reject').reverse()
  return (
    <section className="panel">
      <div className="eyebrow">Your shortlist</div>
      <h1>My likes</h1>
      <p className="intro">
        {likes.length
          ? `${likes.length} saved ${likes.length === 1 ? 'build' : 'builds'} on this device.`
          : 'The builds you swipe right or up on live here.'}
      </p>
      {likes.length ? (
        <div className="like-grid">
          {likes.map(({ build, reaction }) => (
            <article className="like-card" key={build.id}>
              <button className="like-item" onClick={() => open(build)}>
                {build.media?.type === 'image' ||
                build.media?.type === 'gallery' ||
                (build.media?.type === 'embed' && build.media.thumbnail) ? (
                  <Media build={build} />
                ) : (
                  <div className="media-message">
                    <Keyboard />
                  </div>
                )}
                <span className={`reaction-badge ${reaction}`} title={reaction === 'superLike' ? 'Super like' : 'Like'}>
                  {reaction === 'superLike' ? (
                    <Star size={15} fill="currentColor" />
                  ) : (
                    <Heart size={15} fill="currentColor" />
                  )}
                </span>
                <span className="eyebrow">{build.credit}</span>
                <strong>{build.name}</strong>
              </button>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="No likes yet" note="Swipe right to like or up to super like." />
      )}
    </section>
  )
}

export function Suggestions({
  model,
  modelError,
  votedIds,
  saved,
  available,
  catalog = [],
  save,
  open,
  query,
  learned,
  search,
  searching,
  searchNotes,
  sourcesUnavailable,
  openSources,
}: {
  model?: Profile
  modelError: boolean
  votedIds: ReadonlySet<string>
  saved: Build[]
  available: Build[]
  catalog?: CatalogItem[]
  save: (build: Build) => void
  open: (build: Build) => void
  query: string
  learned: string
  search: (value: string) => void
  searching: boolean
  searchNotes: Feed['notes']
  sourcesUnavailable?: boolean
  openSources: () => void
}) {
  const [draft, setDraft] = useState(query)
  const voted = votedIds.size > 0
  const results =
    model?.recommendations
      .flatMap((rec) => {
        if (!query && votedIds.has(rec.id)) return []
        const build = available.find((item) => item.id === rec.id)
        return build ? [{ build, rec }] : []
      })
      .slice(0, 4) ?? []
  const catalogById = new Map(
    catalog.filter((item) => item.name.toLowerCase().includes(query.toLowerCase())).map((item) => [item.id, item]),
  )
  const catalogResults =
    model?.recommendations.flatMap((rec) => {
      const item = catalogById.get(rec.id)
      return item ? [{ item, rec }] : []
    }) ?? []
  return (
    <section className="panel">
      <div className="eyebrow">Made for your taste</div>
      <h1>Suggestions</h1>
      <p className="intro">
        {voted
          ? 'Live builds ranked by what your swipes taught the local model.'
          : 'Swipe to personalize this list, or search for a keyboard.'}
      </p>
      <form
        className="filter-group source-group keyboard-search"
        onSubmit={(event) => {
          event.preventDefault()
          search(draft.trim())
        }}
      >
        <label htmlFor="keyboard-search">Search for keyboards</label>
        <div className="keyboard-search-row">
          <input
            id="keyboard-search"
            type="search"
            maxLength={160}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
          <button className="button primary" type="submit">
            Search
          </button>
        </div>
        {query && (
          <button
            className="button secondary"
            type="button"
            onClick={() => {
              setDraft('')
              search('')
            }}
          >
            Clear search
          </button>
        )}
        {(query || learned) && (
          <small role="status">
            {searching
              ? 'Searching enabled sources…'
              : (query ? 'Search: ' + query : 'Searching for your taste: ' + learned) +
                ' · ' +
                Object.values(searchNotes).join(' ')}
          </small>
        )}
      </form>
      {(['keyboard', 'switch'] as const).map((kind) => {
        const entries = catalogResults.filter(({ item }) => item.kind === kind)
        const providers = [...new Set(entries.map(({ item }) => item.credit))]
        const picked = [
          ...providers.map((provider) => entries.find(({ item }) => item.credit === provider)!),
          ...entries,
        ]
          .filter((entry, index, all) => all.indexOf(entry) === index)
          .slice(0, 4)
        return (
          picked.length > 0 && (
            <section key={kind} className="filter-group">
              <h2 className="section-title">
                {kind === 'keyboard' ? 'Keyboards from the databases' : 'Switches from the databases'}
              </h2>
              <ul>
                {picked.map(({ item, rec }) => (
                  <li key={item.id}>
                    <strong>{item.name}</strong> · <ExternalLink href={item.url}>{item.credit}</ExternalLink>
                    <p className="muted">
                      {rec.reasons.length ? 'Why: ' + rec.reasons.join(' / ') : 'Explore something new'}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )
        )
      })}
      {modelError ? (
        <Empty title="Model unavailable" note="Reload the app to try starting the on-device model again." />
      ) : !model ? (
        <p role="status">Loading local model…</p>
      ) : (
        results.length === 0 &&
        !searching &&
        (sourcesUnavailable ? (
          <Empty
            title={query || learned ? 'Search couldn’t run' : 'No builds could be loaded'}
            note="The enabled sources are unavailable. Check your source settings and try again."
          >
            <button className="button primary" onClick={openSources}>
              Open sources
            </button>
          </Empty>
        ) : (
          <Empty
            title="No matching builds"
            note="Try a different search, widen your filters, or check Profile → Sources."
          />
        ))
      )}
      <div className="suggestions">
        {results.map(({ build, rec }, i) => (
          <article className="suggestion" key={build.id}>
            <Media build={build} />
            <div className="suggestion-copy">
              <div className="eyebrow">
                {i === 0 ? (
                  <>
                    <Sparkles size={13} /> {voted ? 'Top suggestion' : 'Starter build'}
                  </>
                ) : (
                  `Alternative ${i}`
                )}
              </div>
              <div className="heading-row">
                <h2>{build.name}</h2>
                {build.price !== undefined && <span className="chip">~{money(build.price)}</span>}
              </div>
              <p className="muted">
                {rec.reasons.length ? rec.reasons.join('  /  ') : 'No learned affinities for this build yet.'}
              </p>
              <dl className="parts">
                {specs(build)
                  .filter(([label]) => ['Switches', 'Keycaps', 'Plate', 'Stabilizers'].includes(label))
                  .map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value ?? 'Unknown'}</dd>
                    </div>
                  ))}
              </dl>
              <div className="button-row">
                <button className="button secondary" onClick={() => open(build)}>
                  Build details
                </button>
                <button
                  className="button"
                  aria-pressed={saved.some((item) => item.id === build.id)}
                  onClick={() => save(build)}
                >
                  {saved.some((item) => item.id === build.id) ? 'Saved ✓' : 'Save build'}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {saved.length > 0 && (
        <div className="saved-builds">
          <h2 className="section-title">Saved builds</h2>
          {saved.map((build) => (
            <div className="button-row" key={build.id}>
              <button className="button secondary" onClick={() => open(build)}>
                {build.name}
              </button>
              <button
                className="button"
                aria-label={`Remove ${build.name} from saved builds`}
                onClick={() => save(build)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function ProfilePanel({
  votes,
  model,
  autoSound,
  setAutoSound,
  reset,
  sourceSettings,
  notes,
  redditAttempts,
  catalogStatus,
  loading,
  confirmReset,
  setConfirmReset,
  saveSources,
}: {
  votes: Vote[]
  model?: Profile
  autoSound: boolean
  setAutoSound: (value: boolean) => void
  reset: () => void
  sourceSettings: SourcesConfig
  notes: Feed['notes']
  redditAttempts: Feed['redditAttempts']
  catalogStatus: CatalogStatus[]
  loading: boolean
  confirmReset: boolean
  setConfirmReset: (value: boolean) => void
  saveSources: (sources: SourcesConfig) => void
}) {
  const affinities = model?.affinities.slice(0, 8) ?? []
  const totals = [
    ['Likes', votes.filter((item) => item.reaction === 'like').length],
    ['Super likes', votes.filter((item) => item.reaction === 'superLike').length],
    ['Passes', votes.filter((item) => item.reaction === 'reject').length],
  ] as const
  return (
    <section className="panel profile">
      <header className="profile-header">
        <span className="avatar">
          <UserRound size={31} />
        </span>
        <h1>Profile</h1>
        <p className="muted">Local only · On-device learning</p>
      </header>
      <div className="stats">
        {totals.map(([label, count]) => (
          <div key={label}>
            <strong>{count}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <h2 className="section-title">Top affinities</h2>
      <p className="muted">Traits your swipes have taught the model to favor.</p>
      {affinities.length ? (
        <ul className="affinities">
          {affinities.map(({ feature, weight }) => (
            <li key={feature}>
              <span>{feature}</span>
              <meter min="0" max={affinities[0].weight} value={weight} aria-label={feature} />
              <strong>{weight.toFixed(2)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <div className="filter-group muted">Like a few builds with known specs to start learning your style.</div>
      )}
      <h2 className="section-title">Playback</h2>
      <label className="filter-group switch-row">
        <span>
          <strong>Autoplay sound previews</strong>
          <small>Your device might require a tap to enable sound.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={autoSound}
          onChange={(event) => setAutoSound(event.currentTarget.checked)}
        />
      </label>
      <SourcesPanel
        sourceSettings={sourceSettings}
        notes={notes}
        redditAttempts={redditAttempts}
        catalogStatus={catalogStatus}
        loading={loading}
        save={saveSources}
      />
      <h2 className="section-title">Your data</h2>
      <p className="muted">Swipes, likes, saved builds and filters stay in this app or browser. No account needed.</p>
      {confirmReset ? (
        <div className="button-row">
          <button className="button secondary" onClick={() => setConfirmReset(false)}>
            Cancel
          </button>
          <button
            className="button danger"
            onClick={() => {
              reset()
              setConfirmReset(false)
            }}
          >
            Clear swipes & saved builds
          </button>
        </div>
      ) : (
        <button className="button secondary" onClick={() => setConfirmReset(true)}>
          Reset taste profile
        </button>
      )}
    </section>
  )
}

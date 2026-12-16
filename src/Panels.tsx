import { useState } from 'react'
import { Heart, Keyboard, Sparkles, Star, UserRound } from 'lucide-react'
import { catalog } from './catalog'
import { AudioPreview } from './AudioPreview'
import { defaultFilters, FILTER_GROUPS, MAX_BUDGET, money, SOURCES, specs, type Build, type Filters, type Profile, type Vote } from './domain'
import { ExternalLink } from './ExternalLink'
import { Media } from './Media'
import { defaultSources, type Feed, type SourcesConfig } from './sources'

export function Tags({ build }: { build: Build }) {
  return <div className="chips">{[build.layout, build.sound, build.switchType].filter(Boolean)
    .map(tag => <span className="chip" key={tag}>{tag}</span>)}</div>
}

export function Empty({ title, note, children }: { title: string; note: string; children?: React.ReactNode }) {
  return <div className="empty"><Keyboard size={33} /><h2>{title}</h2><p>{note}</p>{children}</div>
}

export function Detail({ build, back, autoSound }: { build: Build; back: () => void; autoSound: boolean }) {
  return <section className="detail">
    <button className="button secondary back" onClick={back}>← Back</button>
    <Media key={build.id} build={build} controls autoSound={autoSound} />
    <div className="panel">
      <div className="heading-row"><h1>{build.name}</h1>{build.price !== undefined && <span className="chip">~{money(build.price)}</span>}</div>
      <ExternalLink href={build.url}>{build.source === 'Catalog' ? 'Board reference' : build.credit}</ExternalLink>
      {build.mediaCredit && <p className="muted">
        Photo by {build.mediaCredit.author}, resized. <ExternalLink href={build.mediaCredit.source}>Source</ExternalLink>
        {' · '}<ExternalLink href={build.mediaCredit.licenseUrl}>{build.mediaCredit.license}</ExternalLink>
      </p>}
      {build.blurb && <p className="blurb">{build.blurb}</p>}
      <h2 className="section-title">Build specs</h2>
      <dl className="specs">{specs(build).map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{value ?? 'Not listed'}</dd>
      </div>)}</dl>
      <h2 className="section-title">Sound profile</h2>
      <p className="muted">{build.sound || 'Not listed'}{build.preview && ' · Sound preview is synthesized, not a recording of this build.'}</p>
      {(build.preview || build.recording) && <AudioPreview key={build.id} build={build} autoSound={false} />}
      {build.recording && <p className="muted">
        Clip by C40115, cropped and converted to MP3. <ExternalLink href={build.recording.source}>Source</ExternalLink>
        {' · '}<ExternalLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</ExternalLink>
      </p>}
    </div>
  </section>
}

export function FilterPanel({ filters, sourceSettings, notes, loading, apply }: {
  filters: Filters; sourceSettings: SourcesConfig; notes: Feed['notes']; loading: boolean
  apply: (filters: Filters, settings: SourcesConfig) => void
}) {
  const [draft, setDraft] = useState(filters)
  const [sources, setSources] = useState(sourceSettings)
  const sourceDescriptions = {
    Reddit: 'Public posts from your subreddits.',
    'YouTube Shorts': 'Import public Shorts or search with a YouTube Data API key.',
    'Instagram Reels': 'Add public Reels links. Account-wide search is not available.',
    TikTok: 'Add public video links. Account-wide search is not available.',
  }
  return <form className="panel" onSubmit={event => { event.preventDefault(); apply(draft, sources) }}>
    <div className="eyebrow">Discovery settings</div><h1>Filters</h1>
    <p className="intro">Tap the traits you want to exclude from your deck and suggestions.</p>
    {FILTER_GROUPS.map(([name, field, options]) => <section className="filter-group" key={field}>
      <h2>{name}</h2>
      <div className="chips">{options.map(value => {
        const excluded = draft.exclude[field].includes(value)
        return <button type="button" className="chip" key={value} aria-pressed={excluded}
          onClick={() => setDraft(previous => ({ ...previous, exclude: { ...previous.exclude,
            [field]: excluded ? previous.exclude[field].filter(item => item !== value) : [...previous.exclude[field], value],
          } }))}>{excluded && '− '}{value}</button>
      })}</div>
    </section>)}
    <section className="filter-group">
      <label className="heading-row" htmlFor="budget"><strong>Max budget</strong>
        <span className="accent">{draft.max === MAX_BUDGET ? 'Any price' : money(draft.max)}</span></label>
      <input id="budget" type="range" min="50" max={MAX_BUDGET} step="5" value={draft.max}
        onChange={event => setDraft({ ...draft, max: Number(event.currentTarget.value) })} />
      <small>With a budget set, listings without prices are hidden.</small>
    </section>
    <label className="filter-group switch-row">
      <span><strong>Has playable media</strong><small>Audio previews, videos or embedded clips</small></span>
      <input type="checkbox" role="switch" checked={draft.soundOnly}
        onChange={event => setDraft({ ...draft, soundOnly: event.currentTarget.checked })} />
    </label>
    <h2 className="section-title">Content sources</h2>
    <label className="filter-group switch-row">
      <span><strong>Curated catalog</strong><small>Real boards and sample builds; available offline.</small></span>
      <input type="checkbox" role="switch" checked={draft.catalog}
        onChange={event => setDraft({ ...draft, catalog: event.currentTarget.checked })} />
    </label>
    {SOURCES.map(source => <section className="filter-group source-group" key={source}>
      <label className="switch-row">
        <span><strong>{source}</strong><small>{sourceDescriptions[source]}</small></span>
        <input type="checkbox" role="switch" checked={sources[source].enabled}
          onChange={event => setSources({ ...sources, [source]: { ...sources[source], enabled: event.currentTarget.checked } })} />
      </label>
      {sources[source].enabled && <>
        <label>{source === 'Reddit' ? 'Subreddits' : source === 'YouTube Shorts' ? 'Search phrase' : 'Public clip URLs'}
          <textarea value={sources[source].input} rows={source === 'Reddit' || source === 'YouTube Shorts' ? 1 : 2}
            placeholder={source === 'Reddit' ? 'MechanicalKeyboards, CustomKeyboards' : undefined}
            onChange={event => setSources({ ...sources, [source]: { ...sources[source], input: event.currentTarget.value } })} />
        </label>
        {source === 'YouTube Shorts' && <>
          <label>YouTube Data API key (optional)<input type="password" autoComplete="off"
            value={sources.youtubeKey} onChange={event => setSources({ ...sources, youtubeKey: event.currentTarget.value })} /></label>
          <label>Public Shorts URLs<textarea rows={2} value={sources.youtubeLinks}
            onChange={event => setSources({ ...sources, youtubeLinks: event.currentTarget.value })} /></label>
        </>}
        {(loading || notes[source]) && <small role="status">{loading ? 'Loading sources…' : notes[source]}</small>}
      </>}
    </section>)}
    <div className="filter-dock">
      <button type="button" className="button secondary" onClick={() => { setDraft(defaultFilters()); setSources(defaultSources()) }}>Reset</button>
      <button className="button primary" type="submit">Apply filters</button>
    </div>
  </form>
}

export function Likes({ votes, open }: { votes: Vote[]; open: (build: Build) => void }) {
  const likes = votes.filter(vote => vote.reaction !== 'reject').reverse()
  return <section className="panel">
    <div className="eyebrow">Your shortlist</div><h1>My likes</h1>
    <p className="intro">{likes.length ? `${likes.length} saved ${likes.length === 1 ? 'build' : 'builds'} on this device.` : 'The builds you swipe right or up on live here.'}</p>
    {likes.length ? <div className="like-grid">{likes.map(({ build, reaction }) => <article className="like-card" key={build.id}>
      <button className="like-item" onClick={() => open(build)}>
        {build.source === 'Catalog' || build.media?.type === 'image' ? <Media build={build} /> : <div className="media-message"><Keyboard /></div>}
        <span className={`reaction-badge ${reaction}`} title={reaction === 'superLike' ? 'Super like' : 'Like'}>
          {reaction === 'superLike' ? <Star size={15} fill="currentColor" /> : <Heart size={15} fill="currentColor" />}
        </span>
        <span className="eyebrow">{build.credit}</span><strong>{build.name}</strong>
      </button>
    </article>)}</div> : <Empty title="No likes yet" note="Swipe right to like or up to super like." />}
  </section>
}

export function Suggestions({ model, modelError, voted, saved, available, save, open }: {
  model?: Profile; modelError: boolean; voted: boolean; saved: string[]; available: Build[]
  save: (id: string) => void; open: (build: Build) => void
}) {
  const results = model?.recommendations.flatMap(rec => {
    const build = available.find(item => item.id === rec.id)
    return build ? [{ build, rec }] : []
  }).slice(0, 4) ?? []
  const pins = saved.flatMap(id => catalog.find(build => build.id === id) ?? [])
  return <section className="panel">
    <div className="eyebrow">Made for your taste</div><h1>Suggestions</h1>
    <p className="intro">{voted ? 'Complete configurations, ranked by what your swipes taught the local model.' : 'A few configurations to start. Swipe to make this list yours.'}</p>
    {modelError ? <Empty title="Model unavailable" note="Reload the app to try starting the on-device model again." />
      : !model ? <p role="status">Loading local model…</p>
        : results.length === 0 && <Empty title="No matching builds" note="Widen your filters to see more catalog configurations." />}
    <div className="suggestions">{results.map(({ build, rec }, i) => <article className="suggestion" key={build.id}>
      <Media build={build} />
      <div className="suggestion-copy">
        <div className="eyebrow">{i === 0 ? <><Sparkles size={13} /> {voted ? 'Top suggestion' : 'Starter build'}</> : `Alternative ${i}`}</div>
        <div className="heading-row"><h2>{build.name}</h2>{build.price !== undefined && <span className="chip">~{money(build.price)}</span>}</div>
        <p className="muted">{rec.reasons.length ? rec.reasons.join('  /  ') : 'No learned affinities for this build yet.'}</p>
        <dl className="parts">{specs(build).filter(([label]) => ['Switches', 'Keycaps', 'Plate', 'Stabilizers'].includes(label))
          .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <div className="button-row">
          <button className="button secondary" onClick={() => open(build)}>Build details</button>
          <button className="button" aria-pressed={saved.includes(build.id)} onClick={() => save(build.id)}>
            {saved.includes(build.id) ? 'Saved ✓' : 'Save build'}
          </button>
        </div>
      </div>
    </article>)}</div>
    {pins.length > 0 && <div className="saved-builds"><h2 className="section-title">Saved builds</h2>
      {pins.map(build => <button className="button secondary" key={build.id} onClick={() => open(build)}>{build.name}</button>)}</div>}
  </section>
}

export function ProfilePanel({ votes, model, autoSound, setAutoSound, reset }: {
  votes: Vote[]; model?: Profile; autoSound: boolean; setAutoSound: (value: boolean) => void; reset: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const affinities = model?.affinities.slice(0, 8) ?? []
  const totals = [
    ['Likes', votes.filter(item => item.reaction === 'like').length],
    ['Super likes', votes.filter(item => item.reaction === 'superLike').length],
    ['Passes', votes.filter(item => item.reaction === 'reject').length],
  ] as const
  return <section className="panel profile">
    <header className="profile-header"><span className="avatar"><UserRound size={31} /></span>
      <h1>Profile</h1><p className="muted">Local only · On-device learning</p></header>
    <div className="stats">{totals.map(([label, count]) => <div key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
    <h2 className="section-title">Top affinities</h2>
    <p className="muted">Traits your swipes have taught the model to favor.</p>
    {affinities.length ? <ul className="affinities">
      {affinities.map(({ feature, weight }) => <li key={feature}>
        <span>{feature}</span><meter min="0" max={affinities[0].weight} value={weight} aria-label={feature} /><strong>{weight.toFixed(2)}</strong>
      </li>)}
    </ul> : <div className="filter-group muted">Like a few builds with known specs to start learning your style.</div>}
    <h2 className="section-title">Playback</h2>
    <label className="filter-group switch-row">
      <span><strong>Autoplay sound previews</strong><small>Your device might require a tap to enable sound.</small></span>
      <input type="checkbox" role="switch" checked={autoSound} onChange={event => setAutoSound(event.currentTarget.checked)} />
    </label>
    <h2 className="section-title">Your data</h2>
    <p className="muted">Swipes, likes, saved builds and filters stay in this app or browser. No account needed.</p>
    {confirm ? <div className="button-row">
      <button className="button secondary" onClick={() => setConfirm(false)}>Cancel</button>
      <button className="button danger" onClick={() => { reset(); setConfirm(false) }}>Clear swipes & saved builds</button>
    </div> : <button className="button secondary" onClick={() => setConfirm(true)}>Reset taste profile</button>}
  </section>
}

import { useState } from 'react'
import type { CatalogItem } from './catalog'
import { money, type Build } from './domain'

const facets = [
  ['Layout', 'layout'],
  ['Mount', 'mount'],
  ['Switch type', 'switchType'],
  ['Actuation force', 'switchForce'],
  ['Total travel', 'switchTravel'],
] as const
type Facet = (typeof facets)[number][1]
type CatalogFilters = Partial<Record<Facet, string>> & { maxPrice?: number }
const values = (item: CatalogItem, field: Facet) =>
  [item[field], ...(field === 'switchType' ? (item.switchTypes ?? []) : [])].filter((value): value is string => !!value)

export function browseCatalog(items: CatalogItem[], kind: CatalogItem['kind'], query: string, filters: CatalogFilters) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter((item) => {
    if (item.kind !== kind) return false
    const price = item.rawPrice ?? item.price
    if (filters.maxPrice !== undefined && (price === undefined || price > filters.maxPrice)) return false
    const searchable = [
      item.name,
      item.credit,
      ...(item.aliases ?? []),
      ...facets.flatMap(([, key]) => values(item, key)),
    ]
      .join(' ')
      .toLowerCase()
    return (
      words.every((word) => searchable.includes(word)) &&
      facets.every(([, key]) => !filters[key] || values(item, key).includes(filters[key]))
    )
  })
}

export function CatalogBrowser({
  items,
  loading,
  hidden,
  open,
  native,
}: {
  items: CatalogItem[]
  loading: boolean
  hidden: boolean
  open: (build: Build) => void
  native: boolean
}) {
  const [kind, setKind] = useState<CatalogItem['kind']>('keyboard')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<CatalogFilters>({})
  const group = items.filter((item) => item.kind === kind)
  const results = browseCatalog(group, kind, query, filters)
  const hasPrices = group.some((item) => item.price !== undefined)

  if (!native) {
    return (
      <section className="panel" hidden={hidden}>
        <h1>Catalog</h1>
        <p className="muted">The database catalog isn’t available in this browser. Use the desktop or mobile app.</p>
      </section>
    )
  }

  return (
    <section className="panel" hidden={hidden}>
      <div className="eyebrow">KeyboarDB &amp; KeyLabDB</div>
      <h1>Catalog</h1>
      <div className="filter-group">
        <div className="chips" aria-label="Catalog category">
          {(['keyboard', 'switch'] as const).map((category) => (
            <button
              key={category}
              className="chip"
              aria-pressed={kind === category}
              onClick={() => {
                if (kind === category) return
                setKind(category)
                setFilters({})
              }}
            >
              {category === 'keyboard' ? 'Keyboards' : 'Switches'}
            </button>
          ))}
        </div>
        <div className="catalog-filters">
          <label>
            Search catalog
            <input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
          </label>
          {facets.map(([label, field]) => {
            const options = [...new Set(group.flatMap((item) => values(item, field)))].sort((a, b) =>
              a.localeCompare(b, undefined, { numeric: true }),
            )
            if (!options.length) return null
            return (
              <label key={field}>
                {label}
                <select
                  value={filters[field] ?? ''}
                  onChange={(event) => setFilters({ ...filters, [field]: event.currentTarget.value })}
                >
                  <option value="">Any</option>
                  {options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </label>
            )
          })}
          {hasPrices && (
            <label>
              Maximum price (USD)
              <input
                type="number"
                min="0"
                step="0.01"
                value={filters.maxPrice ?? ''}
                onChange={(event) => {
                  const price = event.currentTarget.valueAsNumber
                  setFilters({ ...filters, maxPrice: Number.isFinite(price) ? Math.max(0, price) : undefined })
                }}
              />
            </label>
          )}
        </div>
        {Object.values(filters).some((value) => value !== '' && value !== undefined) && (
          <button className="button secondary" onClick={() => setFilters({})}>
            Clear catalog filters
          </button>
        )}
      </div>
      <p className="muted" role="status">
        {loading
          ? 'Loading cached catalog…'
          : !group.length
            ? 'No catalog entries available on this device yet.'
            : !results.length
              ? 'No entries match your search and filters.'
              : `${results.length} ${kind === 'keyboard' ? 'keyboards' : 'switches'}`}
      </p>
      <ul className="catalog-list">
        {results.map((item) => (
          <li key={item.id}>
            <button
              className="catalog-row filter-group"
              onClick={() => {
                const { rawPrice: _rawPrice, ...build } = item
                open({ ...build, source: 'Catalog' })
              }}
            >
              <strong>{item.name}</strong>
              <span className="muted">
                {[
                  item.credit,
                  ...facets.flatMap(([, field]) => values(item, field)),
                  item.price !== undefined ? money(item.price) : undefined,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

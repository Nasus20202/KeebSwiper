import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { browseCatalog, CatalogBrowser } from '../src/CatalogBrowser'
import { Detail } from '../src/Panels'
import { rateCatalogItem, readProfile } from '../src/persistence'

const board = {
  id: 'keyboardb:fixture',
  kind: 'keyboard',
  name: 'Fixture 75',
  credit: 'KeyboarDB',
  url: 'https://keyboardb.com/keyboards/fixture',
  layout: '75%',
  mount: 'Gasket',
  price: 120,
}
const keySwitch = {
  id: 'keylabdb:switches:fixture',
  kind: 'switch',
  name: 'Fixture Switch',
  credit: 'KeyLabDB',
  url: 'https://www.keylabdb.com/en/switches',
  switchType: 'Linear',
  switchTypes: ['Silent'],
  switchForce: '45 gf',
  switchTravel: '3.5 mm',
}
const items = [board, keySwitch]

describe('catalog browser', () => {
  it('combines case-insensitive search, known specs, and a price ceiling', () => {
    expect(
      browseCatalog(items, 'keyboard', 'fixture KEYBOARD', { layout: '75%', mount: 'Gasket', maxPrice: 120 }),
    ).toEqual([board])
    expect(browseCatalog(items, 'keyboard', 'fixture', { maxPrice: 119 })).toEqual([])
    expect(browseCatalog(items, 'switch', '', { maxPrice: 120 })).toEqual([])
    expect(
      browseCatalog(items, 'switch', 'fixture', { switchType: 'Silent', switchForce: '45 gf', switchTravel: '3.5 mm' }),
    ).toEqual([keySwitch])
    expect(browseCatalog(items, 'switch', '', { switchTravel: '4 mm' })).toEqual([])
  })

  it('shows the catalog controls and opens details with a database link and both reactions', () => {
    const noop = () => {}
    const browser = renderToStaticMarkup(
      createElement(CatalogBrowser, { items, loading: false, hidden: false, open: noop, native: true }),
    )
    expect(browser).toContain('Search catalog')
    expect(browser).toContain('Switches')
    expect(browser).toContain('Fixture 75')
    expect(browser).not.toContain('Fixture Switch')
    const detail = renderToStaticMarkup(
      createElement(Detail, {
        build: { ...keySwitch, source: 'Catalog' },
        back: noop,
        autoSound: false,
        catalogRating: { reaction: 'superLike', rate: noop },
      }),
    )
    expect(detail).toContain('https://www.keylabdb.com/en/switches')
    expect(detail).toContain('45 gf')
    expect(detail).toContain('aria-pressed="false">Like')
    expect(detail).toContain('aria-pressed="true">Super like')
  })

  it('explains why the catalog is empty in the web build', () => {
    const browser = renderToStaticMarkup(
      createElement(CatalogBrowser, { items: [], loading: false, hidden: false, open: () => {}, native: false }),
    )
    expect(browser).toContain('Use the desktop or mobile app.')
    expect(browser).not.toContain('Search catalog')
  })

  it('stores one updatable preference vote without changing the swipe deck', () => {
    const profile = readProfile({ getItem: () => null })
    const build = { ...keySwitch, source: 'Catalog' }
    const liked = rateCatalogItem(profile, build, 'like')
    expect(liked.votes).toEqual([{ build, reaction: 'like' }])
    expect(rateCatalogItem(liked, build, 'like')).toBe(liked)
    const superLiked = rateCatalogItem(liked, build, 'superLike')
    expect(superLiked.votes).toEqual([{ build, reaction: 'superLike' }])
    expect(superLiked.deck).toBe(profile.deck)
  })
})

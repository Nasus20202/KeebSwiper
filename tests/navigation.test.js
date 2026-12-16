import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MainNavigation } from '../src/MainNavigation'
import { backDestination } from '../src/navigation'

it('keeps the Filters screen out of bottom navigation', () => {
  const markup = renderToStaticMarkup(createElement(MainNavigation, { screen: 'Filters', select: () => {} }))
  const labels = Array.from(markup.matchAll(/<span>([^<]+)<\/span>/g), ([, label]) => label)
  expect(labels).toEqual(['Swipe', 'My likes', 'Suggestions', 'Catalog', 'Profile'])
  expect(markup).not.toContain('aria-current')
})

describe('Android Back', () => {
  it.each([
    [{ detail: true, confirmReset: false, onSwipe: true }, 'closeDetails'],
    [{ detail: true, confirmReset: true, onSwipe: false }, 'closeDetails'],
    [{ detail: false, confirmReset: true, onSwipe: false }, 'cancelReset'],
    [{ detail: false, confirmReset: false, onSwipe: false }, 'swipe'],
    [{ detail: false, confirmReset: false, onSwipe: true }, 'exit'],
  ])('handles %j with %s', (navigation, destination) => {
    expect(backDestination(navigation)).toBe(destination)
  })
})

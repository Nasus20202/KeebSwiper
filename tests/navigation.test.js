import { describe, expect, it } from 'vitest'
import { backDestination } from '../src/navigation'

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

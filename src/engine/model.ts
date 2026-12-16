import init, { recommend } from './generated/keeb_engine.js'
import type { Build, Profile, Vote } from '../domain'

let initializing: ReturnType<typeof init> | undefined

export function loadEngine() {
  return initializing ??= init()
}

export function learn(votes: Vote[], catalog: Build[]): Profile {
  return recommend(votes, catalog) as Profile
}

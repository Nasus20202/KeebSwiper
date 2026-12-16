# Taste profile

## Purpose

Learn keyboard preferences on-device and turn them into explainable recommendations.

## Requirements

### Requirement: Local taste history

Swipes SHALL persist locally. Likes and super likes SHALL be browsable in My likes.

#### Scenario: Reopen the app

- **WHEN** a user reloads or reopens the same instance
- **THEN** their swipes, saved builds, filters, and playback choice are restored.

### Requirement: On-device learning

The app SHALL learn weights in the on-device Rust/WASM engine from known build features, including negative feedback, stronger super likes, and greater weight for more recent votes. The engine SHALL learn transferable actuation-force and switch-travel bands when those measurements are known. The recommendation ranking SHALL reduce near-duplicates among the leading results.

#### Scenario: Inspect a recommendation

- **WHEN** a user opens Suggestions after swiping
- **THEN** the app shows ranked builds, their matching learned traits, and parts including switches, keycaps, plates, and stabilizers.

#### Scenario: Rank database suggestions

- **WHEN** the native catalog is available
- **THEN** Suggestions can rank database keyboards and switches alongside live results, applying the active trait and exact catalog budget limits but not the video-only requirement to catalog entries.

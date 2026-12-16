# Taste profile

## Requirements

### Requirement: Local taste history

Swipes SHALL persist locally. Likes and super likes SHALL be browsable in My likes.

#### Scenario: Reopen the app

- **WHEN** a user reloads or reopens the same instance
- **THEN** their swipes, saved builds, filters, and playback choice are restored.

### Requirement: On-device learning

The app SHALL learn weights from known features of swiped builds, including negative feedback and extra weight for super likes, and use those weights to search for and rank live keyboard posts.

#### Scenario: Inspect a recommendation

- **WHEN** a user opens Suggestions after swiping
- **THEN** the app shows ranked builds, their matching learned traits, and parts including switches, keycaps, plates, and stabilizers.

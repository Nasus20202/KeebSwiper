# Discovery

## Purpose

Discover live keyboard builds and let users browse, filter, and react to them.

## Requirements

### Requirement: Swipe interactions

KeebSwiper SHALL offer a mobile-width deck with full-width media, a pan control for wide photos and videos, and no Tinder branding. Pass, like, super like and details SHALL also have visible controls.

#### Scenario: React to a build

- **WHEN** a user swipes left, right, or up past the full-swipe threshold
- **THEN** the app records pass, like, or super like respectively and advances.

#### Scenario: Inspect a build

- **WHEN** a user scrolls down or selects the details button
- **THEN** the app shows build specifications including layout, case, plate, switches, keycaps, stabilizers, and sound where known.

#### Scenario: Short upward swipe

- **WHEN** a user performs a short upward swipe below the full-swipe threshold
- **THEN** the app opens Details if the swipe started in the lower half of the card, or records a super like if it started in the upper half.

### Requirement: Configurable content and fallback

The deck SHALL use runtime discovery from enabled Reddit communities and YouTube sources, with no bundled catalog. The app SHALL support both manual search and searches derived from learned preferences, and load additional pages when the provider supplies a cursor.

#### Scenario: Provider failure

- **WHEN** an enabled listing cannot be fetched
- **THEN** the app reports the failure in Profile → Sources, keeps other sources usable, and does not fabricate post details.

### Requirement: Catalog-driven searches

The native app SHALL use cached keyboard model names to discover posts and videos from the enabled Reddit and YouTube sources.

#### Scenario: Explore preferred and unfamiliar models

- **WHEN** a native catalog is available
- **THEN** the app can search for a model weighted by the user's affinities and for a randomly selected model, and mixes the returned posts and clips into the live deck without duplicating cards.

### Requirement: Filtering and media

The app SHALL support excluding traits, limiting the maximum price, and restricting discovery to cards with playable media.

#### Scenario: Sound preview

- **WHEN** a card with a playable sound preview is shown and autoplay is enabled
- **THEN** the app attempts playback and provides a manual control when the platform requires interaction.

### Requirement: Discovery settings entry point

The app SHALL offer access to the discovery filter panel through the header's Discovery settings control and SHALL NOT duplicate it in the bottom navigation.

#### Scenario: Change discovery filters

- **WHEN** the user selects Discovery settings in the header
- **THEN** the app opens the discovery filter panel, and applying the filters returns to Swipe.

### Requirement: Keyboard relevance

The discovery deck SHALL only show Reddit posts and YouTube videos or Shorts that identify at least one specific keyboard by catalog name or recognized brand and model. Titles provide evidence for both sources; Reddit flair and explicitly stated board specs can also provide evidence. Generic keyboard terms and explicit off-topic items SHALL NOT qualify.

#### Scenario: Few strong matches remain

- **WHEN** one or no eligible unread cards identify a specific board
- **THEN** the app follows available continuations within its paging limit, including catalog searches, and shows an empty state if no cards qualify without relaxing the rule.

#### Scenario: Search explicitly

- **WHEN** the user enters a search in Suggestions
- **THEN** the eligible provider results can be ranked and displayed without applying the automatic deck relevance gate.

#### Scenario: Restore after feed changes

- **WHEN** a persisted active or undone card is missing from the latest feed
- **THEN** the app restores it if it identifies a specific keyboard, the source settings and filters still allow it, and it has no remaining vote.

#### Scenario: Feed loads before the catalog

- **WHEN** the app has a saved active card and the catalog is still loading
- **THEN** an automatic fallback from the feed does not replace the saved card before catalog-based relevance can be checked.

# Discovery

## Requirements

### Requirement: Swipe interactions

KeebSwiper SHALL offer a mobile-width deck with full-width media, a pan control for wide photos and videos, and no Tinder branding. Pass, like, super like and details SHALL also have visible controls.

#### Scenario: React to a build

- **WHEN** a user swipes left, right, or up
- **THEN** the app records pass, like, or super like respectively and advances.

#### Scenario: Inspect a build

- **WHEN** a user scrolls down or selects the details button
- **THEN** the app shows build specifications including layout, case, plate, switches, keycaps, stabilizers, and sound where known.

### Requirement: Configurable content and fallback

The deck SHALL use runtime discovery from enabled Reddit communities and YouTube sources, with no bundled catalog. The app SHALL support both manual search and searches derived from learned preferences, and load additional pages when the provider supplies a cursor.

#### Scenario: Provider failure

- **WHEN** an enabled listing cannot be fetched
- **THEN** the app reports the failure in Profile → Sources, keeps other sources usable, and does not fabricate post details.

### Requirement: Filtering and media

The app SHALL support excluding traits, limiting the maximum price, and restricting discovery to cards with playable media.

#### Scenario: Sound preview

- **WHEN** a card with a playable sound preview is shown and autoplay is enabled
- **THEN** the app attempts playback and provides a manual control when the platform requires interaction.

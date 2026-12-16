## MODIFIED Requirements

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

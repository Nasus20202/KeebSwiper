## MODIFIED Requirements

### Requirement: Keyboard relevance

The discovery deck SHALL prefer titles matching one or more catalog keyboard models and otherwise require keyboard terms in the title or flair. Explicit off-topic posts SHALL be excluded from automatic discovery.

#### Scenario: Few strong matches remain

- **WHEN** fewer than six unread eligible cards match the strict criteria
- **THEN** the app may supplement the deck with weaker keyboard-related cards, without restoring explicit off-topic posts or overriding active filters.

#### Scenario: Search explicitly

- **WHEN** the user enters a search in Suggestions
- **THEN** the eligible provider results can be ranked and displayed without applying the automatic deck relevance gate.

#### Scenario: Restore after feed changes

- **WHEN** a persisted active or undone card is missing from the latest feed
- **THEN** the app restores it if it is keyboard-related, the source settings and filters still allow it, and it has no remaining vote.

#### Scenario: Feed loads before the catalog

- **WHEN** the app has a saved active card and the catalog is still loading
- **THEN** an automatic fallback from the feed does not replace the saved card before catalog-based relevance can be checked.

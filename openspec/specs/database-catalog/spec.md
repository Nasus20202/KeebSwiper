# Database catalog

## Purpose

Give native users a local catalog of keyboards and switches and show the database evidence behind build details.

## Requirements

### Requirement: Runtime catalog and cache

Desktop and mobile SHALL fetch keyboards from KeyboarDB and keyboards and switches from KeyLabDB without bundling production data. The app SHALL cache entries on-device with an expiry and retain available entries when a refresh fails. KeyLabDB SHALL resume the saved page and merge it by entry ID.

#### Scenario: Upgrade a cached catalog

- **WHEN** a device has entries and a page cursor in an older catalog cache
- **THEN** the app keeps those entries, requests the saved page, and stores the resulting cursor in the new format.

### Requirement: Catalog browsing and rating

The Catalog tab SHALL provide keyboard and switch categories, case-insensitive search, and filters for available layout, mount, switch type, actuation force, travel, and maximum price. The maximum price SHALL use the unrounded price when available.

#### Scenario: Open a catalog entry and return

- **WHEN** a user selects a native catalog entry
- **THEN** Details shows the entry and its credited database link, offers Like and Super like, and preserves the list scroll position on return.

#### Scenario: Rate a catalog entry

- **WHEN** a user likes or super likes a catalog entry
- **THEN** the app stores one updateable vote for that entry, shows it in My likes, and trains the local profile without advancing the swipe deck.

#### Scenario: Catalog on the static web build

- **WHEN** a web user opens Catalog
- **THEN** the app explains that the database catalog is available in the desktop or mobile app.

### Requirement: Correlation and database details

The app SHALL correlate posts and videos with normalized board and switch names. It SHALL match a board by a stated board name or a match in the post title, not a description-only reference. The app SHALL leave ambiguous matches and conflicting mapped values unresolved and SHALL NOT replace stated specs with database values.

#### Scenario: Inspect a matched record

- **WHEN** Details displays a catalog entry or a social card correlated with a cached record
- **THEN** it shows specifications grouped by topic with readable labels, units and currencies where known, a database link, and meaningful unmapped and nested values.
- **AND** it hides internal identifiers, presentation duplicates, and empty or unknown values.

#### Scenario: Inspect a KeyboarDB product page

- **WHEN** a native Details view resolves a board to an exact KeyboarDB product page
- **THEN** it shows the retrieved product-page spec rows as a separate section and caches the lookup on-device.

### Requirement: Complete KeyLabDB pagination

Desktop and mobile SHALL fetch successive KeyLabDB keyboard and switch pages with bounded request pacing through the final advertised page, without a per-category entry cap.

#### Scenario: Paging is interrupted

- **WHEN** a page fails after earlier pages were fetched
- **THEN** the app keeps the fetched and previously cached entries, saves the failed page as the next cursor, and resumes from it after a retry delay.

### Requirement: Catalog source diagnostics

Desktop and mobile SHALL expose catalog source status in Profile → Sources.

#### Scenario: One catalog endpoint fails

- **WHEN** a catalog endpoint is unavailable, rate limited, or returns an invalid response
- **THEN** Sources shows the outcome, last attempt time and available entry count for that endpoint without hiding other catalog entries.
- **AND** temporary KeyLabDB failures can be retried with backoff without dropping cached entries or losing the page cursor.

## MODIFIED Requirements

### Requirement: Correlation and database details

The app SHALL correlate posts and videos with normalized board and switch names. It SHALL match a board by a stated board name or a match in the post title, not a description-only reference. The app SHALL leave ambiguous matches and conflicting mapped values unresolved and SHALL NOT replace stated specs with database values.

#### Scenario: Inspect a matched record

- **WHEN** Details displays a catalog entry or a social card correlated with a cached record
- **THEN** it shows specifications grouped by topic with readable labels, units and currencies where known, a database link, and meaningful unmapped and nested values.
- **AND** it hides internal identifiers, presentation duplicates, and empty or unknown values.

#### Scenario: Inspect a KeyboarDB product page

- **WHEN** a native Details view resolves a board to an exact KeyboarDB product page
- **THEN** it shows the retrieved product-page spec rows as a separate section and caches the lookup on-device.

## ADDED Requirements

### Requirement: Catalog source diagnostics

Desktop and mobile SHALL expose catalog source status in Profile → Sources.

#### Scenario: One catalog endpoint fails

- **WHEN** a catalog endpoint is unavailable, rate limited, or returns an invalid response
- **THEN** Sources shows the outcome, last attempt time and available entry count for that endpoint without hiding other catalog entries.
- **AND** temporary KeyLabDB failures can be retried with backoff without dropping cached entries or losing the page cursor.

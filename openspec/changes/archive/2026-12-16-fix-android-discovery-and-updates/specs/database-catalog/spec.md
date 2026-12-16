## ADDED Requirements

### Requirement: Complete KeyLabDB pagination

Desktop and mobile SHALL fetch successive KeyLabDB keyboard and switch pages with bounded request pacing through the final advertised page, without a per-category entry cap.

#### Scenario: Paging is interrupted

- **WHEN** a page fails after earlier pages were fetched
- **THEN** the app keeps the fetched and previously cached entries, saves the failed page as the next cursor, and resumes from it after a retry delay.

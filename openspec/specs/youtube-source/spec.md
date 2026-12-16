# YouTube source

## Purpose

Find live Shorts and keep discovery usable when one YouTube search path fails.

## Requirements

### Requirement: Shorts search precedence

The app SHALL try YouTube Data API search first when a user supplies a key. The static web build SHALL require a key for YouTube discovery. Without usable initial Data API results, native discovery SHALL try a keyless InnerTube Shorts search using YouTube's WEB client and fall back to parsing the public Shorts search page if necessary.

#### Scenario: Page through a native search

- **WHEN** InnerTube supplies a new continuation token
- **THEN** the app makes the next page available even if no recognizable Shorts appeared on the current page, and stops offering continuation after the third consecutive empty page.

#### Scenario: Show returned clip metadata

- **WHEN** a recognizable Shorts result includes a thumbnail, duration, or view count
- **THEN** the app preserves the available metadata and shows duration and views in Details.

### Requirement: Configured channel discovery

The native app SHALL load configured channel Shorts for the base feed independently of search, use channel RSS where available, and preserve useful descriptions and specs when a channel and a search return the same clip.

#### Scenario: Channel results survive search failure

- **WHEN** search returns no useful results but a configured channel returns Shorts
- **THEN** the channel clips remain available in the feed.

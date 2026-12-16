# Reddit source

## Purpose

Discover live posts from the configured subreddits without requiring a KeebSwiper backend.

## Requirements

### Requirement: Optional native installed-app OAuth

The native app SHALL accept an optional approved installed-app client ID. When configured, it SHALL request an anonymous read token using the installed-client grant, reuse a locally persisted device ID when storage is available, and cache the token until renewal is needed.

#### Scenario: Read with a token

- **WHEN** a read token is available
- **THEN** the app tries the authenticated subreddit listing or search on `oauth.reddit.com` before the public listing.

#### Scenario: Token rejected

- **WHEN** an authenticated listing responds with HTTP 401
- **THEN** the app invalidates the rejected token for future requests and tries the public listing.

### Requirement: Public fallbacks and source status

Native Reddit discovery SHALL try public `www.reddit.com` JSON, old Reddit JSON, then the applicable RSS/Atom feed when not paging an existing JSON listing. The web build SHALL use the public JSON listing. Sources SHALL show the endpoints attempted and their HTTP or request status.

#### Scenario: Reddit rate-limits a listing

- **WHEN** a listing endpoint responds with HTTP 429
- **THEN** the app does not try another fallback for that listing and reports the attempt in Sources.

#### Scenario: Discover media from a feed

- **WHEN** a feed supplies image, gallery, or video preview links
- **THEN** the app uses supported media links and preserves spec line breaks in the extracted post text.

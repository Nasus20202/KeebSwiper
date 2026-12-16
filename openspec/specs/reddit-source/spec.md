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

Native Reddit discovery SHALL try public `www.reddit.com` JSON, old Reddit JSON, then the applicable RSS/Atom feed when not paging an existing JSON listing. The web build SHALL use the public JSON listing. Sources SHALL show the endpoints attempted and their HTTP or request status, including mirror attempts.

#### Scenario: Reddit rate-limits a listing

- **WHEN** a direct Reddit listing endpoint responds with HTTP 429
- **THEN** the app stops trying direct Reddit endpoints for that listing, reports the attempt in Sources, and still tries the separately hosted mirror chain in the native app.

#### Scenario: Discover media from a feed

- **WHEN** a feed supplies image, gallery, or video preview links
- **THEN** the app uses supported media links and preserves spec line breaks in the extracted post text.

### Requirement: Keyless native Reddit mirrors

When direct Reddit discovery fails for any reason, the native app SHALL try configured mirror hosts in order without sending Reddit credentials. For each host it SHALL try the subreddit hot RSS feed first, then the hot HTML listing if the feed does not supply usable posts. The default list SHALL be `redlib.hbubli.cc`, `redlib.reallyaweso.me`, and `redlib.utilibre.org`, editable in Profile → Sources.

#### Scenario: No mirror RSS is available

- **WHEN** a configured mirror does not serve usable RSS but its HTML listing contains posts
- **THEN** the app uses posts from the HTML listing and reports both attempts in Sources.

#### Scenario: A mirror rate-limits a listing

- **WHEN** a mirror responds with HTTP 429
- **THEN** the app reports the attempt and moves to the next configured mirror without retrying that host.

#### Scenario: Mirror media

- **WHEN** a mirror listing supplies supported Reddit image or video references
- **THEN** the app retains supported media and links each post to its canonical Reddit permalink.

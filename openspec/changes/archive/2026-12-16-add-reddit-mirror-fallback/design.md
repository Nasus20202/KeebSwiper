## Context

Direct Reddit requests already stop at a rate-limit response. Redlib instances run on separate hosts; some serve RSS, while others serve only HTML.

## Decisions

- Run the mirror chain separately, without forwarding Reddit credentials, after the direct chain fails. Mirror results are hot listings rather than search results or paginated data.
- Permit only configured HTTPS hostnames for mirror requests and mirror links. Restrict native requests to subreddit listing paths and reject redirects. Normalize supported Redlib media proxy paths to Reddit CDN URLs.

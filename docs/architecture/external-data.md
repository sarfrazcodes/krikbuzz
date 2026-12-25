# External cricket data integration

Implementation: [backend/src/routes/discovery.ts](../../backend/src/routes/discovery.ts), [backend/src/routes/discovery.test.ts](../../backend/src/routes/discovery.test.ts).

Real-world match discovery is strictly isolated from the internal `demo` simulation. External failures, timeouts, missing credentials, or quota exhaustion never affect PostgreSQL scoring or `/ws`.

## Provider contract and CricAPI schema

The `CricketDataProvider` interface exposes `get(id?: string): Promise<Discovery>`, backed by the CricketData.org / CricAPI v1 endpoints:

- `GET https://api.cricapi.com/v1/currentMatches?apikey=...&offset=0`
- `GET https://api.cricapi.com/v1/matches?apikey=...&offset=0`
- `GET https://api.cricapi.com/v1/match_info?apikey=...&offset=0&id=<id>`

See the [CricketData API guide](https://cricketdata.org/how-to-use-cricket-data-api.aspx?apikey=YOUR_API_KEY) for the distinction between current matches, fixtures and match information. No ball-by-ball commentary is synthesized for external fixtures, and `currentMatches` / `matches` do not guarantee every historical or future calendar date; the frontend filters returned fixtures by `Asia/Kolkata` date (`IST`).

Upstream fields validated by Zod (`row`): `id` (`^[\w-]{1,100}$`), `name`, `teams`, `venue`, `matchType`, `status`, `dateTimeGMT` (normalized to UTC ISO string by appending `Z` if missing), `teamInfo` (`name`, `shortname`), `series` / `seriesName`, `matchStarted`, `matchEnded`, `matchWinner`, and `score` (`inning`, `r`, `w`, `o`).

When merging `currentMatches` and `matches`, the adapter iterates `results.reverse()` so live `currentMatches` entries overwrite duplicate `matches` entries.

## Caching, coordination and quota budget

```mermaid
flowchart TD
  Client[Browser GET /api/discovery/matches] --> API[Express proxy]
  API --> Key{CRICKET_API_KEY set?}
  Key -->|No| Disabled[Return unavailable / disabled]
  Key -->|Yes| RedisGet[GET cache key in Redis]
  RedisGet -->|Fresh| Cached[Return source: cached]
  RedisGet -->|Missing or expired| Cool{Cooldown key set?}
  Cool -->|Yes| StaleCool[Return stale cache or unavailable]
  Cool -->|No| Lock[SET NX EX 20 lock]
  Lock -->|Not acquired| Wait[Wait briefly or return stale cache]
  Lock -->|Acquired| Recheck[Re-read cache key for concurrent fill]
  Recheck -->|Populated| Cached
  Recheck -->|Still stale| Budget[Lua atomic daily budget check]
  Budget -->|Exhausted| QuotaCool[SET cooldown 1200s, return stale / quota]
  Budget -->|Granted| Fetch[Fetch CricAPI with 4.5s timeout, redirect: error]
  Fetch -->|Valid| Save[Verify no key echo, SET cache, release lock]
  Fetch -->|429 or quota message| QuotaCool
  Fetch -->|Error or schema mismatch| ErrCool[SET cooldown 120s, return stale / unavailable]
```

### Budget math

Configuration environment variables (backend only):

- `CRICKET_PROVIDER=cricapi`
- `CRICKET_API_KEY=` (never exposed via `VITE_*`, logs, errors, responses, or Git)
- `CRICKET_REFRESH_INTERVAL_SECONDS=1200`
- `CRICKET_DAILY_REQUEST_BUDGET=100`

Each list refresh fetches `pages = Math.min(2, budget)` endpoints (`currentMatches` and `matches`, page `0`). To stay under the daily budget while reserving 20% headroom for `match_info` detail calls, the effective refresh interval is:

`refresh = Math.max(CRICKET_REFRESH_INTERVAL_SECONDS, ceil((86400 * pages) / max(1, floor(budget * 0.8))))`

With the default `budget=100` and `pages=2`: `ceil(172800 / 80) = 2160 s` (36 minutes), giving a nominal `40 × 2 = 80` list calls per day of successful continuous refreshes. One page at 1,200 seconds would use 72 calls. The remaining 20 calls are headroom, not a reservation. Failures, retries and details all compete for the same budget. A lost Redis counter resets local accounting, so use persistent Redis and a dedicated provider key. A Redis Lua script enforces the combined budget atomically across instances with a 48-hour expiry (`172800 s`).

## Secret isolation and security

- API keys live exclusively in backend environment variables.
- `redirect: "error"` prevents credentials from leaking via redirects.
- Request timeout is fixed at `4500 ms` via `AbortSignal.timeout(4500)`.
- Normalized responses are rejected if `JSON.stringify(fixtures).includes(key)`.
- External IDs are validated against `^[\w-]{1,100}$` and cannot equal `demo`, keeping external routes strictly separate from the simulator channel.
- Stale cache values are preserved for `max(172800, refresh * 2)` seconds and returned explicitly labelled `source: "stale"` with the provider `issue` (`quota` or `unavailable`) and original `updatedAt` timestamp.

## Current status

No live `CRICKET_API_KEY` is configured in this environment. The adapter, Redis caching, distributed lock, double-checked cache read, atomic budget enforcement, schema validation, secret-echo protection and stale fallbacks are verified with mocked upstream responses in [backend/src/routes/discovery.test.ts](../../backend/src/routes/discovery.test.ts) and UI states in [tests/e2e/live.spec.ts](../../tests/e2e/live.spec.ts). Live provider verification remains pending user credentials.

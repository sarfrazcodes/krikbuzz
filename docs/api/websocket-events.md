# Native WebSocket event contract

Endpoint: `ws://<host>/ws?matchId=demo&since=100` (production over TLS: `wss://<host>/ws?matchId=demo&since=100`).

The server uses the native `ws` package (`noServer: true`, `maxPayload: 1024`, `perMessageDeflate: false`). It does not use Socket.IO or require any custom client handshake or subscription message after the HTTP upgrade.

## Upgrade validation

| Query parameter   | Rule                                                                    | Rejection |
| ----------------- | ----------------------------------------------------------------------- | --------- |
| `matchId`         | Required exactly once; must equal `demo`                                | HTTP 400  |
| `since`           | Optional (defaults to `0`); at most once; unsigned decimal safe integer | HTTP 400  |
| Any other key     | Rejected                                                                | HTTP 400  |
| `since > lastSeq` | Cursor ahead of PostgreSQL `Match.lastSeq`                              | HTTP 400  |
| Capacity full     | `peers.size + pending >= WS_CLIENTS` or server shutting down            | HTTP 503  |
| Dependency down   | PostgreSQL watermark lookup fails during upgrade                        | HTTP 503  |

## Cursor semantics

- `since` is **exclusive**: `since=100` requests deliveries `101, 102, ...`.
- Only `ball` events advance the delivery cursor `seq`.
- Lifecycle events (`match_start`, `innings_end`, `match_end`) share the `seq` of the triggering delivery in the outbox (`<seq>:<type>`) and are emitted in commit order alongside that `ball`.
- Lifecycle frames do not include a wire cursor. Reconnecting after applying a ball skips any remaining lifecycle frames attached to that ball. Reconstruct the innings or result from the ball state or centre snapshot.
- `seq` increases continuously across game rotations on the `demo` channel and is never reset.
- Connecting with `since=0` replays from delivery `1` in bounded pages (`WS_PAGE`, default `48`).
- `replay` is a boolean added on the wire to indicate whether the frame is historical catch-up or lagged backlog (`seq <= boundary || seq < high || Date.now() - createdAt > 1500`). Clients must suppress celebration effects when `replay === true`.

## Close codes

| Code | Reason                            | Meaning and client action                                           |
| ---- | --------------------------------- | ------------------------------------------------------------------- |
| 1001 | `Restart`                         | Graceful server shutdown; reconnect with backoff and last `seq`     |
| 1008 | `Read only`                       | Client sent an unexpected inbound frame; protocol is server-push    |
| 1011 | `Refresh snapshot`                | Discontinuous or failed replay read; fetch snapshot and reconnect   |
| 1013 | `Resume from last applied cursor` | Slow consumer exceeded `WS_BUFFER_BYTES`; reconnect from last `seq` |

Ping/pong heartbeats run every `WS_HEARTBEAT_MS` (default `15000` ms). Connections that fail to respond to the previous ping before the next cycle are terminated.

## Active events

Schemas live in [packages/shared/src/index.ts](../../packages/shared/src/index.ts).

### `match_start`

Emitted before the first `ball` of a new game.

```json
{
  "type": "match_start",
  "matchId": "demo",
  "gameId": "cmy2jt6720001fw0h6l6t1ub5",
  "replay": false
}
```

### `ball`

Mandatory delivery event for every committed delivery, including wides, no-balls and wickets.

```json
{
  "type": "ball",
  "matchId": "demo",
  "gameId": "cmy2jt6720001fw0h6l6t1ub5",
  "innings": 1,
  "seq": 93,
  "delivery": "LEGAL",
  "batterId": "AUS5",
  "partnerId": "AUS4",
  "bowlerId": "IND8",
  "batRuns": 4,
  "extras": 0,
  "extraDetails": { "wides": 0, "noBalls": 0, "byes": 0, "legByes": 0 },
  "completed": 0,
  "isWicket": false,
  "dismissal": null,
  "legalBallsBefore": 86,
  "score": { "runs": 123, "wickets": 3, "legalBalls": 87 },
  "replay": false
}
```

### `innings_end`

Emitted immediately after the final `ball` of innings 1 or 2.

```json
{
  "type": "innings_end",
  "matchId": "demo",
  "gameId": "cmy2jt6720001fw0h6l6t1ub5",
  "innings": 1,
  "score": { "runs": 176, "wickets": 7, "legalBalls": 120 },
  "replay": false
}
```

### `match_end`

Emitted immediately after `innings_end` when a game finishes.

```json
{
  "type": "match_end",
  "matchId": "demo",
  "gameId": "cmy2jt6720001fw0h6l6t1ub5",
  "result": "AUS by 10 runs",
  "replay": false
}
```

## Reserved future event contracts

These types are already validated by the shared Zod union in [packages/shared/src/index.ts](../../packages/shared/src/index.ts) but are **not** emitted in Phase 3:

| Type                | Planned payload fields                                     | Planned phase |
| ------------------- | ---------------------------------------------------------- | ------------- |
| `commentary`        | `matchId`, `seq`, `text`                                   | Phase 7       |
| `chat`              | `matchId`, `id`, `name`, `text`                            | Phase 6       |
| `leaderboard`       | `matchId`, `gameId`, `rows: [{ userId, name, points }]`    | Phase 5       |
| `prediction_result` | `matchId`, `gameId`, `innings`, `over`, `bucket`, `points` | Phase 5       |
| `summary`           | `matchId`, `gameId`, `innings`, `highlights[3]`            | Phase 7       |

## Example client check

```sh
node --input-type=module <<'JS'
const { lastSeq } = await (await fetch("http://127.0.0.1:4000/api/matches/demo")).json();
const since = Math.max(0, lastSeq - 3);
const ws = new WebSocket(`ws://127.0.0.1:4000/ws?matchId=demo&since=${since}`);
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.type === "ball") console.log(m.seq, m.delivery, m.score, m.replay ? "replay" : "live");
};
setTimeout(() => ws.close(), 6000);
JS
```

See [replay and recovery](../architecture/websocket-recovery.md) and [HTTP contracts](contracts.md).

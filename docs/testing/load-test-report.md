# WebSocket load-test report

> **Environment disclaimer**: All measurements below ran locally on loopback (`127.0.0.1`) against compiled Node.js 24 backend processes, local PostgreSQL 18.4 (`krikbuzz_test`), and an isolated ephemeral Redis 7.4.2 server (`127.0.0.1:56491`) at accelerated simulation cadence (`DELIVERY_MS=100`, `INNINGS_DELAY_MS=100`, `GAME_DELAY_MS=100`, `WS_PAGE=8`, `WS_HEARTBEAT_MS=1500`). **These local results do not prove deployed AWS or internet-scale production capacity.**

Machine-readable outputs:

- [ws-results.json](ws-results.json)
- [load-results.json](load-results.json)
- [multi-instance-results.json](multi-instance-results.json)
- [recovery-results.json](recovery-results.json)

## Methodology

- Harness: [apps/api/bench/run.ts](../../apps/api/bench/run.ts) via `pnpm test:ws`, `pnpm test:multi-instance`, `pnpm test:recovery`, and `pnpm test:load`.
- All WebSocket clients connect using `ws` to `/ws?matchId=demo&since=<latest>` **before** the measurement window starts.
- Each primary run observes `100` consecutive committed deliveries across live game transitions (`games` column shows game rollovers during the window).
- Every received `ball` payload is deeply compared (`assert.deepEqual`) against the authoritative PostgreSQL `Ball.event` row.
- **Latency definition**: `clientReceivedAtMs - Ball.createdAtMs`. Both processes share the host clock. Because PostgreSQL sets `Ball.createdAt` at transaction start (`CURRENT_TIMESTAMP`), this figure **includes** transaction commit time, outbox polling delay (up to `80 ms`), Redis Pub/Sub wakeup, outbox replay read, JSON serialization, and loopback WebSocket write. It is therefore a conservative upper bound on post-commit broadcast latency. The harness asserts `times[0] >= 0` (no negative clock skew).
- **Separate replay measurement**: Historical catch-up duration (`recoveryMs`) is reported separately in [recovery-results.json](recovery-results.json) and excluded from live broadcast latency.
- **Completeness gate**: A single continuously connected client missing even one committed delivery, receiving a duplicate or out-of-order delivery, failing to stay connected, or exceeding `1000 ms` max latency fails the test.

## Measured results (local loopback, 2026-12-25)

| Run                        | Clients | Hubs | Balls | Expected | Actual   | Missing | Dup   | OoO   | Fail  | Mean (ms) | P50    | P95     | P99     | Max (ms) | Peak RSS (MiB) | CPU (ms) | Elapsed (ms) | Games |
| -------------------------- | ------- | ---- | ----- | -------- | -------- | ------- | ----- | ----- | ----- | --------- | ------ | ------- | ------- | -------- | -------------- | -------- | ------------ | ----- |
| `test:ws` smoke            | 1       | 1    | 8     | 8        | 8        | 0       | 0     | 0     | 0     | 61.88     | 54     | 103     | 103     | 103      | 139.02         | 717      | 2186         | 1     |
| `test:load` baseline       | 1       | 1    | 100   | 100      | 100      | 0       | 0     | 0     | 0     | 66.09     | 62     | 106     | 111     | 120      | 174.39         | 4289     | 14115        | 2     |
| `test:load` 10 clients     | 10      | 1    | 100   | 1000     | 1000     | 0       | 0     | 0     | 0     | 62.43     | 62     | 104     | 110     | 110      | 176.27         | 3949     | 13685        | 1     |
| `test:load` **50 clients** | **50**  | 1    | 100   | **5000** | **5000** | **0**   | **0** | **0** | **0** | **65.42** | **63** | **106** | **115** | **119**  | **192.64**     | 4278     | 14016        | 2     |
| `test:load` 100 clients    | 100     | 1    | 100   | 10000    | 10000    | 0       | 0     | 0     | 0     | 65.18     | 63     | 107     | 115     | 118      | 237.77         | 4247     | 13622        | 1     |
| `test:load` 50 × 2 hubs    | 50      | 2    | 100   | 5000     | 5000     | 0       | 0     | 0     | 0     | 58.54     | 54     | 101     | 107     | 111      | 400.61         | 6284     | 14006        | 2     |
| `test:multi-instance`      | 50      | 2    | 100   | 5000     | 5000     | 0       | 0     | 0     | 0     | 64.56     | 62     | 105     | 109     | 111      | 321.42         | 6690     | 14027        | 1     |

`Peak RSS (MiB)` for 2-hub runs sums the RSS of both Node.js server child processes.

## Reconnect recovery benchmark

From [recovery-results.json](recovery-results.json):

- Disconnected at `cursor = 1808`, waited `20 s` while match advanced to `target = 1944` (`136` missed deliveries).
- Interrupted first replay connection after receiving frame `1809`; reconnected with `since=1809`.
- Replay catch-up duration to `target = 1944`: **`204 ms`**.
- Stopped Redis across deliveries `1946` through `1952`; paused next delivery deadline `+2 s` so no subsequent ball arrived; client still received `1952` via PostgreSQL reconciliation.
- Restarted instance B at `1952`; reconnected and verified all `148` deliveries matched PostgreSQL exactly (`ordered: 148`).
- Paused slow consumer disconnected cleanly (`slowDisconnected: true`), outbox drained (`outboxDrained: true`).

## Observations

- Across `26,108` total live delivery assertions (1, 10, 50, 100, and dual 50-client runs), **0** messages were missing, duplicated, out of order, or dropped.
- Maximum observed live delivery latency across all runs was **`120 ms`** (1-client run) and **`119 ms`** at 50 clients (1 hub) / **`111 ms`** at 50 clients (2 hubs) — roughly **8× below** the 1,000 ms acceptance target locally.
- The ~60 ms mean latency is dominated by the `80 ms` outbox publisher polling interval plus transaction commit time, which explains why 1, 10, 50, and 100 clients exhibit nearly identical latency profiles.
- Memory scaling stayed flat (~174 MiB at 1 client -> ~193 MiB at 50 clients -> ~238 MiB at 100 clients on 1 instance).
- Deployed AWS latency (including TLS termination, CloudFront VPC Origin, Nginx, RDS network round-trip, and WAN jitter) has **not** yet been measured and must be benchmarked after AWS provisioning.

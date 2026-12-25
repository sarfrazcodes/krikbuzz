# WebSocket load-test report

> **Environment disclaimer**: All measurements below ran locally on loopback (`127.0.0.1`) against compiled Node.js 24 backend processes, local PostgreSQL 18.4 (`krikbuzz_test`), and an isolated ephemeral Redis 7.4.2 server (`127.0.0.1:56491`) at accelerated simulation cadence (`DELIVERY_MS=100`, `INNINGS_DELAY_MS=100`, `GAME_DELAY_MS=100`, `WS_PAGE=8`, `WS_HEARTBEAT_MS=1500`). **These local results do not prove deployed AWS or internet-scale production capacity.**

Machine-readable outputs:

- [ws-results.json](ws-results.json)
- [load-results.json](load-results.json)
- [multi-instance-results.json](multi-instance-results.json)
- [recovery-results.json](recovery-results.json)

## Methodology

- Harness: [backend/bench/run.ts](../../backend/bench/run.ts) via `pnpm test:ws`, `pnpm test:multi-instance`, `pnpm test:recovery`, and `pnpm test:load`.
- All WebSocket clients connect using `ws` to `/ws?matchId=demo&since=<latest>` **before** the measurement window starts.
- Each primary run observes `100` consecutive committed deliveries across live game transitions (`games` column shows game rollovers during the window).
- Every received `ball` payload is deeply compared (`assert.deepEqual`) against the authoritative PostgreSQL `Ball.event` row.
- **Latency definition**: `clientReceivedAtMs - Ball.createdAtMs`. Both processes share the host clock. Because PostgreSQL sets `Ball.createdAt` at transaction start (`CURRENT_TIMESTAMP`), this figure **includes** transaction commit time, outbox polling delay (up to `80 ms`), Redis Pub/Sub wakeup, outbox replay read, JSON serialization, and loopback WebSocket write. It is therefore a conservative upper bound on post-commit broadcast latency. The harness asserts `times[0] >= 0` (no negative clock skew).
- **Separate replay measurement**: Historical catch-up duration (`recoveryMs`) is reported separately in [recovery-results.json](recovery-results.json) and excluded from live broadcast latency.
- **Completeness gate**: A single continuously connected client missing even one committed delivery, receiving a duplicate or out-of-order delivery, failing to stay connected, or reaching or exceeding `1000 ms` max latency fails the test.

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
- Maximum observed live delivery latency across the original runs was **`120 ms`** (1-client run) and **`119 ms`** at 50 clients (1 hub) / **`111 ms`** at 50 clients (2 hubs) — roughly **8× below** the 1,000 ms acceptance target locally.
- The means include transaction time and polling delay. The harness does not attribute the measured time to individual stages.
- Sampled peak server RSS rose from about 174 MiB for one client to 193 MiB for 50 and 238 MiB for 100. One process serves successive windows, so these differences also include heap growth and collection timing. CPU is cumulative user plus system time across the server processes. These figures exclude the load generator, PostgreSQL and Redis.
- Deployed AWS latency (including TLS termination, CloudFront VPC Origin, Nginx, RDS network round-trip, and WAN jitter) has **not** yet been measured and must be benchmarked after AWS provisioning.

## Recheck after moving the backend and frontend

The [second local capture](workspace-rerun.json) uses the same harness on the reorganized workspace at `eab8c4d`. It includes a separate invocation of `pnpm test:multi-instance`. All 26,108 expected ball messages arrived with zero missing, duplicate or out-of-order events and zero connection failures. Each row below covers 100 committed deliveries. The separate eight-delivery smoke check is in the JSON.

| Clients | Hubs | Received | Mean ms | P50 | P95 | P99 | Max ms | Peak server MiB | CPU ms |
| ------- | ---- | -------- | ------- | --- | --- | --- | ------ | --------------- | ------ |
| 1       | 1    | 100      | 61.90   | 59  | 106 | 120 | 121    | 169.34          | 3707   |
| 10      | 1    | 1000     | 76.36   | 77  | 121 | 143 | 145    | 174.84          | 5244   |
| 50      | 1    | 5000     | 66.10   | 65  | 109 | 125 | 127    | 179.09          | 4221   |
| 100     | 1    | 10000    | 68.94   | 65  | 113 | 122 | 124    | 234.71          | 4451   |
| 50      | 2    | 5000     | 64.86   | 67  | 105 | 118 | 129    | 396.00          | 6884   |
| 50      | 2    | 5000     | 71.49   | 68  | 115 | 118 | 120    | 331.96          | 6563   |

The 10-client window crossed a game boundary. The last row is the independent two-process run. The highest latency in this capture was 145 ms at 10 clients. In both 50-client load windows it was at most 129 ms.

The recovery check disconnected after 2602 for 20 seconds. Replay was cut after 2603, resumed on the second hub and reached 2758 in 263 ms including both connections. With Redis offline after 2760, the client still received 2766 before the next scheduled delivery. Restart and catch-up yielded 168 ordered deliveries checked against PostgreSQL. The stalled socket disconnected and pending publication drained to zero. The separate worker process check resumed from 2573 and persisted every sequence from 2568 to 2577.

## Full verification run at 013ec37

[Local measurements from the verification pipeline](verification.json) include a single-hub window from sequence 3909 to 4008 and a two-hub window from 4133 to 4232. Both crossed game boundaries. The native clients connected before measurement. No messages were missing, duplicated or out of order, and no connection failed.

| Clients | Hubs | Expected | Actual | Mean ms | P50 | P95 | P99 | Max ms | Peak server MiB | CPU ms |
| ------- | ---- | -------- | ------ | ------- | --- | --- | --- | ------ | --------------- | ------ |
| 1       | 1    | 100      | 100    | 76.30   | 79  | 127 | 135 | 144    | 173.96          | 5707   |
| 10      | 1    | 1000     | 1000   | 73.52   | 70  | 122 | 130 | 134    | 175.34          | 5013   |
| 50      | 1    | 5000     | 5000   | 67.08   | 68  | 110 | 124 | 126    | 180.96          | 4106   |
| 100     | 1    | 10000    | 10000  | 70.91   | 73  | 111 | 118 | 123    | 236.71          | 4209   |
| 50      | 2    | 5000     | 5000   | 60.82   | 61  | 105 | 112 | 114    | 408.12          | 5180   |

The 20-second disconnect left the client at 3504. It resumed, disconnected again after applying 3505 and caught up through 3651 in 239 ms from the first reconnect attempt. The harness then stopped Redis after 3652, held the next deadline at 3658 and verified the client received 3658 during the pause. It restarted the second backend and compared 158 ordered deliveries with PostgreSQL. The paused client disconnected and the outbox drained.

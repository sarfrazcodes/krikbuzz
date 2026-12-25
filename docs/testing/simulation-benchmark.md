# Phase 2 measurements

Local Linux x86-64, Ubuntu 26.04.1, Intel Core i5-12450H with 12 logical CPUs visible and about 14.8 GiB reported RAM. Node 24.18.0, pnpm 10.28.2, Prisma 6.19.2, PostgreSQL 18.4 on loopback, Redis 7.4.2. Development servers ran alongside the tests. This is a single-host sample with normal OS scheduling and no traffic generator.

## Pure engine

`pnpm exec vitest run packages/cricket-engine --reporter=verbose` ran seeds 1 through 1000 with the synthetic five-bowler squads and standard 120-ball limits. Sum of performance.now intervals around generation and transition only, excluding checks and reconstruction, was **402.19 ms**, mean **1.73 μs** per delivery. The full batch test took 924 ms including verification.

| Games | Deliveries | Average first innings | Wickets | Extra runs | Chasing wins | Ties | Invariant failures |
| ----: | ---------: | --------------------: | ------: | ---------: | -----------: | ---: | -----------------: |
|  1000 |     232422 |               160.216 |   13849 |       8780 |          539 |   18 |                  0 |

All final states matched reconstruction. Clock measurements vary with concurrent work, while the seed suite fixes outcome counts.

## PostgreSQL

`pnpm test` includes a full two-innings random game with the seeded rosters, a 1 ms test deadline and no wall-clock scheduler sleep. The measured call surrounds advance through transaction return, including any early-wake wait, rules, serialization, writes and commit. Measurements exclude subsequent verification reads. Percentiles use nearest rank on sorted observations. The first delivery of the following game is checked separately.

| Measured deliveries | Mean ms | P50 ms | P95 ms | P99 ms | Rows including next game | Duplicates | Gaps |
| ------------------: | ------: | -----: | -----: | -----: | -----------------------: | ---------: | ---: |
|                 233 |   25.92 |  23.19 |  41.98 |  44.62 |                      234 |          0 |    0 |

This sample used a fresh game seed. Later runs vary in length. The database stores the seed in Game.state.config. Inspect the JSON console record in the full database-backed game test to compare a new run.

## Wall-clock scheduling

`pnpm build && pnpm test:workers` measured differences between PostgreSQL Ball.createdAt timestamps for ten successive committed rows. The database default now() records transaction start, so these are spacing observations rather than commit-to-receipt latencies.

```json
{
  "seq": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  "checkpoint": 6,
  "intervals": [2542, 2528, 2564, 2558, 2547, 4033, 2540, 2522, 2523],
  "pending": 10
}
```

Eight ordinary gaps were 2522–2564 ms. The 4033 ms gap includes the deliberate shutdown after delivery six. No duplicate, skip or catch-up burst occurred. See [recovery tests](recovery-tests.md). This sample provides no evidence about WebSocket latency, 50-client fan-out or 100,000-user capacity.

A second full regression run measured another 251 database-backed deliveries at mean 23.01 ms, P50 21.07 ms, P95 32.91 ms and P99 49.62 ms. Including the next game's first ball, all 252 rows had pending ball events with zero duplicate sequences or gaps. The same 1,000 pure seeds again yielded 232,422 deliveries, taking 491.99 ms of measured engine time alongside the integration suite.

# System design

## Phase 1 boundaries

A modular monolith keeps a delivery transaction in one database. Express owns HTTP and the reserved native WebSocket upgrade path. The web client reads the schedule via TanStack Query and validates it with the shared Zod schema. All displayed cricket state comes from apps/web/src/preview. Its Zustand store has no persistence, server writes or shared simulator. The domain package currently formats integer legal counts. React, timers, network and storage stay outside the engine.

PostgreSQL owns all durable records. A Match is a public channel, for example demo. Its home and away teams have rosters. The seed sets a 120-legal-ball limit and a 2500 ms interval. A Game represents one contest. A partial unique index permits at most one LIVE game per channel. Composite references keep innings, deliveries, predictions and summaries in the correct game. A player's active role on a delivery is distinct from their squad skill.

Ball stores both batters, bowler, legal count before delivery, delivery type, bat runs, extras, extra breakdown, crossing and dismissal. Rebuild totals by summing bat runs and extras and counting LEGAL deliveries and dismissals. Derive overs using quotient and remainder by six. Reconstruct lineups from recorded participants and the starting roster. Phase 2 must persist the playing order, next-batter and bowling decisions or deterministic seed and engine version if they vary per game. A restart at an innings boundary must recover the same next state.

The primary key (matchId, seq) supports ordered range scans. An AFTER INSERT trigger requires seq = lastSeq + 1 and updates the channel cursor in the transaction. It starts at one and never restarts at a new game. Treat balls as append-only and restrict update/delete privileges in deployment. Historical relations restrict deletion, except user-owned push subscriptions which cascade. Prediction points live on the unique prediction row. An SQL check pairs points with settledAt, and a trigger rejects subsequent updates. No separate balance increment is needed.

## Planned delivery path

1. Elect one active writer per channel with database locking. Lock the Match row and the current innings in a short transaction. Read lastSeq, compute one pure transition and insert lastSeq + 1. Let the trigger advance the cursor. Never pre-increment it.
2. Update innings counters, settle completed overs and insert uniquely keyed outbox records atomically. Prediction acceptance must take the same lock and reject a started over even when its first delivery was illegal. Resolve unfinished-over policy before implementation.
3. After commit, an ordered dispatcher publishes to local sockets and Redis Pub/Sub. Mark the outbox row published only after success. Retry failures and deduplicate by event key. Separate commentary work from score fan-out. Validate a single generated line per ball against the event and publish the enrichment keyed by sequence.
4. Each hub maintains a connection set per match. For catch-up, subscribe and buffer first, read a committed high-water mark, then stream rows after since through that mark in ascending order. Discard buffered duplicates and flush newer contiguous rows before switching to live. Detect gaps and reconcile database cursors periodically, including after Redis reconnect. A disconnected subscriber can miss the final Pub/Sub event with no later event to expose the gap.
5. Clients retain the last contiguous sequence per public channel. Retry with jitter and ignore duplicates. Bound socket queues, disconnect slow consumers and recover through replay. Do not enqueue visual effects during catch-up.

Redis can coordinate fan-out, rate windows and caches. Database replay and the outbox must survive Redis loss. At scale watch socket memory, egress, event loop lag, slow readers and simultaneous replay queries. Measure end-to-end delay from commit to each receiver using synchronized clocks. Fifty-client delivery and two-hub failover remain future acceptance tests.

## AI and identity boundaries

Future authentication must derive role and identity from verified server credentials. Send private prediction results only to the relevant user. Moderate chat before storage or broadcast. For questions, allow the model to select a validated query intent, compute numbers from committed match records and render them with controlled templates. Reject unsupported questions. Never execute model-generated SQL. Keep provider keys on the server.

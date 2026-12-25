# Architecture decision records

These records document both implemented Phase 1–3 decisions and the planned AWS deployment architecture.

## ADR 001 · Modular monolith and pnpm workspace

**Status** Accepted (implemented). **Context** API and simulator share a single delivery transaction. **Decision** Ship one Node service and separate packages for browser, contracts, engine and database. **Alternative** Independently deployed match and event services. **Reason** A local function call keeps domain changes atomic and reduces deployment steps. **Trade-off** CPU and database pressure affect the API too. **Consequence** Keep simulation pure so it can move to another process if measurements justify it.

## ADR 002 · PostgreSQL authority

**Status** Accepted (implemented). **Context** Restarts and prediction disputes require durable ordering. **Decision** Store matches, games, innings, deliveries and recovery checkpoints in PostgreSQL. **Alternative** Keep the live score in Redis and flush periodically. **Reason** One commit protects all recovery inputs. **Trade-off** Writes depend on database availability. **Consequence** Pause on database failure and retry without resetting the game.

## ADR 003 · Native WebSocket protocol

**Status** Accepted (implemented in Phase 3). **Context** The required URL `/ws?matchId=demo&since=N` and JSON frames must work with raw WebSocket clients. **Decision** Attach `ws` directly to the HTTP upgrade boundary (`noServer: true`, `maxPayload: 1024`, `perMessageDeflate: false`). **Alternative** Socket.IO framing or HTTP long-polling. **Reason** Zero protocol-specific handshake overhead; compatible with any native WebSocket evaluator. **Trade-off** Heartbeats, replay and backpressure require explicit code in [hub.ts](../../../backend/src/realtime/hub.ts).

## ADR 004 · Per-channel cursor

**Status** Accepted (implemented). **Context** New games and rolled-back transactions cannot create discontinuities. **Decision** Insert `lastSeq + 1` under a match lock and let the original SQL trigger advance the cursor. **Alternative** A database sequence or per-game counter. **Reason** The increment rolls back with the delivery and survives game changes. **Trade-off** One writer per channel. **Consequence** Never pre-increment `lastSeq` or use the outbox identity for replay.

## ADR 005 · Deadline ownership

**Status** Accepted (implemented). **Context** Two workers can each acquire a lock in quick succession. **Decision** Check a persisted timestamp after locking, using the database clock. **Alternative** Advisory lock alone or a separate lease coordinator. **Reason** Even sequential contenders observe the new deadline. **Trade-off** Polling contenders consume transactions and a slow commit adds drift. **Consequence** A survivor can advance after the next deadline without leader election.

## ADR 006 · Transactional outbox

**Status** Accepted (implemented end-to-end in Phase 3). **Context** A crash can occur between committing and publishing. **Decision** Save uniquely keyed event payloads alongside the score and publish asynchronously with a retrying advisory-locked dispatcher. **Alternative** Broadcast before commit or publish directly after commit. **Reason** Rollback removes uncommitted events and committed events remain available for recovery. **Trade-off** Extra writes and asynchronous polling delay (up to 80 ms locally).

## ADR 007 · Deterministic transitions

**Status** Accepted (implemented). **Context** Random games must reproduce after restart and permit scripted edge cases. **Decision** Separate seeded weighted input generation from pure scoring and persist each input. **Alternative** Inline global randomness or persisting only the current total. **Reason** The same input sequence recreates batting, bowling, free-hit and partnership state. **Trade-off** Versioned rules and a larger checkpoint. **Consequence** Keep new generator versions compatible with active games or migrate them deliberately.

## ADR 008 · Moving-watermark replay-to-live handoff

**Status** Accepted (implemented in Phase 3). **Context** Naively draining a database replay before subscribing to live events loses balls committed during replay; conversely, buffering live JSON arrays per client leaks memory for slow consumers. **Decision** Track a single moving integer watermark (`high = max observed Match.lastSeq`) and per-peer `cursor`/`boundary`. Register the peer before reconciling `high`, page sequentially through committed `OutboxEvent` rows in chunks of `WS_PAGE`, coalesce concurrent identical page reads, and drop saturated sockets (`1013`) instead of growing queues. **Alternative** Per-client in-memory live ring buffers. **Reason** Bounded `O(1)` memory per peer and zero lost deliveries across replay boundaries or game rollovers. **Trade-off** Live tip deliveries perform a short indexed outbox lookup until a hot-frame cache is added at larger scale.

## ADR 009 · At-least-once publication and idempotent state application

**Status** Accepted (implemented in Phase 3). **Context** Publishing to Redis inside a PostgreSQL transaction risks dual-write divergence; crashing after Redis ACK but before updating `publishedAt` causes redelivery. **Decision** Publish asynchronously in a separate transaction with bounded batches, a one-second publish timeout and repeated retries (at-least-once) and enforce client-side idempotency (`seq <= card.lastSeq` is a no-op; `seq !== card.lastSeq + 1` triggers snapshot recovery). **Alternative** Claiming exactly-once network delivery. **Reason** A sender cannot tell whether the peer applied a frame before a disconnect. The receiving client checks its cursor before updating state. **Trade-off** Clients must track their last applied integer `seq`.

## ADR 010 · Redis Pub/Sub distribution with PostgreSQL reconciliation

**Status** Accepted (implemented in Phase 3). **Context** Multiple API/hub instances must fan out committed events without creating dual local+Redis broadcast paths or losing data during Redis outages. **Decision** Use separate publisher and subscriber Redis connections to carry wakeup batches only; all hubs reconcile authoritative `Match.lastSeq` from PostgreSQL on wakeup, on subscriber `ready`, and every `400 ms` while peers are connected. **Alternative** Direct local EventEmitter plus Redis Pub/Sub or treating Redis streams as authoritative. **Reason** Single code path prevents duplicate local/remote delivery, and Redis remains completely replaceable. **Trade-off** Periodic reconciliation performs one lightweight primary-key query every 400 ms when sockets are attached (even when idle).

## ADR 011 · Cached external cricket provider with shared quota budget

**Status** Accepted (implemented in Phase 3; live key pending). **Context** The configured daily budget defaults to 100 requests, and exposing API keys in the browser leaks secrets. **Decision** Abstract external fixtures behind `CricketDataProvider` on the backend only, cache normalized responses in Redis, coordinate refreshes with a distributed `SET NX` lock + double-checked cache read, enforce an atomic Lua daily budget with dynamic refresh interval (`>= 2160 s` for 2 pages at 100/day), preserve stale caches on quota/outage, and strictly separate external IDs from `demo`. **Alternative** Direct browser calls to CricAPI or per-visitor backend requests. **Reason** Protects credentials, keeps demo independent, and caps requests while the shared Redis counter is intact. **Trade-off** External scores are delayed/cached snapshots and honestly labelled as such.

## ADR 012 · Proposed AWS same-origin architecture (CloudFront + VPC Origin + Nginx + RDS)

**Status** Proposed (configs prepared in `deployment/aws/`, **not yet provisioned or deployed**). **Context** No custom domain is owned for this project, and browsers require HTTPS/WSS on the same origin without exposing backend ports publicly. **Decision** Serve Vite static assets from a private S3 bucket via CloudFront OAC (`spa.js` viewer-request rewrite for SPA routes only), and route `/api/*` and `/ws` through a CloudFront VPC Origin to Nginx (`deployment/aws/nginx.conf`) on a private EC2 instance running Express/ws, backed by RDS PostgreSQL and co-located Redis. **Alternative** Public EC2 origin with self-signed TLS or exposing port 4000 directly. **Reason** Default CloudFront domain provides managed TLS, VPC Origin avoids public exposure and origin cert assumptions, and same-origin routing eliminates CORS complexity. **Trade-off** VPC Origin incurs AWS networking setup; Redis on EC2 must move to ElastiCache for multi-EC2 scale.

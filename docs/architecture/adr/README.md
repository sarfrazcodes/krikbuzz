# Architecture decision records

These records describe the implementation at Phase 2. The WebSocket decision concerns the protocol boundary only.

## ADR 001 · Modular monolith and pnpm workspace

**Status** Accepted. **Context** API and simulator share a single delivery transaction. **Decision** Ship one Node service and separate packages for browser, contracts, engine and database. **Alternative** Independently deployed match and event services. **Reason** A local function call keeps domain changes atomic and reduces deployment steps. **Trade-off** CPU and database pressure affect the API too. **Consequence** Keep simulation pure so it can move to another process if measurements justify it.

## ADR 002 · PostgreSQL authority

**Status** Accepted. **Context** Restarts and prediction disputes require durable ordering. **Decision** Store matches, games, innings, deliveries and recovery checkpoints in PostgreSQL. **Alternative** Keep the live score in Redis and flush periodically. **Reason** One commit protects all recovery inputs. **Trade-off** Writes depend on database availability. **Consequence** Pause on database failure and retry without resetting the game.

## ADR 003 · Native WebSocket protocol

**Status** Accepted boundary, streaming pending. **Context** The required URL and JSON frames must work with raw WebSocket clients. **Decision** Attach ws to the HTTP upgrade boundary. **Alternative** Socket.IO framing or polling. **Reason** No protocol-specific client handshake is required beyond WebSocket. **Trade-off** Heartbeats, replay and backpressure need explicit handling. **Consequence** Reserve the path with HTTP 501 until Phase 3 validates delivery.

## ADR 004 · Per-channel cursor

**Status** Accepted. **Context** New games and rolled-back transactions cannot create discontinuities. **Decision** Insert lastSeq + 1 under a match lock and let the original SQL trigger advance the cursor. **Alternative** A database sequence or per-game counter. **Reason** The increment rolls back with the delivery and survives game changes. **Trade-off** One writer per channel. **Consequence** Never pre-increment lastSeq or use the outbox identity for replay.

## ADR 005 · Deadline ownership

**Status** Accepted. **Context** Two workers can each acquire a lock in quick succession. **Decision** Check a persisted timestamp after locking, using the database clock. **Alternative** Advisory lock alone or a separate lease coordinator. **Reason** Even sequential contenders observe the new deadline. **Trade-off** Polling contenders consume transactions and a slow commit adds drift. **Consequence** A survivor can advance after the next deadline without leader election.

## ADR 006 · Transactional outbox

**Status** Accepted for durable staging. **Context** A crash can occur between writing and sending. **Decision** Save uniquely keyed event payloads alongside the score. **Alternative** Broadcast before commit or publish directly after commit. **Reason** Rollback removes uncommitted events and committed events remain available. **Trade-off** Extra writes and a pending backlog. **Consequence** Phase 3 needs a retrying publisher with ordering and deduplication.

## ADR 007 · Deterministic transitions

**Status** Accepted. **Context** Random games must reproduce after restart and permit scripted edge cases. **Decision** Separate seeded weighted input generation from pure scoring and persist each input. **Alternative** Inline global randomness or persisting only the current total. **Reason** The same input sequence recreates batting, bowling, free-hit and partnership state. **Trade-off** Versioned rules and a larger checkpoint. **Consequence** Keep new generator versions compatible with active games or migrate them deliberately.

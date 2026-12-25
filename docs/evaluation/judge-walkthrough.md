# Two-minute walkthrough

1. Follow [setup](../../README.md) and run `pnpm dev`. The browser at http://localhost:5173 is labelled Preview. Open the header selector to see the PostgreSQL match directory. Keep the preview controls separate from the live demonstration.
2. In another terminal run the following read-only check. Close all browser tabs if desired. The API continues without spectators.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
const read = async suffix => (await fetch('http://localhost:4000/api/matches/demo' + suffix)).json()
const before = await read('')
console.log(before)
await new Promise(resolve => setTimeout(resolve, 5600))
const after = await read('/scorecard')
const {balls} = await read('/balls?since=' + before.lastSeq)
assert(after.lastSeq > before.lastSeq)
assert(balls.length >= after.lastSeq - before.lastSeq)
assert(balls.every((b,i) => b.seq === before.lastSeq + i + 1))
console.table(balls.map(b => ({seq:b.seq, game:b.gameId, delivery:b.delivery, ...b.score})))
console.log(after.periods.at(-1).overs, await read('/games'))
JS
```

3. For a fast game-loop proof run `pnpm test`. The two-boundary integration fixture finishes at sequence 9 and starts another game at 10. The full database-backed test also runs a standard game to completion. On the normal channel inspect /games after rotation and request /balls with since two below the newest firstSeq to see both game IDs.
4. For safe failure evidence run `pnpm build && pnpm test:workers`. The harness uses only its separately named test database and children. Show the timestamps around intentional downtime, then the return to normal pacing. Never terminate the audience-facing service for this demonstration.
5. Point to [the transaction diagram](../architecture/event-lifecycle.md). A durable outbox is ready for the next phase. There is no WebSocket or AI demo yet.

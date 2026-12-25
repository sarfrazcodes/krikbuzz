# Deterministic T20 engine

[Types](../../packages/cricket-engine/src/types.ts) separate the game configuration, periods, score rows, input, resolved outcome and event. [Rules](../../packages/cricket-engine/src/rules.ts) have no clock, I/O or implicit randomness. A transition copies changed rows. Treat both its input and returned state as immutable.

```mermaid
stateDiagram-v2
  [*] --> First
  First --> First: one delivery
  First --> Chase: limit or all out
  Chase --> Chase: one delivery
  Chase --> Finished: target or limit or all out
  Finished --> First: next eligible tick creates a new game
```

The away XI bats first. Numeric player ID order fixes the seeded lineup. Each side needs 11 players and at least five bowlers or all-rounders. Cycling eligible bowlers guarantees distinct successive overs and at most four of the 20 overs each. Tests can shorten the legal limit to a multiple of six. Each innings ends at 10 wickets or its legal limit. The chase ends immediately at first total plus one, including on an extra. Physical runs stop at the winning run. A boundary counts in full unless the no-ball penalty already won the game. Equal final scores give a tie, with no super over. Completed games reject new inputs.

## Accounting

- A wide charges the bowler one plus any completed runs. No ball faced or legal ball is recorded. A no-ball charges one plus bat runs. In this simulation it counts as a ball faced, never a legal ball. A no-ball sets a free hit. Further wides or no-balls preserve it until the next legal ball.
- A normal hit credits the batter and bowler. Four and six mean boundaries. Byes and leg-byes count as legal balls and team extras only. The model accepts up to three completed physical runs. An odd number swaps ends. A completed over swaps ends again. Neither a penalty alone nor a boundary rotates strike.
- Caught and bowled dismiss the striker and credit the bowler. They are legal wicket-only outcomes. Wicket input on a free hit is rejected. Run-outs, stumpings, fielding attribution, penalty awards, mixed no-ball byes, weather adjustments and reviews are outside this model.
- Batting order is one-based. The striker, partner and bowler fields are zero-based array indices, meaningful during active play. Finished periods retain their last positions. Partnership balls mean legal balls. A wicket records the fall and resets the partnership. Summaries include the current incomplete over. A maiden requires six legal balls and zero bowler-conceded runs.
- Display overs as floor of legal balls divided by six followed by a dot and the remainder. Run rate and economy use six times the relevant runs divided by legal balls. Strike rate uses 100 times bat runs divided by balls faced. Rates round to two decimals. Zero denominators return zero except a positive requirement with no balls left, which returns null. Chase fields are null in innings one.

## Generation and replay

[Generator](../../packages/cricket-engine/src/generator.ts) uses relative weights for overs 1–6, 7–15 and 16–20. Its array order is 0, 1, 2, 3, 4, 6, caught, bowled, wide, no-ball, bye and leg-bye. Adjustments use batter and bowler roles, eight wickets down, required rate above ten and free-hit status. The array is validated and normalized after adjustment. These are hand-tuned simulation settings. No empirical distribution is claimed.

Production draws a new seed on game creation. One counter-based Mulberry32 draw per delivery, including illegal ones, makes config.seed and deliveries sufficient for continuation with engine version 1. The seed stays server-side. Tests can inject a draw or pass explicit inputs. Reconstruct by reducing stored inputs from createGame with the original configuration, independent of future generation weights. Version rule changes before resuming existing games. Unknown versions and cursor mismatches halt the affected tick and trigger retries. There is no silent reset.

import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { db } from "@kb/database";
import type { Logger } from "pino";
import { tick, type Timing } from "./tick";

export function startScheduler(timing: Timing, logger: Logger) {
  const matchId = "demo";
  const log = logger.child({ worker: randomUUID(), matchId });
  const abort = new AbortController();
  const stats = { committed: 0, failed: 0, contention: 0, recoveries: 0 };
  async function run() {
    let recovering = true;
    log.info("Simulator starting");
    while (!abort.signal.aborted) {
      let delay = 1000;
      const start = performance.now();
      try {
        const r = await tick(db, matchId, timing);
        const transactionMs = performance.now() - start;
        delay = r.delay;
        if (r.kind === "waiting") {
          stats.contention++;
          log.debug({ ...stats, delay, transactionMs }, "Deadline held");
        } else {
          stats.committed++;
          const { gameId, seq, innings, score, delivery } = r.frame;
          log.info(
            {
              ...stats,
              gameId,
              seq,
              innings,
              legalBalls: score.legalBalls,
              deliveryType: delivery,
              transactionMs,
              driftMs: r.driftMs,
              recovering,
              gameStart: r.started,
              inningsEnd: r.inningsEnd,
              gameEnd: r.gameEnd,
            },
            "Delivery committed",
          );
          recovering = false;
          // Sampling must not delay the next tick or misclassify a committed write.
          if (stats.committed % 100 === 1)
            void db.outboxEvent
              .count({ where: { matchId, publishedAt: null } })
              .then((outboxBacklog) =>
                log.info({ outboxBacklog }, "Pending publication"),
              )
              .catch(() => log.warn("Backlog sample unavailable"));
        }
      } catch (error) {
        stats.failed++;
        stats.recoveries++;
        recovering = true;
        log.error(
          {
            ...stats,
            category: error instanceof Error ? error.name : "Unknown",
            transactionMs: performance.now() - start,
          },
          "Tick failed. Retrying from database",
        );
      }
      await sleep(delay, undefined, { signal: abort.signal }).catch(
        () => undefined,
      );
    }
    log.info(stats, "Simulator stopped");
  }
  const finished = run();
  return async () => {
    abort.abort();
    await finished;
  };
}

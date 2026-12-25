import { db } from "@kb/database";
import type { Logger } from "pino";
import type { createClient } from "redis";
import { setTimeout as sleep } from "node:timers/promises";
type Redis = ReturnType<typeof createClient>;

// Lock the publisher lane, never the simulation row. Repeated sends after
// ambiguous ACKs are intentional. No network action occurs in the score writer.
export async function dispatch(
  redis: { publish(channel: string, message: string): Promise<number> },
  channel: string,
  matchId = "demo",
) {
  return db.$transaction(async (tx) => {
    const [lane] = await tx.$queryRaw<
      { owner: boolean }[]
    >`SELECT pg_try_advisory_xact_lock(28461,1) AS owner`;
    if (!lane.owner) return 0;
    const rows = await tx.outboxEvent.findMany({
      where: { matchId, publishedAt: null },
      select: { id: true, eventKey: true, payload: true },
      orderBy: { id: "asc" },
      take: 64,
    });
    if (!rows.length) return 0;
    const where = { id: { in: rows.map((r) => r.id) } };
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        redis.publish(
          channel,
          JSON.stringify(
            rows.map(({ eventKey, payload }) => ({ eventKey, payload })),
          ),
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error("publish timeout")), 1000);
        }),
      ]);
    } catch {
      await tx.outboxEvent.updateMany({
        where,
        data: { attempts: { increment: 1 } },
      });
      return -1;
    } finally {
      clearTimeout(timer);
    }
    await tx.outboxEvent.updateMany({
      where,
      data: { publishedAt: new Date(), attempts: { increment: 1 } },
    });
    return rows.length;
  });
}
export function publication(
  redis: Redis,
  channel: string,
  log: Logger,
  notify: (seq: number) => void,
  onReady?: () => void,
) {
  const sub = redis.duplicate();
  sub.on("error", () => log.warn("Subscriber unavailable"));
  sub.on("ready", () => {
    log.info({ channel }, "Subscriber ready");
    onReady?.();
  });
  let running = true;
  void sub
    .connect()
    .then(() =>
      sub.subscribe(channel, (data) => {
        try {
          const batch = JSON.parse(data);
          const seq = Number(batch.at(-1).eventKey.split(":")[0]);
          if (Number.isSafeInteger(seq) && seq > 0) notify(seq);
        } catch {
          log.warn("Ignored invalid wakeup");
        }
      }),
    )
    .catch(() => log.warn("Subscriber stopped"));
  async function loop() {
    while (running) {
      let delay = 80;
      if (redis.isReady)
        try {
          const count = await dispatch(redis, channel);
          if (count < 0) throw Error("Publish failed");
          if (count === 64) delay = 5;
        } catch {
          const pending = await db.outboxEvent
            .count({ where: { matchId: "demo", publishedAt: null } })
            .catch(() => null);
          log.warn({ pending }, "Outbox publish failed, retrying");
          delay = 500;
        }
      await sleep(delay);
    }
  }
  const done = loop();
  return async () => {
    running = false;
    if (sub.isOpen) sub.destroy();
    await done;
  };
}

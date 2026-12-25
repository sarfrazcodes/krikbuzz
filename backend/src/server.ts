import { cricketData } from "./routes/discovery";
import { startScheduler } from "./simulator/scheduler";
import { createServer } from "node:http";
import { createClient } from "redis";
import { attachHub } from "./realtime/hub";
import { publication } from "./realtime/outbox";
import { db } from "@kb/database";
import { createApp, environment, logger } from "./app";

const config = environment.safeParse(process.env);
if (!config.success) {
  logger.fatal(
    { invalid: config.error.issues.map((i) => i.path.join(".")) },
    "Check environment variables",
  );
  process.exit(1);
}
const { PORT, WEB_ORIGIN, REDIS_URL } = config.data;
const redis = createClient({ url: REDIS_URL, disableOfflineQueue: true });
redis.on("error", () => logger.warn("Redis connection unavailable"));
const server = createServer(
  createApp(WEB_ORIGIN, () => redis.ping(), cricketData(redis, config.data)),
);
const hub = attachHub(server, config.data, logger);
const stopPublishing = publication(
  redis,
  "krikbuzz:" + new URL(config.data.DATABASE_URL).pathname + ":demo",
  logger,
  hub.notify,
  hub.reconcile,
);
let stopScheduler: (() => Promise<void>) | undefined;
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 10000).unref();
  hub.close();
  const drained = Promise.all([stopScheduler?.(), stopPublishing()]);
  server.close(async () => {
    await drained;
    if (redis.isOpen) redis.destroy();
    await db.$disconnect();
    logger.info("Stopped");
  });
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("error", () => {
  logger.fatal("HTTP listener failed");
  process.exitCode = 1;
  stop();
});
void redis.connect().catch(() => logger.warn("Redis disconnected"));
server.listen(PORT, () => {
  logger.info({ port: PORT }, "Listening");
  const { DELIVERY_MS, INNINGS_DELAY_MS, GAME_DELAY_MS } = config.data;
  stopScheduler = startScheduler(
    {
      delivery: DELIVERY_MS,
      innings: INNINGS_DELAY_MS ?? DELIVERY_MS,
      game: GAME_DELAY_MS ?? DELIVERY_MS,
    },
    logger,
  );
});

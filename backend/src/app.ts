import {
  registerDiscovery,
  type CricketDataProvider,
} from "./routes/discovery";
import { registerReads } from "./routes/reads";
import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { pinoHttp } from "pino-http";
import { pino } from "pino";
import { z } from "zod";
import { db } from "@kb/database";
import { matches } from "@kb/shared";

export const environment = z.object({
  DELIVERY_MS: z.coerce.number().int().min(100).max(3000).default(2500),
  INNINGS_DELAY_MS: z.coerce.number().int().min(100).max(3000).optional(),
  GAME_DELAY_MS: z.coerce.number().int().min(100).max(3000).optional(),
  WS_CLIENTS: z.coerce.number().int().min(1).max(20000).default(1000),
  WS_BUFFER_BYTES: z.coerce
    .number()
    .int()
    .min(512)
    .max(4194304)
    .default(262144),
  WS_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  WS_PAGE: z.coerce.number().int().min(1).max(128).default(48),
  CRICKET_PROVIDER: z.literal("cricapi").default("cricapi"),
  CRICKET_API_KEY: z.string().trim().optional(),
  CRICKET_REFRESH_INTERVAL_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86400)
    .default(1200),
  CRICKET_DAILY_REQUEST_BUDGET: z.coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .default(100),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  WEB_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .transform((v) => new URL(v).origin),
});
export const logger = pino({
  redact: ["req.headers.authorization", "req.headers.cookie"],
});
export function createApp(
  origin: string,
  ping: () => Promise<string>,
  provider?: CricketDataProvider,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    pinoHttp({
      logger,
      genReqId: (_, res) => {
        const id = randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
    }),
  );
  app.use(cors({ origin }), express.json({ limit: "16kb" }));
  app.get("/api/health", (_, res) => res.json({ status: "ok" }));
  app.get("/api/ready", async (_, res) => {
    try {
      const [, pong] = await Promise.all([db.$queryRaw`SELECT 1`, ping()]);
      if (pong !== "PONG") throw Error("Redis unavailable");
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.get("/api/matches", async (_, res) => {
    const rows = await db.match.findMany({
      include: { home: true, away: true },
      orderBy: { id: "asc" },
    });
    res.json(matches.parse({ matches: rows }));
  });
  registerReads(app);
  registerDiscovery(app, provider);
  app.use((_, res) => res.status(404).json({ error: "Route not found" }));
  const errors: ErrorRequestHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = [400, 413, 415].includes(err.status) ? err.status : 500;
    req.log.error({ status }, "Request failed");
    res.status(status).json({
      error: status === 500 ? "Internal error" : "Invalid request",
      requestId: req.id,
    });
  };
  app.use(errors);
  return app;
}

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { createClient } from "redis";
import { db } from "@kb/database";
import { environment } from "../src/app";
function check(ok: boolean, label: string) {
  console.log(ok ? "OK" : "FAIL", label);
  if (!ok) process.exitCode = 1;
}
check(process.versions.node.startsWith("24."), "Node 24");
check(
  existsSync(chromium.executablePath()),
  "Chromium · pnpm exec playwright install chromium",
);
const config = environment.safeParse(process.env);
if (!config.success) {
  console.error(
    "Invalid .env fields",
    config.error.issues.map((i) => i.path.join(".")),
  );
  process.exit(1);
}
check(
  !process.env.VITE_API_ORIGIN ||
    (/^https?:\/\//.test(process.env.VITE_API_ORIGIN) &&
      URL.canParse(process.env.VITE_API_ORIGIN)),
  "HTTP(S) frontend API origin or same origin",
);
console.log(
  config.data.CRICKET_API_KEY
    ? "Optional provider configured, unverified"
    : "Optional provider disabled",
);
const redis = createClient({
  url: config.data.REDIS_URL,
  socket: { reconnectStrategy: false, connectTimeout: 2500 },
});
redis.on("error", () => {});
try {
  await redis.connect();
  check((await redis.ping()) === "PONG", "Redis PING");
} catch {
  check(false, "Redis · check REDIS_URL and service");
} finally {
  if (redis.isOpen) redis.destroy();
}
try {
  check(
    !!(await db.match.findUnique({ where: { id: "demo" } })),
    "PostgreSQL demo · pnpm db:seed",
  );
  await db.outboxEvent.findFirst({ select: { eventKey: true } });
} catch {
  check(false, "PostgreSQL · check DATABASE_URL and pnpm db:migrate");
} finally {
  await db.$disconnect();
}
const native = process.env.REDIS_SERVER_BIN;
const launcher = spawnSync(
  native || "docker",
  native ? ["--version"] : ["info"],
  { stdio: "ignore", timeout: 5000 },
);
check(launcher.status === 0, "Isolated WS tests · Docker or REDIS_SERVER_BIN");

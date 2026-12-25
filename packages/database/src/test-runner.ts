// Avoid sharing the running demo or production connection with mutation tests.
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
const source = new URL(process.env.DATABASE_URL!);
const target = new URL(process.env.TEST_DATABASE_URL || source);
if (!process.env.TEST_DATABASE_URL) {
  if (!["127.0.0.1", "localhost"].includes(source.hostname))
    throw Error("Supply an isolated TEST_DATABASE_URL");
  target.pathname = "/krikbuzz_test";
}
if (
  !/^\/\w+_test$/.test(target.pathname) ||
  target.pathname === source.pathname
)
  throw Error("Expected a separate database ending in _test");
if (!process.env.TEST_DATABASE_URL) {
  const admin = new PrismaClient();
  try {
    const rows = await admin.$queryRaw<
      unknown[]
    >`SELECT 1 FROM pg_database WHERE datname='krikbuzz_test'`;
    if (!rows.length)
      await admin.$executeRawUnsafe("CREATE DATABASE krikbuzz_test");
  } finally {
    await admin.$disconnect();
  }
}
process.env.DATABASE_URL = target.href;
for (const args of [
  ["db:migrate"],
  ["db:seed"],
  process.argv[2] === "--bench"
    ? ["exec", "tsx", "backend/bench/run.ts", process.argv[3]]
    : process.argv[2] === "--workers"
      ? ["exec", "tsx", "packages/database/src/process-check.ts"]
      : [
          "exec",
          "vitest",
          "run",
          "frontend",
          "backend",
          "packages",
          "--reporter=verbose",
          ...process.argv.slice(2),
        ],
]) {
  const result = spawnSync("pnpm", args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

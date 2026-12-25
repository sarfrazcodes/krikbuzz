import { spawn } from "node:child_process";
import process from "node:process";
const web = "http://localhost:5173";
const api = "http://127.0.0.1:" + (process.env.PORT || 4000);

async function running(url, matches) {
  try {
    const res = await globalThis.fetch(url, {
      redirect: "manual",
      signal: globalThis.AbortSignal.timeout(3500),
    });
    if (res.ok && matches(await res.text())) return true;
  } catch (error) {
    if (error.cause?.code === "ECONNREFUSED") return false;
  }
  throw Error(
    "Cannot identify Krikbuzz at " +
      url +
      ". Check the port owner and stop only a conflicting server you recognize.",
  );
}
try {
  const [frontend, backend] = await Promise.all([
    running(
      web,
      (html) =>
        html.includes("<title>Krikbuzz Live") && html.includes("/@vite/client"),
    ),
    running(api + "/api/matches", (body) =>
      JSON.parse(body).matches.some((m) => m.id === "demo"),
    ),
  ]);
  const args = ["--parallel"];
  if (!frontend) args.push("--filter", "@kb/web");
  if (!backend) args.push("--filter", "@kb/api");
  if (frontend && backend) {
    const ready = await globalThis.fetch(web + "/api/ready", {
      signal: globalThis.AbortSignal.timeout(4000),
    });
    if (!ready.ok || (await ready.json()).status !== "ready")
      throw Error(
        "Krikbuzz is running but its services are unavailable. Check PostgreSQL and Redis with pnpm run doctor.",
      );
    globalThis.console.log(
      "Krikbuzz Live is already running. Open " + web + "/",
    );
  } else {
    globalThis.console.log(
      "Starting " +
        [!frontend && "frontend", !backend && "backend"]
          .filter(Boolean)
          .join(" and ") +
        ". Open " +
        web +
        "/",
    );
    const child = spawn("pnpm", [...args, "run", "dev"], { stdio: "inherit" });
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => child.kill(signal));
    child.on("exit", (code, signal) => {
      process.exitCode = code ?? (signal === "SIGINT" ? 0 : 1);
    });
  }
} catch (error) {
  globalThis.console.error(error.message);
  process.exitCode = 1;
}

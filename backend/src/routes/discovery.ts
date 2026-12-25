import type { Express } from "express";
import type { createClient } from "redis";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { Discovery, Fixture } from "@kb/shared";
const row = z.object({
  id: z.string().regex(/^[\w-]{1,100}$/),
  name: z.string(),
  teams: z.array(z.string()).min(2),
  venue: z.string().nullish(),
  matchType: z.string().nullish(),
  status: z.string(),
  dateTimeGMT: z.string(),
  teamInfo: z
    .array(z.object({ name: z.string(), shortname: z.string().nullish() }))
    .nullish(),
  series: z.string().nullish(),
  seriesName: z.string().nullish(),
  matchStarted: z.boolean().nullish(),
  matchEnded: z.boolean().nullish(),
  matchWinner: z.string().nullish(),
  score: z
    .array(
      z.object({
        inning: z.string(),
        r: z.number().int().nonnegative(),
        w: z.number().int().nonnegative().nullish(),
        o: z.union([z.string(), z.number()]).nullish(),
      }),
    )
    .nullish(),
});
function normalize(m: z.infer<typeof row>): Fixture {
  const utc = m.dateTimeGMT;
  const start = new Date(
    /Z$|[+-]\d\d:\d\d$/.test(utc) ? utc : utc + "Z",
  ).toISOString();
  const phase =
    m.matchEnded ||
    m.matchWinner ||
    /won by|abandoned|no result|drawn|tied/i.test(m.status)
      ? "Completed"
      : m.matchStarted === false || /not started|scheduled/i.test(m.status)
        ? "Upcoming"
        : m.matchStarted || m.score?.length
          ? "Live"
          : "Unknown";
  return {
    id: m.id,
    name: m.name,
    teams: m.teams.map((name) => ({
      name,
      code: m.teamInfo?.find((t) => t.name === name)?.shortname ?? null,
    })),
    competition: m.seriesName ?? m.series ?? null,
    start,
    phase,
    format: m.matchType?.toUpperCase() ?? null,
    venue: m.venue ?? null,
    status: m.status,
    scores: (m.score ?? []).map((s) => ({
      inning: s.inning,
      r: s.r,
      w: s.w ?? null,
      o: s.o == null ? null : String(s.o),
    })),
  };
}
export type Settings = {
  CRICKET_API_KEY?: string;
  CRICKET_REFRESH_INTERVAL_SECONDS: number;
  CRICKET_DAILY_REQUEST_BUDGET: number;
};
type Cache = ReturnType<typeof createClient>;
export interface CricketDataProvider {
  get: (id?: string) => Promise<Discovery>;
}
class Quota extends Error {}
export function cricketData(
  redis: Cache,
  config: Settings,
  transport = fetch,
  namespace = "kb:cric:v1",
): CricketDataProvider {
  const budget = config.CRICKET_DAILY_REQUEST_BUDGET;
  const key = config.CRICKET_API_KEY;
  const pages = Math.min(2, budget);
  const refresh = Math.max(
    config.CRICKET_REFRESH_INTERVAL_SECONDS,
    Math.ceil((86400 * pages) / Math.max(1, Math.floor(budget * 0.8))),
  );
  async function request(endpoint: string, id?: string) {
    const day = namespace + ":day:" + new Date().toISOString().slice(0, 10);
    const granted = await redis.eval(
      "local n=tonumber(redis.call('get',KEYS[1]) or '0'); if n>=tonumber(ARGV[1]) then return 0 end; redis.call('incr',KEYS[1]);redis.call('expire',KEYS[1],172800);return 1",
      { keys: [day], arguments: [String(budget)] },
    );
    if (!granted) throw new Quota();
    const url = new URL("https://api.cricapi.com/v1/" + endpoint);
    url.searchParams.set("apikey", key!);
    url.searchParams.set("offset", "0");
    if (id) url.searchParams.set("id", id);
    const response = await transport(url, {
      signal: AbortSignal.timeout(4500),
      redirect: "error",
    });
    if (response.status === 429) throw new Quota();
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.status !== "success") {
      if (/quota|limit|hits|credits/i.test(String(data.reason ?? data.message)))
        throw new Quota();
      throw Error();
    }
    const list = id ? [row.parse(data.data)] : z.array(row).parse(data.data);
    if (id && list[0].id !== id) throw Error();
    const fixtures = list.map(normalize);
    if (JSON.stringify(fixtures).includes(key!))
      throw Error("Invalid provider response");
    return fixtures;
  }
  const empty: Discovery = {
    matches: [],
    source: "unavailable",
    issue: "unavailable",
    updatedAt: null,
  };
  async function get(id?: string): Promise<Discovery> {
    if (!key) return { ...empty, issue: "disabled" };
    if (!redis.isReady) return empty;
    const cache = namespace + (id ? ":match:" + id : ":list");
    const token = randomUUID(),
      lock = cache + ":lock";
    let saved: Discovery | undefined;
    try {
      const parsed = await redis.get(cache);
      if (parsed) {
        saved = JSON.parse(parsed) as Discovery;
        if (Date.now() - Date.parse(saved.updatedAt!) < refresh * 1000)
          return { ...saved, source: "cached" };
      }
      const fallback = (issue: Discovery["issue"]): Discovery =>
        saved ? { ...saved, source: "stale", issue } : { ...empty, issue };
      const cooldown = await redis.get(cache + ":cool");
      if (cooldown)
        return fallback(cooldown === "quota" ? "quota" : "unavailable");
      if (!(await redis.set(lock, token, { NX: true, EX: 20 }))) {
        if (saved) return fallback(null);
        for (let i = 0; i < 24; i++) {
          await sleep(200);
          const current = await redis.get(cache);
          if (current) return { ...JSON.parse(current), source: "cached" };
          if (await redis.get(cache + ":cool")) break;
        }
        return fallback("unavailable");
      }
      try {
        // Another instance may have populated the cache between our GET and SET NX.
        const latest = await redis.get(cache);
        if (latest && latest !== parsed)
          return { ...JSON.parse(latest), source: "cached" };
        const results = await Promise.allSettled(
          id
            ? [request("match_info", id)]
            : ["currentMatches", "matches"]
                .slice(0, pages)
                .map((endpoint) => request(endpoint)),
        );
        const failed = results.filter((r) => r.status === "rejected");
        const issue = failed.some((r) => r.reason instanceof Quota)
          ? "quota"
          : failed.length
            ? "unavailable"
            : null;
        if (failed.length === results.length || (failed.length && saved)) {
          await redis.set(cache + ":cool", issue!, {
            EX: issue === "quota" ? 1200 : 120,
          });
          return fallback(issue);
        }
        const unique = new Map<string, Fixture>();
        for (const r of results.reverse())
          if (r.status === "fulfilled")
            for (const m of r.value) unique.set(m.id, m);
        const output: Discovery = {
          matches: [...unique.values()],
          source: "network",
          updatedAt: new Date().toISOString(),
          issue,
        };
        await redis.set(cache, JSON.stringify(output), {
          EX: Math.max(172800, refresh * 2),
        });
        return output;
      } finally {
        await redis.eval(
          "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end",
          { keys: [lock], arguments: [token] },
        );
      }
    } catch {
      return saved
        ? { ...saved, source: "stale", issue: "unavailable" }
        : empty;
    }
  }
  return { get };
}
export function registerDiscovery(
  app: Express,
  provider?: CricketDataProvider,
) {
  const fallback: Discovery = {
    matches: [],
    updatedAt: null,
    source: "unavailable",
    issue: "disabled",
  };
  app.get("/api/discovery/matches", async (_, res) =>
    res.json((await provider?.get()) ?? fallback),
  );
  app.get("/api/discovery/matches/:id", async (req, res) => {
    const id = req.params.id;
    if (!/^[\w-]{1,100}$/.test(id) || id === "demo")
      return res.status(400).json({ error: "Invalid external id" });
    const list = (await provider?.get()) ?? fallback;
    const cached = list.matches.find((m) => m.id === id);
    if (!cached)
      return list.issue
        ? res.json({ ...list, matches: [] })
        : res.status(404).json({ error: "Not in current directory" });
    const detail = await provider!.get(id);
    res.json(
      detail.matches.length
        ? detail
        : { ...list, matches: [cached], issue: detail.issue },
    );
  });
}

import { runInNewContext } from "node:vm";
import { parse } from "yaml";
import { readFileSync, globSync, accessSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { argv, env } from "node:process";
import { strict as assert } from "node:assert";
import SwaggerParser from "@apidevtools/swagger-parser";
import Ajv from "ajv";
import { JSDOM } from "jsdom";
const api = await SwaggerParser.validate("docs/api/openapi.yaml");
const ajv = new Ajv({ strict: false, validateFormats: false });
const sample = JSON.parse(readFileSync("docs/evaluation/sample.json", "utf8"));
const boundary = JSON.parse(
  readFileSync("docs/evaluation/rotation.json", "utf8"),
);
assert.equal(sample.since + 1, sample.scorecard.lastSeq);
assert.deepEqual(sample.scorecard.score, sample.replay.balls[0].score);
assert.equal(boundary.balls[0].seq + 1, boundary.balls[1].seq);
assert.notEqual(boundary.balls[0].gameId, boundary.balls[1].gameId);
let checked = 0,
  links = 0,
  diagrams = 0,
  manifestFiles = 0;
const origin = "http://localhost:" + (env.PORT || 4000);
let latestGame;
for (const [path, route] of Object.entries(api.paths)) {
  const validators = {};
  for (const [code, r] of Object.entries(route.get.responses)) {
    const { schema, example } = r.content["application/json"];
    const validate = ajv.compile(schema);
    assert(validate(example), path + code + ajv.errorsText(validate.errors));
    validators[code] = validate;
  }
  if (path.endsWith("/scorecard")) assert(validators[200](sample.scorecard));
  if (path.endsWith("/balls")) {
    assert(validators[200](sample.replay));
    assert(validators[200]({ balls: boundary.balls }));
  }
  if (path.endsWith("/games"))
    assert(validators[200]({ games: boundary.games }));
  if (argv.includes("--live")) {
    async function check(url, status) {
      const res = await globalThis.fetch(url);
      assert.equal(res.status, status, url);
      const valid = validators[status];
      const data = await res.json();
      assert(valid(data), url + ajv.errorsText(valid.errors));
      if (path === "/api/history" && status === 200) latestGame = data.games[0];
      if (path.endsWith("/centre") && status === 200 && data.gameId) {
        assert.equal(data.recent.at(-1).seq, data.lastSeq);
        assert.equal(data.recent.length, Math.min(48, data.deliveries));
        assert(
          data.recent.every(
            (f, i) =>
              f.seq === data.lastSeq - data.recent.length + i + 1 &&
              f.gameId === data.gameId,
          ),
        );
        assert(!("seed" in data));
      }
      if (path.endsWith("/history/{gameId}") && status === 200) {
        assert.equal(data.id, latestGame.id);
        assert.deepEqual(data.result, latestGame.result);
        assert.deepEqual(
          data.innings.map(({ teamId, runs, wickets, legalBalls }) => ({
            teamId,
            runs,
            wickets,
            legalBalls,
          })),
          latestGame.innings,
        );
      }
      checked++;
    }
    if (path.endsWith("/discovery/matches/{id}")) {
      await check(origin + "/api/discovery/matches/demo", 400);
      continue;
    }
    if (path.endsWith("/history/{gameId}")) {
      await check(origin + "/api/history/missing", 404);
      if (latestGame)
        await check(
          origin + "/api/history/" + encodeURIComponent(latestGame.id),
          200,
        );
      continue;
    }
    const endpoint = origin + path.replace("{matchId}", "demo");
    await check(endpoint, 200);
    if (path.includes("{matchId}"))
      await check(endpoint.replace("/demo", "/missing"), 404);
    if (path.endsWith("/balls")) await check(endpoint + "?since=-1", 400);
    if (path === "/api/history") await check(endpoint + "?before=-1", 400);
  }
}
globalThis.window = new JSDOM("<html></html>").window;
globalThis.document = globalThis.window.document;
const { default: mermaid } = await import("mermaid");
mermaid.initialize({ startOnLoad: false });
for (const path of globSync([
  "docs/**/*.md",
  "AGENTS.md",
  "README.md",
  "EVALUATION.md",
])) {
  const text = readFileSync(path, "utf8");
  for (const [, link] of text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    if (link.startsWith("http")) continue;
    assert(!link.startsWith("/"), link);
    accessSync(resolve(dirname(path), link.split("#")[0]));
    links++;
  }
  for (const [, diagram] of text.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
    await mermaid.parse(diagram);
    diagrams++;
  }
}
const manifest = JSON.parse(
  readFileSync("docs/evaluation/manifest.json", "utf8"),
);
assert(Array.isArray(manifest.requirements) && manifest.requirements.length);
for (const entry of manifest.requirements) {
  for (const field of [
    "requirementId",
    "description",
    "status",
    "verificationCommand",
    "limitations",
  ])
    assert.equal(typeof entry[field], "string", field);
  for (const list of ["implementationFiles", "testFiles", "evidenceFiles"]) {
    assert(Array.isArray(entry[list]), entry.requirementId + "." + list);
    for (const file of entry[list]) {
      accessSync(resolve(file));
      manifestFiles++;
    }
  }
}
for (const infra of ["deployment/aws/nginx.conf", "deployment/aws/spa.js"])
  accessSync(resolve(infra));
// Exercise the exact CloudFront viewer-request function with local request data.
const rewrite = runInNewContext(
  readFileSync("deployment/aws/spa.js", "utf8") + "\nhandler",
);
for (const uri of [
  "/",
  "/matches/demo",
  "/history",
  "/history/g-1",
  "/matches/external/ext-1",
  "/history/g-1/",
]) {
  assert.equal(rewrite({ request: { uri } }).uri, "/index.html", uri);
}
for (const uri of [
  "/api/unknown",
  "/api/history",
  "/ws",
  "/assets/missing.js",
  "/preview",
  "/history/g-1/other",
]) {
  assert.equal(rewrite({ request: { uri } }).uri, uri, uri);
}
// A saved benchmark must agree with its window, participant count and reported gate.
const verification = JSON.parse(
  readFileSync("docs/testing/verification.json", "utf8"),
);
const rerun = JSON.parse(
  readFileSync("docs/testing/workspace-rerun.json", "utf8"),
);
for (const run of ["ws", "load", "multi-instance"]) {
  const original = JSON.parse(
    readFileSync("docs/testing/" + run + "-results.json", "utf8"),
  );
  for (const rows of [
    original,
    rerun[run],
    ...(run === "multi-instance" ? [] : [verification[run]]),
  ]) {
    assert.deepEqual(
      rows.map((r) => [r.clients, r.instances]),
      run === "ws"
        ? [[1, 1]]
        : run === "load"
          ? [
              [1, 1],
              [10, 1],
              [50, 1],
              [100, 1],
              [50, 2],
            ]
          : [[50, 2]],
    );
    for (const r of rows) {
      assert.equal(r.end - r.startExclusive, run === "ws" ? 8 : 100);
      assert.equal(r.expected, r.clients * (r.end - r.startExclusive));
      assert.equal(r.actual, r.expected);
      assert.deepEqual(r.missingByClient, Array(r.clients).fill(0));
      assert.deepEqual(
        [r.connectionFailures, r.duplicates, r.outOfOrder],
        [0, 0, 0],
      );
      assert(
        0 <= r.p50 &&
          r.p50 <= r.p95 &&
          r.p95 <= r.p99 &&
          r.p99 <= r.max &&
          r.max < 1000,
      );
    }
  }
}
for (const [recovery] of [
  rerun.recovery,
  verification.recovery,
  JSON.parse(readFileSync("docs/testing/recovery-results.json", "utf8")),
]) {
  assert(
    recovery.target > recovery.cursor &&
      recovery.ordered > recovery.target - recovery.cursor,
  );
  assert(
    recovery.redisDown[1] > recovery.redisDown[0] &&
      recovery.restartCursor >= recovery.redisDown[1],
  );
  assert(recovery.outboxDrained && recovery.slowDisconnected);
}
const compose = parse(readFileSync("docker-compose.yml", "utf8"));
for (const service of ["postgres", "redis"]) {
  const spec = compose.services[service];
  assert.ok(spec.healthcheck.test.length && spec.volumes.length);
}
const workflow = parse(readFileSync(".github/workflows/check.yml", "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
for (const { run } of workflow.jobs.verify.steps) {
  for (const [, command] of (run ?? "").matchAll(/pnpm ([\w:-]+)/g)) {
    assert(
      ["install", "exec"].includes(command) ||
        Object.hasOwn(pkg.scripts, command),
      command,
    );
  }
}
globalThis.console.log({
  paths: Object.keys(api.paths).length,
  checked,
  links,
  diagrams,
  manifestFiles,
});

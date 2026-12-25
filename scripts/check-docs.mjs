import { parse } from "yaml";
import { readFileSync, globSync, accessSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { argv } from "node:process";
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
      assert(valid(await res.json()), url + ajv.errorsText(valid.errors));
      checked++;
    }
    if (path.endsWith("/discovery/matches/{id}")) {
      await check("http://localhost:4000/api/discovery/matches/demo", 400);
      continue;
    }
    if (path.endsWith("/history/{gameId}")) {
      await check("http://localhost:4000/api/history/missing", 404);
      continue;
    }
    const endpoint =
      "http://localhost:4000" + path.replace("{matchId}", "demo");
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
for (const infra of ["infra/aws/nginx.conf", "infra/aws/spa.js"])
  accessSync(resolve(infra));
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

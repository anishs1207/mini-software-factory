import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const directory = path.dirname(fileURLToPath(import.meta.url));
const loadRootDependency = createRequire(
  path.join(directory, "..", "..", "..", "package.json"),
);
const ts = loadRootDependency("typescript");
const source = fs.readFileSync(
  path.join(directory, "..", "lib", "factory.ts"),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const { demoSnapshot, metrics } = await import(
  `data:text/javascript,${encodeURIComponent(compiled)}`
);
async function loadPureModule(name) {
  const source = fs.readFileSync(
    path.join(directory, "..", "lib", name),
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(`data:text/javascript,${encodeURIComponent(js)}`);
}
const { summarizeGates, demoEvidence } = await loadPureModule("gates.ts");
const { operationalSignals, activitySeries } =
  await loadPureModule("operations.ts");

test("simulation is explicitly labeled and has linked PR gate states", () => {
  const snapshot = demoSnapshot();
  assert.equal(snapshot.mode, "simulation");
  assert.deepEqual(snapshot.sources, {
    campaign: true,
    github: true,
    activity: true,
    manager: true,
  });
  assert.equal(
    snapshot.issues.find((issue) => issue.stage === "merge-ready").checks,
    "passing",
  );
  assert.ok(snapshot.issues.every((issue) => issue.url.includes("/issues/")));
});

test("metrics keep unknown usage separate and count attention stages", () => {
  const result = metrics(demoSnapshot());
  assert.equal(result.open, 6);
  assert.equal(result.mergeReady, 1);
  assert.equal(result.unknownRuns, 1);
  assert.equal(result.failedRuns, 1);
  assert.equal(result.repeatRuns, 1);
  assert.equal(result.measuredTokens, 66850);
});

test("gate evidence requires the trusted actor and the current PR head", () => {
  const head = "a".repeat(40);
  const old = "b".repeat(40);
  const comments = [
    {
      body: `REVIEW: APPROVED\nHead: ${old}`,
      author: { login: "owner" },
      createdAt: "2026-01-01T00:00:00Z",
    },
    {
      body: `REVIEW: APPROVED\nHead: ${head}`,
      author: { login: "stranger" },
      createdAt: "2026-01-03T00:00:00Z",
    },
    {
      body: `TEST: PASSED\nHead: ${head}`,
      author: { login: "owner" },
      createdAt: "2026-01-02T00:00:00Z",
    },
  ];
  const gates = summarizeGates({
    head,
    actor: "owner",
    comments,
    checks: [
      {
        name: "verify",
        status: "completed",
        conclusion: "success",
        app: { slug: "github-actions" },
      },
    ],
    statuses: [{ context: "factory-gates", state: "success" }],
  });
  assert.equal(gates.ci, "pass");
  assert.equal(gates.review.state, "stale");
  assert.equal(gates.test.state, "pass");
  assert.equal(gates.factoryGate, "pass");
  assert.equal(
    summarizeGates({
      head,
      actor: "owner",
      comments: [],
      checks: [],
      statuses: [],
    }).ci,
    "missing",
  );
  assert.equal(
    demoEvidence(demoSnapshot().issues.find((issue) => issue.number === 14))
      .gates.factoryGate,
    "pass",
  );
  assert.equal(
    demoEvidence(demoSnapshot().issues.find((issue) => issue.number === 15))
      .blockedBy[0].number,
    12,
  );
});

test("operations signals use observed stages, failing CI, and issue age", () => {
  const now = Date.parse("2026-01-04T12:00:00Z");
  const snapshot = demoSnapshot();
  const target = snapshot.issues.find((issue) => issue.number === 12);
  target.checks = "failing";
  target.updatedAt = "2026-01-03T10:00:00Z";
  const signals = operationalSignals(snapshot, now);
  assert.ok(signals.some((signal) => signal.id === "ci-12"));
  assert.ok(signals.some((signal) => signal.id === "stale-12"));
  assert.ok(signals.some((signal) => signal.id === "merge-14"));
  assert.ok(!signals.some((signal) => signal.issueNumber === 18));
  snapshot.sources.github = false;
  assert.deepEqual(operationalSignals(snapshot, now), []);
});

test("activity trend keeps unknown tokens and failed turns separate", () => {
  const now = Date.parse("2026-01-04T12:00:00Z");
  const runs = [
    { finishedAt: "2026-01-03T10:00:00Z", exitCode: 0, tokens: 100 },
    { finishedAt: "2026-01-03T11:00:00Z", exitCode: 1, tokens: null },
    { finishedAt: "2026-01-01T10:00:00Z", exitCode: 0, tokens: 50 },
  ];
  const series = activitySeries(runs, 2, now);
  assert.equal(series.length, 2);
  assert.deepEqual(series[0], {
    date: "2026-01-03",
    runs: 2,
    failed: 1,
    measuredTokens: 100,
    unknownRuns: 1,
  });
  assert.equal(series[1].runs, 0);
});

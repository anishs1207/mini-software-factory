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

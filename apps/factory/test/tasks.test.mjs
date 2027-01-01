import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";

const loadRootDependency = createRequire(
  new URL("../../../package.json", import.meta.url),
);
const ts = loadRootDependency("typescript");

async function compile(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
}

const tasksUrl = `data:text/javascript,${encodeURIComponent(await compile("../lib/tasks.ts"))}`;
const { demoRegistry, parseRegistry, summarize, statuses, groupFor } =
  await import(tasksUrl);
const registrySource = (await compile("../lib/registry.ts")).replace(
  '"./tasks"',
  JSON.stringify(tasksUrl),
);
const { readRegistry } = await import(
  `data:text/javascript,${encodeURIComponent(registrySource)}`
);

test("every manager lifecycle state is mapped and empty approval is unknown", () => {
  assert.deepEqual(statuses.map(groupFor), [
    "Queued",
    "Queued",
    "Building",
    "Building",
    "Verification",
    "Verification",
    "Approved",
    "Building",
    "Building",
    "Verification",
    "Blocked",
  ]);
  assert.equal(summarize([]).firstPass, null);
  assert.equal(summarize([]).active, 0);
});

test("metrics include revisions, separate attention, and use approved tasks for first pass", () => {
  const { tasks } = parseRegistry(demoRegistry());
  const result = summarize(tasks);
  assert.equal(result.active, 3);
  assert.equal(result.counts.Approved, 3);
  assert.equal(result.firstPass, 67);
  assert.equal(result.retries, 4);
  assert.deepEqual(
    result.attention.map((task) => task.status),
    ["CHANGES_REQUESTED", "BLOCKED"],
  );
});

test("registry rejects duplicate tasks, bad statuses, timestamps, attempts and capacity", () => {
  const invalid = [
    (registry) => registry.tasks.push(registry.tasks[0]),
    (registry) => {
      registry.tasks[0].status = "DONE";
    },
    (registry) => {
      registry.tasks[0].attempts = 4;
    },
    (registry) => {
      registry.tasks[0].attempts = -1;
    },
    (registry) => {
      registry.tasks[0].updatedAt = "yesterday";
    },
    (registry) => {
      registry.tasks[0].createdAt = "2099-01-01T00:00:00Z";
    },
    (registry) => {
      registry.tasks[0].findings = "not an array";
    },
    (registry) => {
      registry.concurrencyLimit = 0;
    },
  ];
  for (const mutate of invalid) {
    const registry = demoRegistry();
    mutate(registry);
    assert.throws(() => parseRegistry(registry));
  }
});

test("PR links accept GitHub pull requests and reject unsafe or misleading URLs", () => {
  const registry = demoRegistry();
  for (const url of [
    "javascript:alert(1)",
    "https://github.com.evil.test/a/b/pull/1",
    "https://github.com/a/b/issues/1",
    "https://github.com/a/b/pull/1?redirect=bad",
  ]) {
    registry.tasks[0].prUrl = url;
    assert.throws(() => parseRegistry(registry));
  }
  registry.tasks[0].prUrl = "https://github.com/owner/product/pull/42";
  assert.equal(parseRegistry(registry).tasks[0].prUrl, registry.tasks[0].prUrl);
});

test("missing, valid and corrupt persistent registries have distinct outcomes", async () => {
  const originalDirectory = process.cwd();
  const directory = await mkdtemp(
    path.join(tmpdir(), "factory-registry-test-"),
  );
  try {
    process.chdir(directory);
    const missing = await readRegistry();
    assert.equal(missing.registry, null);
    assert.equal(missing.error, null);
    await mkdir("data");
    const registry = demoRegistry();
    await writeFile("data/tasks.json", JSON.stringify(registry));
    assert.deepEqual((await readRegistry()).registry, registry);
    await writeFile("data/tasks.json", "{partial json");
    const corrupt = await readRegistry();
    assert.equal(corrupt.registry, null);
    assert.match(corrupt.error, /Could not read/);
  } finally {
    process.chdir(originalDirectory);
    await rm(directory, { recursive: true, force: true });
  }
});

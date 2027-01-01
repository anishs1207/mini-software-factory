import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { initializeRegistry, updateTask } from "../lib/store.mjs";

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
const { parseRegistry, summarize, statuses, groupFor } = await import(tasksUrl);
const registrySource = (await compile("../lib/registry.ts"))
  .replace('"./tasks"', JSON.stringify(tasksUrl))
  .replace(
    '"./store.mjs"',
    JSON.stringify(new URL("../lib/store.mjs", import.meta.url).href),
  );
const { readRegistry } = await import(
  `data:text/javascript,${encodeURIComponent(registrySource)}`
);

const exampleContents = await readFile(
  new URL("../data/tasks.example.json", import.meta.url),
  "utf8",
);
function demoRegistry() {
  return JSON.parse(exampleContents);
}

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

test("older registries default to live and unknown data modes are rejected", () => {
  const registry = demoRegistry();
  delete registry.mode;
  assert.equal(parseRegistry(registry).mode, "live");
  registry.mode = "unknown";
  assert.throws(() => parseRegistry(registry));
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
    const registry = demoRegistry();
    await writeFile("data/tasks.json", JSON.stringify(registry));
    assert.deepEqual((await readRegistry()).registry, registry);
    registry.concurrencyLimit = 6;
    registry.tasks[0].status = "APPROVED";
    await writeFile("data/tasks.json", JSON.stringify(registry));
    const refreshed = await readRegistry();
    assert.equal(refreshed.registry.concurrencyLimit, 6);
    assert.equal(summarize(refreshed.registry.tasks).counts.Approved, 4);
    await writeFile("data/tasks.json", "{partial json");
    const corrupt = await readRegistry();
    assert.equal(corrupt.registry, null);
    assert.match(corrupt.error, /Could not read/);
  } finally {
    process.chdir(originalDirectory);
    await rm(directory, { recursive: true, force: true });
  }
});

test("the JSON starter initializes once and never overwrites agent edits", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "factory-init-test-"));
  try {
    await writeFile(
      path.join(directory, "tasks.example.json"),
      exampleContents,
    );
    const filename = await initializeRegistry(directory);
    assert.deepEqual(
      parseRegistry(JSON.parse(await readFile(filename, "utf8"))),
      demoRegistry(),
    );
    const live = {
      ...demoRegistry(),
      mode: "live",
      concurrencyLimit: 8,
      tasks: [],
    };
    await writeFile(filename, JSON.stringify(live));
    await initializeRegistry(directory);
    assert.deepEqual(JSON.parse(await readFile(filename, "utf8")), live);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("updates merge concurrent task changes and reject invalid patches without corrupting data", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "factory-update-test-"));
  try {
    const registry = { ...demoRegistry(), mode: "live" };
    const filename = path.join(directory, "tasks.json");
    await writeFile(filename, JSON.stringify(registry));
    await Promise.all([
      updateTask(directory, "TASK-014", {
        status: "VERIFYING",
        verifier: "fresh-reviewer-1",
      }),
      updateTask(directory, "TASK-013", {
        status: "APPROVED",
        result: "All criteria verified.",
      }),
    ]);
    const result = parseRegistry(JSON.parse(await readFile(filename, "utf8")));
    assert.equal(result.tasks.length, registry.tasks.length);
    assert.equal(
      result.tasks.find((task) => task.id === "TASK-014").status,
      "VERIFYING",
    );
    assert.equal(
      result.tasks.find((task) => task.id === "TASK-013").status,
      "APPROVED",
    );
    assert.equal(summarize(result.tasks).counts.Approved, 4);
    const before = await readFile(filename, "utf8");
    await assert.rejects(updateTask(directory, "TASK-014", { attempts: 10 }));
    await assert.rejects(updateTask(directory, "TASK-014", { id: "TASK-013" }));
    assert.equal(await readFile(filename, "utf8"), before);
    await accessAbsent(path.join(directory, ".tasks.lock"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

async function accessAbsent(filename) {
  await assert.rejects(readFile(filename), (error) => error.code === "ENOENT");
}

test("the first real task replaces sample tasks instead of mixing demo and live metrics", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "factory-live-test-"));
  try {
    await writeFile(
      path.join(directory, "tasks.example.json"),
      exampleContents,
    );
    const task = {
      ...demoRegistry().tasks[0],
      status: "SPEC_RECEIVED",
      attempts: 0,
      builder: null,
      verifier: null,
      branch: null,
      workspace: null,
    };
    const registry = await updateTask(directory, "REAL-001", {
      ...task,
      id: "REAL-001",
    });
    assert.equal(registry.mode, "live");
    assert.equal(registry.tasks.length, 1);
    assert.equal(registry.tasks[0].id, "REAL-001");
    assert.equal(summarize(registry.tasks).active, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

# Factory dashboard

A simple operator dashboard for the task lifecycle in [manager.md](manager.md).
Shows task stages, capacity, approvals, retries, blocked work, PR links, and
independent verification findings. Includes task search, stage filters, detail
views, JSON-backed demo data, and automatic refresh every 15 seconds.

From the repository root, after installing the workspace dependencies:

```sh
npm run dev --workspace apps/factory
```

Open <http://localhost:3000>. The app binds to localhost by default.

`apps/factory/data/tasks.json` is the single source of truth. On first use, the
app copies `data/tasks.example.json` into this editable runtime file, so sample
tasks are visible immediately and labeled **Demo workspace**. Existing data is
never overwritten. No task data is hardcoded in the dashboard.

Agents update that JSON directly; all metric cards derive from its records, with
no rebuild or restart. For concurrent agents, use the updater to merge changes
under a lock and replace the file atomically:

```sh
npm run data:init --workspace apps/factory
npm run data:update --workspace apps/factory -- TASK-001 /absolute/path/to/task-patch.json
```

The first real task submitted through the updater replaces the demo tasks and
sets `mode` to `live`. The runtime JSON is ignored by Git; only the starter is
versioned. See [monitoring.md](monitoring.md) for the schema, update instructions,
and metric definitions. No agent execution backend is connected automatically.

Checks, from the repository root:

```sh
npm test --workspace apps/factory
npm run lint --workspace apps/factory
npm run check-types --workspace apps/factory
npm run build --workspace apps/factory
```

Use the repository's required Node.js 26.14 or newer for normal development.

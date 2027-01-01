# Factory dashboard

A simple operator dashboard for the task lifecycle in [manager.md](manager.md).
Shows task stages, capacity, approvals, retries, blocked work, PR links, and
independent verification findings. Includes task search, stage filters, detail
views, a labeled demo, and automatic refresh every 15 seconds.

From the repository root, after installing the workspace dependencies:

```sh
npm run dev --workspace apps/factory
```

Open <http://localhost:3000>. The app binds to localhost by default.

The dashboard initially shows an empty state. Choose **View demo** to explore
the interface, or have the manager write its persistent registry to
`apps/factory/data/tasks.json`. See [monitoring.md](monitoring.md) for the full
schema, update instructions, and metric definitions. No agent execution backend
is connected automatically.

Checks, from the repository root:

```sh
npm test --workspace apps/factory
npm run lint --workspace apps/factory
npm run check-types --workspace apps/factory
npm run build --workspace apps/factory
```

Use the repository's required Node.js 26.14 or newer for normal development.

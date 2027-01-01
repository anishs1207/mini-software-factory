# Factory monitoring

The dashboard follows the task lifecycle in `manager.md`. It is a read-only view;
the manager remains responsible for starting agents, recording actual results,
creating PRs, and arranging independent verification. This app does not spawn
agents or verify GitHub state itself.

## Connect the manager

`apps/factory/data/tasks.json` is the single source of truth for every task,
agent assignment, PR link, verification finding, capacity value, and metric.
The server reads this file on each request; the browser refreshes every 15
seconds, including demo data. Refresh checks immediately. Editing JSON requires
no source changes, rebuild, or restart.

On first use, the app copies the versioned `data/tasks.example.json` starter to
the runtime file. The starter contains sample tasks with `mode: "demo"`, clearly
labeled in the interface. Only `tasks.json` is read after initialization; the
starter never overrides it. Runtime files, temporary files, and locks are ignored
by Git. Start the app through its workspace script so its working directory is
`apps/factory`.

Initialize explicitly with `npm run data:init --workspace apps/factory` from the
repository root. You can then edit `tasks.json` directly. For real work, clear
the sample tasks and change `mode` to `live`. An existing registry without a
`mode` field is treated as live for backward compatibility.

Persist the whole registry after each major task transition. Write a temporary
file in the same directory and rename it over `tasks.json` to avoid partial
reads. Keep registry `updatedAt` current, use UTC ISO timestamps, and keep task
IDs unique. The dashboard warns when the registry is over five minutes old.
Preserve terminal tasks so aggregate metrics retain their meaning.

```json
{
  "mode": "live",
  "updatedAt": "2027-01-01T12:00:00.000Z",
  "concurrencyLimit": 4,
  "tasks": [
    {
      "id": "TASK-001",
      "title": "Add workspace authentication",
      "specification": "Allow workspace members to sign in and sign out.",
      "acceptanceCriteria": [
        "Members can sign in",
        "Invalid credentials show a useful error"
      ],
      "status": "IMPLEMENTING",
      "builder": "builder-001",
      "verifier": null,
      "workspace": "/worktrees/task-001",
      "branch": "agent/task-001",
      "prUrl": null,
      "findings": [],
      "attempts": 1,
      "createdAt": "2027-01-01T11:55:00.000Z",
      "updatedAt": "2027-01-01T12:00:00.000Z",
      "result": null
    }
  ]
}
```

## Update from agents

Use the updater when multiple agents are writing. Save the changed fields in a
JSON patch file and pass its absolute path:

```json
{
  "status": "VERIFYING",
  "verifier": "reviewer-002",
  "prUrl": "https://github.com/OWNER/PRODUCT/pull/123"
}
```

```sh
npm run data:update --workspace apps/factory -- TASK-001 /absolute/path/to/task-patch.json
```

For new tasks, include all task fields from the full example (the helper supplies
the ID, `createdAt`, and `updatedAt`). For existing tasks, only changed fields are
needed. The first real task submitted against a demo registry must be a complete
new task; the updater removes example records before entering live mode.

The updater uses `data/.tasks.lock` to serialize concurrent writers, re-reads the
latest JSON under the lock, merges just the selected task, validates the entire
registry, and atomically replaces the file. It updates both timestamps. Invalid
patches leave the existing file intact. A busy lock times out after five seconds;
retry then. After an interrupted process, confirm no writer is active before
removing a leftover lock. Direct manual edits must not overlap helper writes.

Capacity can be changed directly through `concurrencyLimit`. All counters,
percentages, pipeline counts, and attention lists are derived from the records;
there are no duplicate metric totals for agents to keep in sync.

All fields shown are required. Unassigned optional values use `null`. Attempts
range from 0 (not started) to 3 (the manager's maximum implementation attempts).
Use fresh builder/verifier identifiers after revisions, as described in
`manager.md`. Record findings from the independent verifier. Set `result` when
the manager has checked the actual outcome. A PR URL must have the form
`https://github.com/OWNER/REPO/pull/123`; only record it after checking GitHub.

Supported statuses and pipeline groups:

| Pipeline     | Lifecycle statuses                                            |
| ------------ | ------------------------------------------------------------- |
| Queued       | `SPEC_RECEIVED`, `PLANNING`                                   |
| Building     | `IMPLEMENTING`, `PR_PENDING`, `CHANGES_REQUESTED`, `REVISING` |
| Verification | `PR_CREATED`, `VERIFYING`, `PR_UPDATED`                       |
| Approved     | `APPROVED`                                                    |
| Blocked      | `BLOCKED`                                                     |

## Metric definitions

- **Active tasks:** Building + Verification tasks; a measure of work in progress,
  not a process-level measurement of running agents. Capacity is the registry's
  `concurrencyLimit`.
- **Approved:** independently approved tasks. Approval does not imply merged or
  deployed. The manager lifecycle does not contain merge/deployment states.
- **Needs attention:** `BLOCKED` and `CHANGES_REQUESTED` tasks. Requested changes
  remain part of Building because the manager should automatically start revision.
- **First-pass approval:** approved tasks with `attempts: 1` divided by all approved
  tasks. Shows a dash when there are no approved tasks.
- **Retries:** sum of `max(0, attempts - 1)` over all retained tasks.
- **Latest task updates:** each task's latest recorded state, sorted by update
  time. This is not a complete transition/event history.

The table supports search by task ID, title, builder, or verifier and filtering
by pipeline group. Select a task title or attention item to inspect the original
specification, acceptance criteria, assignments, workspace, branch, verification
findings, and final result. PR links open GitHub for human review.

An empty `tasks` array shows onboarding. Invalid registries return an error;
a failed refresh preserves the last successful snapshot and labels it. Existing
invalid files are never replaced by demo data. Demo PR URLs are intentionally
absent. Sample data lives entirely in JSON, with no separate in-memory demo.

Use this local operator dashboard via localhost or an SSH tunnel. The API returns
task specifications, findings, and workspace paths to anyone who can access the
app. It has no authentication and binds to `127.0.0.1` by default.

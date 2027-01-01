# Factory monitoring

The dashboard follows the task lifecycle in `manager.md`. It is a read-only view;
the manager remains responsible for starting agents, recording actual results,
creating PRs, and arranging independent verification. This app does not spawn
agents or verify GitHub state itself.

## Connect the manager

Write `apps/factory/data/tasks.json` using the format below. This directory is
ignored by Git. Start the app through its workspace script so that its working
directory is `apps/factory`. The server reads `data/tasks.json` on each request;
the browser refreshes every 15 seconds. The Refresh button checks immediately.

Persist the whole registry after each major task transition. Write a temporary
file in the same directory and rename it over `tasks.json` to avoid partial
reads. Keep registry `updatedAt` current, use UTC ISO timestamps, and keep task
IDs unique. The dashboard warns when the registry is over five minutes old.
Preserve terminal tasks so aggregate metrics retain their meaning.

```json
{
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

Missing registries show an empty onboarding state. Invalid registries return an
error; a failed refresh preserves the last successful snapshot and labels it.
View demo switches to example data without writing files or running agents.
Exit demo reloads the real registry. Demo PR URLs are intentionally absent.

Use this local operator dashboard via localhost or an SSH tunnel. The API returns
task specifications, findings, and workspace paths to anyone who can access the
app. It has no authentication and binds to `127.0.0.1` by default.

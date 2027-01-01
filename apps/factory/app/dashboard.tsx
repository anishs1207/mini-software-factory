"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  demoRegistry,
  groupFor,
  groups,
  labels,
  summarize,
  type Group,
  type Snapshot,
  type Task,
} from "../lib/tasks";

function age(timestamp: string, now: number) {
  const minutes = Math.max(
    0,
    Math.floor((now - Date.parse(timestamp)) / 60000),
  );
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

function Badge({ task }: { task: Task }) {
  return (
    <span
      className={`badge tone-${groupFor(task.status).toLowerCase()} ${task.status === "CHANGES_REQUESTED" ? "tone-warning" : ""}`}
    >
      <span className="dot" />
      {labels[task.status]}
    </span>
  );
}

export default function Dashboard({
  initialSnapshot,
}: {
  initialSnapshot: Snapshot;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [demo, setDemo] = useState(false);
  const [example, setExample] = useState<ReturnType<
    typeof demoRegistry
  > | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Group | "All">("All");
  const [selected, setSelected] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.parse(initialSnapshot.checkedAt));
  const controller = useRef<AbortController | null>(null);
  const details = useRef<HTMLElement | null>(null);

  const refresh = useCallback(async () => {
    if (controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setRefreshing(true);
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      const response = await fetch("/api/tasks", {
        cache: "no-store",
        signal: request.signal,
      });
      if (!response.ok) throw new Error("Registry unavailable");
      const next: Snapshot = await response.json();
      setSnapshot(next);
    } catch {
      setSnapshot((previous) => ({
        ...previous,
        error:
          "Refresh failed. Showing the last available snapshot; check the registry and retry.",
      }));
    } finally {
      clearTimeout(timeout);
      controller.current = null;
      setRefreshing(false);
      setNow(Date.now());
    }
  }, []);

  useEffect(() => {
    if (demo) return;
    const interval = setInterval(() => void refresh(), 15000);
    return () => clearInterval(interval);
  }, [demo, refresh]);

  useEffect(() => () => controller.current?.abort(), []);

  function openTask(id: string) {
    setSelected(id);
    requestAnimationFrame(() => {
      details.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      details.current?.focus({ preventScroll: true });
    });
  }

  function toggleDemo() {
    if (!demo) setExample(demoRegistry());
    setDemo(!demo);
    setSelected(null);
    setFilter("All");
    setQuery("");
    setNow(Date.now());
    if (demo) void refresh();
  }

  const registry = demo ? example : snapshot.registry;
  const tasks = registry?.tasks ?? [];
  const metrics = summarize(tasks);
  const visible = tasks.filter(
    (task) =>
      (filter === "All" || groupFor(task.status) === filter) &&
      `${task.id} ${task.title} ${task.builder ?? ""} ${task.verifier ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const selectedTask = tasks.find((task) => task.id === selected);
  const recent = [...tasks]
    .sort(
      (first, second) =>
        Date.parse(second.updatedAt) - Date.parse(first.updatedAt),
    )
    .slice(0, 4);
  const stale = registry && now - Date.parse(registry.updatedAt) > 300000;

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#overview">
          <span className="brand-mark">
            f<span>·</span>
          </span>
          factory<span className="brand-label">CONTROL</span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav aria-label="Dashboard sections">
          <a className="nav-link current" href="#overview">
            <span aria-hidden="true">▦</span>Overview
          </a>
          <a className="nav-link" href="#tasks">
            <span aria-hidden="true">≡</span>Task registry
            <span className="nav-count">{tasks.length}</span>
          </a>
          <a className="nav-link" href="#attention">
            <span aria-hidden="true">◎</span>Needs attention
            <span className="nav-count">{metrics.attention.length}</span>
          </a>
        </nav>
        <div className="sidebar-note">
          <span className="tiny-label">THE WORKFLOW</span>
          <p>
            You set the direction.
            <br />
            Agents build and verify.
            <br />
            You review and merge.
          </p>
          <span className="note-line" />
          Independent verification,
          <br />
          every implementation.
        </div>
        <div className="sidebar-footer">
          <span className="avatar">OP</span>
          <div>
            Factory operator<small>Human in the loop</small>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <span>
            Workspace <span className="slash">/</span> <strong>Overview</strong>
          </span>
          <span className="topbar-tag">SOFTWARE FACTORY</span>
        </header>
        <main id="overview">
          <div className="page-heading">
            <div>
              <div className="eyebrow">YOUR FACTORY, AT A GLANCE</div>
              <h1>
                Overview<span>.</span>
              </h1>
              <p>
                A clear view of what’s moving, what’s ready, and what needs you.
              </p>
            </div>
            <div className="heading-actions">
              <button className="button" onClick={toggleDemo}>
                {demo ? "Exit demo" : "View demo"}
              </button>
              <button
                className="button primary"
                onClick={() => void refresh()}
                disabled={refreshing || demo}
              >
                <span aria-hidden="true">↻</span>{" "}
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          </div>

          <div className={`source-bar ${demo ? "demo" : ""}`} role="status">
            <span>
              <span className="dot" />
              <strong>
                {demo
                  ? "Demo workspace"
                  : snapshot.error
                    ? "Connection needs attention"
                    : registry
                      ? "Registry connected"
                      : "Waiting for your first task"}
              </strong>
              <span className="source-description">
                {demo
                  ? "Example data only · no agents are running"
                  : registry
                    ? `Registry updated ${age(registry.updatedAt, now)}`
                    : "Connect the manager’s task registry to get started"}
              </span>
            </span>
            <span className="source-meta">
              {demo ? "PREVIEW" : "AUTO-REFRESH · 15s"}
            </span>
          </div>
          {!demo && snapshot.error && (
            <div className="notice error" role="alert">
              {snapshot.error}
            </div>
          )}
          {!demo && stale && (
            <div className="notice">
              The manager has not updated the registry in over 5 minutes. Task
              statuses may be out of date.
            </div>
          )}

          <section className="metric-grid" aria-label="Factory metrics">
            <article className="metric">
              <span className="metric-label">
                Active tasks <span aria-hidden="true">↗</span>
              </span>
              <strong>{metrics.active.toString().padStart(2, "0")}</strong>
              <span className="metric-footer">
                <span className="dot blue" />
                {registry
                  ? `${metrics.active} of ${registry.concurrencyLimit} task slots in use`
                  : "Capacity not configured"}
              </span>
            </article>
            <article className="metric">
              <span className="metric-label">
                Approved <span aria-hidden="true">✓</span>
              </span>
              <strong>
                {metrics.counts.Approved.toString().padStart(2, "0")}
              </strong>
              <span className="metric-footer">
                Verified · awaiting human merge
              </span>
            </article>
            <article className="metric">
              <span className="metric-label">
                Needs attention <span aria-hidden="true">!</span>
              </span>
              <strong className={metrics.attention.length ? "amber-text" : ""}>
                {metrics.attention.length.toString().padStart(2, "0")}
              </strong>
              <span className="metric-footer">
                {metrics.counts.Blocked} blocked ·{" "}
                {metrics.attention.length - metrics.counts.Blocked} requesting
                changes
              </span>
            </article>
            <article className="metric">
              <span className="metric-label">
                First-pass approval <span aria-hidden="true">◎</span>
              </span>
              <strong>
                {metrics.firstPass === null ? "—" : `${metrics.firstPass}%`}
              </strong>
              <span className="metric-footer">
                Approved on attempt one · {metrics.retries} retries total
              </span>
            </article>
          </section>

          <section className="pipeline panel" aria-labelledby="pipeline-title">
            <div className="section-heading">
              <div>
                <h2 id="pipeline-title">Task pipeline</h2>
                <p>From specification to independent approval.</p>
              </div>
              <span className="muted small">{tasks.length} total tasks</span>
            </div>
            <div className="pipeline-stages">
              {groups.map((group, index) => (
                <button
                  key={group}
                  className={`pipeline-stage stage-${group.toLowerCase()} ${filter === group ? "is-selected" : ""}`}
                  aria-pressed={filter === group}
                  onClick={() => setFilter(filter === group ? "All" : group)}
                >
                  <span className="stage-top">
                    <span className="stage-number">0{index + 1}</span>
                    <span aria-hidden="true">{index === 4 ? "⊘" : "→"}</span>
                  </span>
                  <strong>{metrics.counts[group]}</strong>
                  <span>{group}</span>
                  <div className="stage-track">
                    <span
                      style={{
                        width: `${tasks.length ? (metrics.counts[group] / tasks.length) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section
            className="panel task-panel"
            id="tasks"
            aria-labelledby="tasks-title"
          >
            <div className="section-heading">
              <div>
                <h2 id="tasks-title">
                  Task registry{" "}
                  <span className="count-chip">{tasks.length}</span>
                </h2>
                <p>Every specification. Every handoff. One place.</p>
              </div>
              <div className="table-controls">
                <label className="search">
                  <span aria-hidden="true">⌕</span>
                  <input
                    aria-label="Search tasks or agents"
                    placeholder="Search tasks or agents…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <select
                  aria-label="Filter by task stage"
                  value={filter}
                  onChange={(event) =>
                    setFilter(event.target.value as Group | "All")
                  }
                >
                  <option value="All">All stages</option>
                  {groups.map((group) => (
                    <option key={group}>{group}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Status</th>
                    <th>Agent</th>
                    <th>Attempt</th>
                    <th>Pull request</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((task) => (
                    <tr
                      key={task.id}
                      className={selected === task.id ? "selected-row" : ""}
                    >
                      <td>
                        <button
                          className="task-link"
                          onClick={() => openTask(task.id)}
                        >
                          <span className="task-id">{task.id}</span>
                          <span>{task.title}</span>
                        </button>
                      </td>
                      <td>
                        <Badge task={task} />
                      </td>
                      <td>
                        <span className="agent-cell">
                          {task.builder && (
                            <span className="agent-avatar">B</span>
                          )}
                          {task.builder ?? "Unassigned"}
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            task.attempts === 3 ? "amber-text" : "muted"
                          }
                        >
                          {task.attempts} / 3
                        </span>
                      </td>
                      <td>
                        {task.prUrl ? (
                          <a
                            className="pr-link"
                            href={task.prUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            #{task.prUrl.split("/").pop()} ↗
                          </a>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="muted nowrap">
                        {age(task.updatedAt, now)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visible.length === 0 && (
              <div className="empty-state">
                <span className="empty-icon" aria-hidden="true">
                  ▤
                </span>
                <h3>
                  {tasks.length
                    ? "No matching tasks"
                    : "Your next idea starts here"}
                </h3>
                <p>
                  {tasks.length
                    ? "Try another search or stage filter."
                    : "The manager’s tasks will appear here as specifications turn into software."}
                </p>
                {!registry && !demo && (
                  <p className="setup-hint">
                    Add the registry at{" "}
                    <code>apps/factory/data/tasks.json</code>.<br />
                    See <code>apps/factory/monitoring.md</code> for the format,
                    or explore the demo.
                  </p>
                )}
              </div>
            )}
            <div className="table-footer">
              <span>
                Showing {visible.length} of {tasks.length} tasks
              </span>
              <span>Up to 3 implementation attempts per task</span>
            </div>
          </section>

          {selectedTask && (
            <section
              ref={details}
              tabIndex={-1}
              className="panel task-details"
              aria-label={`Details for ${selectedTask.id}`}
            >
              <div className="section-heading">
                <div>
                  <span className="task-id">{selectedTask.id}</span>
                  <h2>{selectedTask.title}</h2>
                </div>
                <button
                  className="button"
                  onClick={() => {
                    setSelected(null);
                    document.getElementById("tasks")?.scrollIntoView();
                  }}
                >
                  Close details
                </button>
              </div>
              <p>{selectedTask.specification}</p>
              <div className="detail-grid">
                <div>
                  <h3>Acceptance criteria</h3>
                  <ul>
                    {selectedTask.acceptanceCriteria.map((criterion, index) => (
                      <li key={index}>{criterion}</li>
                    ))}
                  </ul>
                  <h3>Verification findings</h3>
                  {selectedTask.findings.length ? (
                    <ul>
                      {selectedTask.findings.map((finding, index) => (
                        <li key={index}>{finding}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">No findings recorded.</p>
                  )}
                </div>
                <dl>
                  <dt>Builder</dt>
                  <dd>{selectedTask.builder ?? "Unassigned"}</dd>
                  <dt>Verifier</dt>
                  <dd>{selectedTask.verifier ?? "Unassigned"}</dd>
                  <dt>Branch</dt>
                  <dd>{selectedTask.branch ?? "Not created"}</dd>
                  <dt>Workspace</dt>
                  <dd>{selectedTask.workspace ?? "Not assigned"}</dd>
                  <dt>Final result</dt>
                  <dd>{selectedTask.result ?? "Pending"}</dd>
                </dl>
              </div>
            </section>
          )}

          <div className="bottom-grid">
            <section
              className="panel attention-panel"
              id="attention"
              aria-labelledby="attention-title"
            >
              <div className="section-heading">
                <div>
                  <h2 id="attention-title">
                    <span className="attention-dot" />
                    Needs attention
                  </h2>
                  <p>The work that needs a closer look.</p>
                </div>
                <span className="count-chip">{metrics.attention.length}</span>
              </div>
              {metrics.attention.length ? (
                metrics.attention.map((task) => (
                  <button
                    className="attention-item"
                    key={task.id}
                    onClick={() => openTask(task.id)}
                  >
                    <span className="attention-symbol">
                      {task.status === "BLOCKED" ? "!" : "↻"}
                    </span>
                    <span>
                      <strong>{task.title}</strong>
                      <small>{task.findings[0] ?? labels[task.status]}</small>
                      <span className="task-id">
                        {task.id} · {labels[task.status]}
                      </span>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </button>
                ))
              ) : (
                <div className="quiet-state">
                  {registry
                    ? "All clear. No blocked tasks or requested changes."
                    : "Blocked tasks and review findings will appear here."}
                </div>
              )}
            </section>
            <section className="panel" aria-labelledby="activity-title">
              <div className="section-heading">
                <div>
                  <h2 id="activity-title">Latest task updates</h2>
                  <p>The most recent state recorded for each task.</p>
                </div>
                <span className="activity-mark" aria-hidden="true">
                  ◷
                </span>
              </div>
              <div className="activity-list">
                {recent.length ? (
                  recent.map((task) => (
                    <button
                      className="activity-item"
                      key={task.id}
                      onClick={() => openTask(task.id)}
                    >
                      <span
                        className={`activity-dot tone-${groupFor(task.status).toLowerCase()}`}
                      />
                      <span>
                        <strong>{labels[task.status]}</strong>
                        <small>
                          {task.id} · {task.title}
                        </small>
                      </span>
                      <time dateTime={task.updatedAt}>
                        {age(task.updatedAt, now)}
                      </time>
                    </button>
                  ))
                ) : (
                  <div className="quiet-state">
                    Task updates will appear when the manager records progress.
                  </div>
                )}
              </div>
            </section>
          </div>
          <footer className="page-footer">
            <span>
              <strong>factory</strong> / Built with oversight.
            </span>
            <span>Approval is a checkpoint. Merging stays with you.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

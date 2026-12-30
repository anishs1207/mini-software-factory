"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  demoSnapshot,
  metrics,
  ROLES,
  STAGES,
  type Snapshot,
} from "../lib/factory";

type Message = { who: "manager" | "user"; text: string };
const labels: Record<string, string> = {
  waiting: "Waiting",
  ready: "Ready",
  "in-progress": "Building",
  review: "Review",
  test: "Testing",
  "needs-manager": "Manager",
  "merge-ready": "Merge ready",
  blocked: "Blocked",
  done: "Done",
};
const roleLabels: Record<string, string> = {
  manager: "Manager",
  builder1: "Builder 1",
  builder2: "Builder 2",
  reviewer: "Reviewer",
  tester: "Tester",
};
function tone(stage: string) {
  return stage === "blocked" || stage === "needs-manager"
    ? "amber"
    : stage === "merge-ready" || stage === "done"
      ? ""
      : stage === "review" || stage === "test"
        ? "blue"
        : "gray";
}
function age(date: string) {
  const ms = Date.now() - Date.parse(date);
  if (!Number.isFinite(ms)) return "—";
  const mins = Math.max(0, Math.floor(ms / 60000));
  return mins < 60
    ? `${mins}m ago`
    : mins < 1440
      ? `${Math.floor(mins / 60)}h ago`
      : `${Math.floor(mins / 1440)}d ago`;
}
function compact(n: number) {
  return Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

export default function Dashboard() {
  const [mode, setMode] = useState<"live" | "simulation">("live");
  const [live, setLive] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      who: "manager",
      text: "Manager channel ready. Ask about the campaign, an issue, or a release. In simulation, I’ll demonstrate the conversation without contacting an agent.",
    },
  ]);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/snapshot", { cache: "no-store" });
      if (!response.ok) throw new Error("Snapshot request failed");
      setLive((await response.json()) as Snapshot);
      setError("");
    } catch {
      setError("Could not reach the local dashboard API.");
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const id = setInterval(() => void refresh(), 30000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh]);
  const data = mode === "simulation" ? demoSnapshot() : live;
  const stats = data ? metrics(data) : null;
  const filtered = useMemo(
    () =>
      (data?.issues ?? [])
        .filter(
          (issue) =>
            (stage === "all" || issue.stage === stage) &&
            `${issue.number} ${issue.title} ${issue.builder}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .sort((a, b) => b.number - a.number),
    [data, stage, search],
  );
  const attention = (data?.issues ?? []).filter((issue) =>
    ["merge-ready", "blocked", "needs-manager"].includes(issue.stage),
  );
  const recentRuns = (data?.runs ?? []).slice(0, 5);
  const totalRoleTokens = ROLES.map((role) => ({
    role,
    tokens: (data?.runs ?? [])
      .filter((run) => run.agent === role)
      .reduce((sum, run) => sum + (run.tokens ?? 0), 0),
    runs: (data?.runs ?? []).filter((run) => run.agent === role).length,
  }));
  const maxRoleTokens = Math.max(
    1,
    ...totalRoleTokens.map((role) => role.tokens),
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setMessages((items) => [...items, { who: "user", text: message }]);
    setDraft("");
    if (mode === "simulation") {
      setMessages((items) => [
        ...items,
        {
          who: "manager",
          text: "Simulation: I would inspect the selected campaign, its issues, PR gates, and recent run evidence before taking action. Switch to Live to send this request to Hermes on the factory host.",
        },
      ]);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const body = (await response.json()) as {
        reply?: string;
        error?: string;
      };
      setMessages((items) => [
        ...items,
        {
          who: "manager",
          text: response.ok
            ? (body.reply ?? "No response.")
            : (body.error ?? "Manager unavailable."),
        },
      ]);
      void refresh();
    } catch {
      setMessages((items) => [
        ...items,
        { who: "manager", text: "Manager connection failed." },
      ]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">✳</span>
          <span>Factory Control</span>
        </div>
        <div>
          <div className="small-label" style={{ padding: "0 12px 10px" }}>
            Workspace
          </div>
          <nav className="nav" aria-label="Dashboard sections">
            <a href="#overview">◫ &nbsp; Overview</a>
            <a href="#pipeline">◇ &nbsp; Pipeline</a>
            <a href="#issues">▤ &nbsp; Issues & PRs</a>
            <a href="#agents">◎ &nbsp; Agent usage</a>
            <a href="#manager">✦ &nbsp; Manager chat</a>
          </nav>
        </div>
        <div className="sidebar-bottom">
          <strong style={{ color: "#e8f5ff" }}>Factory workflow</strong>
          <br />
          Spec → issues → builders → review → test → human merge → release.
          <br />
          <br />
          <a
            href="https://github.com/anishs1207/confer-assignment"
            target="_blank"
            rel="noreferrer"
          >
            Historical campaign ↗
          </a>
        </div>
      </aside>
      <main className="main" id="overview">
        <div className="topbar">
          <span>Operations / Dashboard</span>
          <div className="top-actions">
            <span className={`pill ${mode === "simulation" ? "blue" : ""}`}>
              <span className="dot" />
              {mode === "simulation"
                ? "Simulation"
                : data?.repo
                  ? "Live connected"
                  : "Live waiting"}
            </span>
            <button className="button" onClick={() => void refresh()}>
              ↻ Refresh
            </button>
          </div>
        </div>
        <div className="heading">
          <div>
            <span className="small-label">Mini Software Factory</span>
            <h1>Mission control</h1>
            <p className="subtitle">
              Track campaign work from spec to merge, with run evidence and
              manager access.
            </p>
          </div>
          <div className="tabs" aria-label="Data mode">
            <button
              className={`button ${mode === "live" ? "active" : ""}`}
              onClick={() => setMode("live")}
            >
              Live
            </button>
            <button
              className={`button ${mode === "simulation" ? "active" : ""}`}
              onClick={() => setMode("simulation")}
            >
              Simulation
            </button>
          </div>
        </div>
        {mode === "simulation" && (
          <div className="banner">
            Demo data only. Issues, activity, and manager responses on this
            screen are simulated.
          </div>
        )}
        {mode === "live" && (error || data?.warnings.length) ? (
          <div className="banner warn">
            {[error, ...(data?.warnings ?? [])].filter(Boolean).join(" ")}
          </div>
        ) : null}
        <div className="metrics">
          <div className="card metric">
            <span className="small-label">Open issues</span>
            <strong>{stats?.open ?? "—"}</strong>
            <span className="hint">Active campaign backlog</span>
          </div>
          <div className="card metric">
            <span className="small-label">Awaiting human merge</span>
            <strong style={{ color: "var(--green)" }}>
              {stats?.mergeReady ?? "—"}
            </strong>
            <span className="hint">Gates passed, owner decision</span>
          </div>
          <div className="card metric">
            <span className="small-label">Needs attention</span>
            <strong style={{ color: "var(--amber)" }}>
              {stats
                ? stats.blocked + (stats.counts["needs-manager"] ?? 0)
                : "—"}
            </strong>
            <span className="hint">Blocked or manager review</span>
          </div>
          <div className="card metric">
            <span className="small-label">Measured tokens</span>
            <strong>{stats ? compact(stats.measuredTokens) : "—"}</strong>
            <span className="hint">
              {stats?.unknownRuns ?? 0} runs with unknown usage
            </span>
          </div>
        </div>
        <div className="grid-main">
          <div className="card section" id="pipeline">
            <div className="section-heading">
              <div>
                <h2>Production pipeline</h2>
                <p>Current campaign stage distribution</p>
              </div>
              <span className="pill gray">
                {data?.campaign ?? "No campaign"}
              </span>
            </div>
            <div className="pipeline">
              {STAGES.map((step) => (
                <div
                  className={`pipe-step ${(stats?.counts[step] ?? 0) > 0 ? "hot" : ""}`}
                  key={step}
                >
                  <strong>{stats?.counts[step] ?? 0}</strong>
                  <span title={labels[step]}>{labels[step]}</span>
                </div>
              ))}
            </div>
            <div className="row-between muted" style={{ fontSize: 12 }}>
              <span>Spec: {data?.spec ?? "Not selected"}</span>
              <span>{data?.armed ? "Queue armed" : "Queue not armed"}</span>
            </div>
          </div>
          <div className="card section">
            <div className="section-heading">
              <div>
                <h2>Requires attention</h2>
                <p>Human merge and intervention queue</p>
              </div>
              <span className="pill amber">{attention.length} items</span>
            </div>
            <div className="task-list">
              {attention.length ? (
                attention.slice(0, 4).map((issue) => (
                  <div className="task-item" key={issue.number}>
                    <div>
                      <span className={`pill ${tone(issue.stage)}`}>
                        {labels[issue.stage]}
                      </span>
                      <a
                        className="title"
                        href={mode === "live" ? issue.url : "#issues"}
                        target={mode === "live" ? "_blank" : undefined}
                        rel="noreferrer"
                      >
                        #{issue.number} {issue.title}
                      </a>
                      <span className="meta">
                        {issue.builder} · {age(issue.updatedAt)}
                      </span>
                    </div>
                    <span>↗</span>
                  </div>
                ))
              ) : (
                <p className="muted" style={{ fontSize: 13 }}>
                  No issues currently need intervention.
                </p>
              )}
            </div>
          </div>
          <div className="card section" id="issues">
            <div className="section-heading">
              <div>
                <h2>Issues & pull requests</h2>
                <p>Campaign work, ownership, and gate state</p>
              </div>
              <div className="top-actions">
                <input
                  className="search"
                  aria-label="Search issues"
                  placeholder="Search issues..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select
                  className="search"
                  aria-label="Filter by stage"
                  value={stage}
                  onChange={(event) => setStage(event.target.value)}
                >
                  <option value="all">All stages</option>
                  {STAGES.map((step) => (
                    <option key={step} value={step}>
                      {labels[step]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Issue</th>
                    <th>Stage</th>
                    <th>Owner</th>
                    <th>PR</th>
                    <th>Checks</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((issue) => (
                    <tr key={issue.number}>
                      <td>
                        <a
                          href={mode === "live" ? issue.url : "#issues"}
                          target={mode === "live" ? "_blank" : undefined}
                          rel="noreferrer"
                        >
                          <strong>#{issue.number}</strong> &nbsp;{issue.title} ↗
                        </a>
                      </td>
                      <td>
                        <span className={`pill ${tone(issue.stage)}`}>
                          {labels[issue.stage] ?? issue.stage}
                        </span>
                      </td>
                      <td>{issue.builder}</td>
                      <td>
                        {issue.pr ? (
                          <a
                            href={mode === "live" ? issue.prUrl : "#issues"}
                            target={mode === "live" ? "_blank" : undefined}
                            rel="noreferrer"
                          >
                            #{issue.pr} ↗
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{issue.checks ?? "—"}</td>
                      <td>{age(issue.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filtered.length && (
                <p className="muted" style={{ padding: 15, fontSize: 13 }}>
                  No issues match this view.
                </p>
              )}
            </div>
          </div>
          <div className="card section" id="agents">
            <div className="section-heading">
              <div>
                <h2>Agent consumption</h2>
                <p>Measured token totals by role, from local run records</p>
              </div>
              <span className="pill gray">
                {data?.runs.length ?? 0} recent runs
              </span>
            </div>
            {totalRoleTokens.map(({ role, tokens, runs }) => (
              <div className="role" key={role}>
                <div className="row-between">
                  <span className="role-name">{roleLabels[role]}</span>
                  <span className="role-value">
                    {compact(tokens)} tokens · {runs} runs
                  </span>
                </div>
                <div className="bar">
                  <span
                    style={{ width: `${(tokens / maxRoleTokens) * 100}%` }}
                  />
                </div>
              </div>
            ))}
            <p className="muted" style={{ fontSize: 11, marginTop: 11 }}>
              Unknown usage is excluded from token totals. The latest 500
              activity files are shown.
            </p>
          </div>
          <div className="card section">
            <div className="section-heading">
              <div>
                <h2>Recent activity</h2>
                <p>Agent turns and retry evidence</p>
              </div>
              <span className={`pill ${stats?.failedRuns ? "amber" : ""}`}>
                {stats?.failedRuns ?? 0} failed
              </span>
            </div>
            <div className="activity-list">
              {recentRuns.length ? (
                recentRuns.map((run) => (
                  <div className="activity-item" key={run.runId}>
                    <span
                      className="dot"
                      style={{
                        color: run.exitCode ? "var(--amber)" : "var(--green)",
                      }}
                    />
                    <div>
                      <strong>{roleLabels[run.agent] ?? run.agent}</strong>
                      {run.issue ? ` · #${run.issue}` : ""}
                      <div className="detail">
                        {run.task || "Agent run"} · attempt {run.attempt}
                      </div>
                    </div>
                    <span className="muted" style={{ fontSize: 11 }}>
                      {age(run.finishedAt)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="muted" style={{ fontSize: 13 }}>
                  No agent runs recorded yet.
                </p>
              )}
            </div>
          </div>
          <div className="card section" id="manager">
            <div className="section-heading">
              <div>
                <h2>Talk to the manager</h2>
                <p>
                  {mode === "simulation"
                    ? "Scripted demo response"
                    : "Hermes manager · shared Beam slot"}
                </p>
              </div>
              <span className={`pill ${busy ? "amber" : ""}`}>
                {busy ? "Working" : "Ready"}
              </span>
            </div>
            <div className="chat">
              <div className="messages" aria-live="polite">
                {messages.map((item, index) => (
                  <div
                    className={`message ${item.who === "user" ? "user" : ""}`}
                    key={index}
                  >
                    {item.text}
                  </div>
                ))}
              </div>
              <form
                className="chat-form"
                onSubmit={(event) => void submit(event)}
              >
                <input
                  className="chat-input"
                  aria-label="Message manager"
                  placeholder="Ask about an issue, PR gate, or release..."
                  maxLength={2000}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button
                  className="button primary"
                  disabled={busy || !draft.trim()}
                >
                  Send
                </button>
              </form>
            </div>
          </div>
        </div>
        <div className="footer">
          {data?.repo && mode === "live" ? (
            <>
              Product:{" "}
              <a href={data.links.repo} target="_blank" rel="noreferrer">
                {data.repo} ↗
              </a>{" "}
              ·{" "}
              <a href={data.links.issues} target="_blank" rel="noreferrer">
                Issues ↗
              </a>{" "}
              ·{" "}
              <a href={data.links.prs} target="_blank" rel="noreferrer">
                PRs ↗
              </a>{" "}
              ·{" "}
              <a href={data.links.actions} target="_blank" rel="noreferrer">
                CI ↗
              </a>{" "}
              ·{" "}
            </>
          ) : null}
          Snapshot{" "}
          {data ? new Date(data.generatedAt).toLocaleTimeString() : "loading"} ·
          refreshes every 30 seconds
        </div>
      </main>
    </div>
  );
}

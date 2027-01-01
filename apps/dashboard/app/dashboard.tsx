"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  demoSnapshot,
  metrics,
  ROLES,
  STAGES,
  type Issue,
  type Snapshot,
} from "../lib/factory";
import { activitySeries, operationalSignals } from "../lib/operations";
import { demoEvidence, type GateState, type IssueEvidence } from "../lib/gates";

type Mode = "live" | "simulation";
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
const priorities: Record<string, number> = {
  "merge-ready": 0,
  blocked: 1,
  "needs-manager": 2,
  test: 3,
  review: 4,
  "in-progress": 5,
  ready: 6,
  waiting: 7,
  done: 8,
};
const initialMessage: Message = {
  who: "manager",
  text: "Ask about a campaign, a gate, or an issue. I can help you understand what the factory is doing.",
};
const format = (n: number) =>
  Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
function age(date: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(date)) / 60000),
  );
  if (!Number.isFinite(minutes)) return "—";
  return minutes < 60
    ? `${minutes}m ago`
    : minutes < 1440
      ? `${Math.floor(minutes / 60)}h ago`
      : `${Math.floor(minutes / 1440)}d ago`;
}
function tone(stage: string) {
  return stage === "blocked" || stage === "needs-manager"
    ? "amber"
    : stage === "merge-ready" || stage === "done"
      ? "green"
      : stage === "review" || stage === "test"
        ? "blue"
        : "slate";
}
function gateLabel(state: GateState) {
  return {
    pass: "Passed",
    fail: "Failed",
    pending: "Pending",
    missing: "Missing",
    stale: "Stale head",
  }[state];
}
function demoReply(query: string) {
  if (/14|merge/i.test(query))
    return "Simulation · Issue #14 is merge ready. Review PR #23 and its passing checks, then the human owner can merge it. The queue will close the issue and unlock dependents after merge.";
  if (/17|blocked|smoke/i.test(query))
    return "Simulation · Issue #17 needs manager attention after a flaky smoke check. I would inspect the latest run and PR head, then either return it to the builder or arrange another test.";
  if (/token|usage|cost/i.test(query))
    return "Simulation · The five sample runs contain 66,850 measured tokens and one run with unknown usage. Unknown usage is kept separate, and no cost is estimated without model pricing.";
  return "Simulation · I would check the active spec, issue stage, PR head and gates, and recent run evidence before acting. Switch to Live on a configured factory host to send a real manager turn.";
}

export default function Dashboard() {
  const [mode, setMode] = useState<Mode>("live");
  const [live, setLive] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [showClosed, setShowClosed] = useState(false);
  const [sort, setSort] = useState<"priority" | "recent">("priority");
  const [trendDays, setTrendDays] = useState<7 | 14>(7);
  const [selectedIssue, setSelectedIssue] = useState<number | null>(null);
  const [evidence, setEvidence] = useState<IssueEvidence | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState("");
  const evidenceRequest = useRef(0);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Record<Mode, Message[]>>({
    live: [initialMessage],
    simulation: [initialMessage],
  });
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/snapshot", { cache: "no-store" });
      if (!response.ok) throw new Error("Snapshot request failed");
      setLive((await response.json()) as Snapshot);
      setError("");
    } catch {
      setError("Dashboard API is unavailable. Check the local server.");
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), 30000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  const data = mode === "simulation" ? demoSnapshot() : live;
  const stats = data ? metrics(data) : null;
  const issues = useMemo(
    () =>
      (data?.issues ?? [])
        .filter((issue) => {
          if (!showClosed && issue.state === "CLOSED") return false;
          if (stage !== "all" && issue.stage !== stage) return false;
          return `${issue.number} ${issue.title} ${issue.builder} ${issue.pr ?? ""}`
            .toLowerCase()
            .includes(search.trim().toLowerCase());
        })
        .sort((a, b) =>
          sort === "recent"
            ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
            : (priorities[a.stage] ?? 9) - (priorities[b.stage] ?? 9) ||
              Date.parse(a.updatedAt) - Date.parse(b.updatedAt),
        ),
    [data, search, showClosed, sort, stage],
  );
  const attention = (data?.issues ?? [])
    .filter(
      (issue) =>
        issue.state === "OPEN" &&
        ["merge-ready", "blocked", "needs-manager"].includes(issue.stage),
    )
    .sort((a, b) => (priorities[a.stage] ?? 9) - (priorities[b.stage] ?? 9));
  const signals = data ? operationalSignals(data) : [];
  const trend = activitySeries(data?.runs ?? [], trendDays);
  const maxDailyRuns = Math.max(1, ...trend.map((day) => day.runs));
  const gateItems: {
    name: string;
    state: GateState;
    detail: string;
    url?: string;
  }[] = evidence?.gates
    ? [
        {
          name: "Verify CI",
          state: evidence.gates.ci,
          detail: "GitHub Actions verify check on this PR head",
          url: evidence.prUrl,
        },
        {
          name: "Reviewer",
          state: evidence.gates.review.state,
          detail: "Latest trusted REVIEW verdict for this head",
          url: evidence.gates.review.url,
        },
        {
          name: "Tester",
          state: evidence.gates.test.state,
          detail: "Latest trusted TEST verdict for this head",
          url: evidence.gates.test.url,
        },
        {
          name: "Factory gate",
          state: evidence.gates.factoryGate,
          detail: "factory-gates commit status on this head",
          url: evidence.prUrl,
        },
      ]
    : [];
  const recentRuns = (data?.runs ?? []).slice(0, 5);
  const roleTotals = ROLES.map((role) => ({
    role,
    runs: (data?.runs ?? []).filter((run) => run.agent === role),
    tokens: (data?.runs ?? [])
      .filter((run) => run.agent === role)
      .reduce((sum, run) => sum + (run.tokens ?? 0), 0),
  }));
  const maxRoleTokens = Math.max(1, ...roleTotals.map((item) => item.tokens));
  const sourceItems = data
    ? [
        { name: "Campaign", ready: data.sources.campaign },
        { name: "GitHub", ready: data.sources.github },
        { name: "Activity", ready: data.sources.activity },
        { name: "Manager", ready: data.sources.manager },
      ]
    : [];
  const managerEnabled = mode === "simulation" || !!data?.sources.manager;

  function focusIssues(nextStage: string, number?: number) {
    setStage(nextStage);
    setSearch(number ? String(number) : "");
    if (nextStage === "done") setShowClosed(true);
    document
      .getElementById("issues")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function changeMode(next: Mode) {
    evidenceRequest.current += 1;
    setMode(next);
    setSelectedIssue(null);
    setEvidence(null);
    setEvidenceError("");
    setEvidenceLoading(false);
  }
  async function inspectIssue(issue: Issue) {
    const requestId = ++evidenceRequest.current;
    setSelectedIssue(issue.number);
    setEvidence(null);
    setEvidenceError("");
    setEvidenceLoading(true);
    setTimeout(
      () =>
        document
          .getElementById("evidence")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      0,
    );
    if (mode === "simulation") {
      setEvidence(demoEvidence(issue));
      setEvidenceLoading(false);
      return;
    }
    try {
      const params = issue.pr ? `?pr=${issue.pr}` : "";
      const response = await fetch(`/api/issue/${issue.number}${params}`, {
        cache: "no-store",
      });
      const body = (await response.json()) as IssueEvidence & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "Could not read issue evidence.");
      if (requestId === evidenceRequest.current) setEvidence(body);
    } catch (caught) {
      if (requestId === evidenceRequest.current)
        setEvidenceError(
          caught instanceof Error
            ? caught.message
            : "Could not read issue evidence.",
        );
    } finally {
      if (requestId === evidenceRequest.current) setEvidenceLoading(false);
    }
  }
  function appendMessage(next: Message) {
    setMessages((all) => ({ ...all, [mode]: [...all[mode], next] }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy || !managerEnabled) return;
    appendMessage({ who: "user", text: message });
    setDraft("");
    if (mode === "simulation") {
      appendMessage({ who: "manager", text: demoReply(message) });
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
      appendMessage({
        who: "manager",
        text: response.ok
          ? (body.reply ?? "No response.")
          : (body.error ?? "Manager unavailable."),
      });
      void refresh();
    } catch {
      appendMessage({ who: "manager", text: "Manager connection failed." });
    } finally {
      setBusy(false);
    }
  }
  const issueHref = (issue: Issue) => (mode === "live" ? issue.url : undefined);
  const prHref = (issue: Issue) => (mode === "live" ? issue.prUrl : undefined);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">✳</span>
          <span>
            Factory <em>Control</em>
          </span>
        </div>
        <div className="side-group">
          <div className="side-label">Navigate</div>
          <nav className="nav" aria-label="Dashboard sections">
            <a href="#overview">
              <span>▦</span> Overview
            </a>
            <a href="#pipeline">
              <span>◇</span> Pipeline
            </a>
            <a href="#issues">
              <span>▤</span> Issues & PRs
            </a>
            <a href="#agents">
              <span>◎</span> Agent usage
            </a>
            <a href="#manager">
              <span>✦</span> Manager chat
            </a>
          </nav>
        </div>
        <div className="sidebar-bottom">
          <div className="side-label">Factory system</div>
          <p>Spec → build → review → test → human merge → release</p>
          <a
            href="https://github.com/anishs1207/mini-software-factory"
            target="_blank"
            rel="noreferrer"
          >
            Factory repository <span>↗</span>
          </a>
        </div>
      </aside>
      <main className="main" id="overview">
        <header className="topbar">
          <div className="breadcrumbs">
            Factory <span>/</span> Operations <span>/</span> Overview
          </div>
          <div className="top-actions">
            <span className="updated">
              Updated {data ? age(data.generatedAt) : "—"}
            </span>
            <button
              type="button"
              className="button ghost"
              onClick={() => void refresh()}
            >
              ↻ <span>Refresh data</span>
            </button>
          </div>
        </header>
        <section className="hero card">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-line" /> MINI SOFTWARE FACTORY
            </div>
            <h1>
              Mission control<span>.</span>
            </h1>
            <p>
              One place to see delivery progress, agent activity, and the
              decisions waiting on you.
            </p>
          </div>
          <div className="hero-controls">
            <div className="mode-toggle" role="group" aria-label="Data mode">
              <button
                type="button"
                className={mode === "live" ? "selected" : ""}
                aria-pressed={mode === "live"}
                onClick={() => changeMode("live")}
              >
                ● Live
              </button>
              <button
                type="button"
                className={mode === "simulation" ? "selected" : ""}
                aria-pressed={mode === "simulation"}
                onClick={() => changeMode("simulation")}
              >
                ◇ Simulation
              </button>
            </div>
            <div className="hero-status">
              <span
                className={`status-dot ${mode === "simulation" ? "sim" : data?.sources.github ? "on" : "off"}`}
              />
              {mode === "simulation"
                ? "Showing a sample campaign"
                : data?.sources.github
                  ? "Connected to product work"
                  : "Waiting for factory data"}
            </div>
          </div>
        </section>
        <section className="context-strip" aria-label="Campaign context">
          <div>
            <span className="overline">CAMPAIGN</span>
            <strong>{data?.campaign ?? "No campaign selected"}</strong>
          </div>
          <div>
            <span className="overline">PRODUCT</span>
            <strong>{data?.repo ?? "Connect a product repository"}</strong>
          </div>
          <div>
            <span className="overline">QUEUE</span>
            <strong className={data?.armed ? "positive" : "muted"}>
              {data?.armed ? "Armed for dispatch" : "Not armed"}
            </strong>
          </div>
          <div className="context-links">
            {mode === "live" && data?.links.repo ? (
              <>
                <a href={data.links.repo} target="_blank" rel="noreferrer">
                  Repository ↗
                </a>
                <a href={data.links.issues} target="_blank" rel="noreferrer">
                  Issues ↗
                </a>
                <a href={data.links.prs} target="_blank" rel="noreferrer">
                  PRs ↗
                </a>
                <a href={data.links.actions} target="_blank" rel="noreferrer">
                  CI ↗
                </a>
              </>
            ) : (
              <span className="muted">
                {mode === "simulation"
                  ? "Sample data · no external links"
                  : "Links appear when connected"}
              </span>
            )}
          </div>
        </section>
        {mode === "simulation" ? (
          <div className="notice sim-notice">
            <span className="notice-icon">◇</span>
            <div>
              <strong>Exploration mode</strong>
              <span>
                {" "}
                Everything below is simulated. Try stage filters and ask the
                manager about #14, #17, or token usage.
              </span>
            </div>
          </div>
        ) : error || data?.warnings.length ? (
          <div className="notice warning">
            <span className="notice-icon">!</span>
            <div>
              <strong>Live data needs setup</strong>
              <span>
                {" "}
                {[error, ...(data?.warnings ?? [])].filter(Boolean).join(" ")}
              </span>
            </div>
          </div>
        ) : null}
        {mode === "live" && data && !data.sources.campaign && (
          <section className="setup card">
            <div>
              <span className="overline">GET STARTED</span>
              <h2>Connect an active campaign</h2>
              <p>
                Run the dashboard as the configured factory user on the VM.
                Select a spec with{" "}
                <code>bash apps/agents/start-campaign.sh ./spec.md</code>, then
                refresh this page.
              </p>
            </div>
            <button
              type="button"
              className="button primary"
              onClick={() => changeMode("simulation")}
            >
              Explore simulation <span>→</span>
            </button>
          </section>
        )}
        <section className="metrics" aria-label="Key metrics">
          <div className="metric card">
            <span className="metric-icon blue">▤</span>
            <span className="overline">OPEN ISSUES</span>
            <strong>{data?.sources.github ? (stats?.open ?? 0) : "—"}</strong>
            <span className="metric-note">Active campaign backlog</span>
          </div>
          <div className="metric card">
            <span className="metric-icon green">✓</span>
            <span className="overline">READY TO MERGE</span>
            <strong>
              {data?.sources.github ? (stats?.mergeReady ?? 0) : "—"}
            </strong>
            <span className="metric-note">Waiting for the human owner</span>
          </div>
          <div className="metric card">
            <span className="metric-icon amber">!</span>
            <span className="overline">NEEDS ATTENTION</span>
            <strong>{data?.sources.github ? attention.length : "—"}</strong>
            <span className="metric-note">Merge or manager decision</span>
          </div>
          <div className="metric card">
            <span className="metric-icon violet">◎</span>
            <span className="overline">MEASURED TOKENS</span>
            <strong>
              {data?.sources.activity && stats
                ? format(stats.measuredTokens)
                : "—"}
            </strong>
            <span className="metric-note">
              {data?.sources.activity
                ? `${stats?.unknownRuns ?? 0} runs have unknown usage`
                : "Activity records unavailable"}
            </span>
          </div>
        </section>
        <section className="card section pipeline-card" id="pipeline">
          <div className="section-heading">
            <div>
              <span className="overline">DELIVERY FLOW</span>
              <h2>Production pipeline</h2>
              <p>Choose a stage to inspect its issues.</p>
            </div>
            <span className="section-meta">
              {data?.sources.github
                ? `${data.issues.length} issues tracked`
                : "Awaiting GitHub"}
            </span>
          </div>
          <div className="pipeline">
            {STAGES.map((step, index) => (
              <button
                type="button"
                key={step}
                className={`pipe-step ${stage === step ? "selected" : ""} ${stats?.counts[step] ? "populated" : ""}`}
                onClick={() => focusIssues(step)}
                disabled={!data?.sources.github}
                aria-label={`${labels[step]}: ${stats?.counts[step] ?? 0} issues, filter issue list`}
              >
                <span className="pipe-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <strong>
                  {data?.sources.github ? (stats?.counts[step] ?? 0) : "—"}
                </strong>
                <span className="pipe-label">{labels[step]}</span>
              </button>
            ))}
          </div>
          <div className="pipeline-foot">
            <span>
              Spec: <strong>{data?.spec ?? "Not selected"}</strong>
            </span>
            <span>Stages follow the queue’s GitHub labels</span>
          </div>
        </section>
        <div className="work-grid">
          <section className="card section" aria-labelledby="attention-title">
            <div className="section-heading">
              <div>
                <span className="overline">OPERATIONS WATCH</span>
                <h2 id="attention-title">What needs action</h2>
                <p>
                  Decisions, failing CI, and work with no recent issue update.
                </p>
              </div>
              <span className="count-badge amber">{signals.length}</span>
            </div>
            <div className="signal-list">
              {signals.length ? (
                signals.slice(0, 5).map((signal) => {
                  const issue = data?.issues.find(
                    (item) => item.number === signal.issueNumber,
                  );
                  return (
                    <div className="signal-item" key={signal.id}>
                      <span className={`signal-marker ${signal.kind}`}>
                        {signal.kind === "failure"
                          ? "!"
                          : signal.kind === "stalled"
                            ? "◷"
                            : "→"}
                      </span>
                      <div className="signal-copy">
                        <strong>{signal.title}</strong>
                        <p>{signal.detail}</p>
                      </div>
                      {issue && (
                        <button
                          type="button"
                          className="mini-link"
                          onClick={() => void inspectIssue(issue)}
                        >
                          Inspect →
                        </button>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="empty-inline">
                  <span>✓</span>
                  <div>
                    <strong>
                      {data?.sources.github
                        ? "No action signals"
                        : "Signals unavailable"}
                    </strong>
                    <p>
                      {data?.sources.github
                        ? "No merge decision, failing CI, or stale issue is currently flagged."
                        : "Connect a campaign to see evidence-backed signals."}
                    </p>
                  </div>
                </div>
              )}
            </div>
            <p className="footnote">
              Stale means no GitHub issue update for 24 hours in an active
              stage. Signals are prompts to inspect, not automatic gate
              verdicts.
            </p>
          </section>
          <section className="card section" aria-labelledby="activity-title">
            <div className="section-heading">
              <div>
                <span className="overline">RECENT RUNS</span>
                <h2 id="activity-title">Agent activity</h2>
                <p>Latest completed turns and retries.</p>
              </div>
              <div className="trend-controls">
                <button
                  type="button"
                  className={trendDays === 7 ? "selected" : ""}
                  onClick={() => setTrendDays(7)}
                >
                  7 days
                </button>
                <button
                  type="button"
                  className={trendDays === 14 ? "selected" : ""}
                  onClick={() => setTrendDays(14)}
                >
                  14 days
                </button>
              </div>
            </div>
            {data?.sources.activity && (
              <div
                className="trend-chart"
                aria-label={`Completed agent runs per day over ${trendDays} days`}
              >
                {trend.map((day, index) => (
                  <div
                    className="trend-day"
                    key={day.date}
                    title={`${day.date}: ${day.runs} runs, ${day.failed} failed, ${format(day.measuredTokens)} measured tokens`}
                  >
                    <div className="trend-track">
                      <span
                        className="trend-fill"
                        style={{
                          height: `${(day.runs / maxDailyRuns) * 100}%`,
                        }}
                      >
                        {day.runs > 0 && day.failed > 0 && (
                          <i
                            className="trend-fail"
                            style={{
                              height: `${(day.failed / day.runs) * 100}%`,
                            }}
                          />
                        )}
                      </span>
                    </div>
                    <small>
                      {trendDays === 7 ||
                      index % 3 === 0 ||
                      index === trend.length - 1
                        ? day.date.slice(5)
                        : ""}
                    </small>
                  </div>
                ))}
              </div>
            )}
            {data?.sources.activity && (
              <p className="trend-note">
                Daily completed runs · amber segments mark failed turns · last
                500 records
              </p>
            )}
            <div className="run-list">
              {recentRuns.length ? (
                recentRuns.map((run) => (
                  <div className="run-item" key={run.runId}>
                    <span
                      className={`run-marker ${run.exitCode ? "failed" : "passed"}`}
                    />
                    <div className="run-main">
                      <strong>
                        {roleLabels[run.agent] ?? run.agent}{" "}
                        <span>
                          {run.issue ? `· #${run.issue}` : "· unassigned"}
                        </span>
                      </strong>
                      <p title={run.task}>{run.task || "Agent run"}</p>
                    </div>
                    <div className="run-end">
                      <span>{age(run.finishedAt)}</span>
                      <small>
                        {run.tokens === null
                          ? "usage unknown"
                          : `${format(run.tokens)} tokens`}
                      </small>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-inline">
                  <span>◎</span>
                  <div>
                    <strong>No runs recorded</strong>
                    <p>Activity appears after the first agent turn.</p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
        <section className="card section issue-section" id="issues">
          <div className="section-heading issue-heading">
            <div>
              <span className="overline">WORK IN FLIGHT</span>
              <h2>Issues & pull requests</h2>
              <p>Review ownership, stage, PR, and checks in one list.</p>
            </div>
            <span className="section-meta">
              {data?.sources.github
                ? `${issues.length} shown · ${data.issues.length} total`
                : "Awaiting GitHub"}
            </span>
          </div>
          <div className="issue-toolbar">
            <div className="filter-pills">
              <button
                type="button"
                className={stage === "all" ? "active" : ""}
                onClick={() => {
                  setStage("all");
                  setSearch("");
                }}
              >
                All
              </button>
              {["merge-ready", "blocked", "review", "test", "in-progress"].map(
                (item) => (
                  <button
                    type="button"
                    key={item}
                    className={stage === item ? "active" : ""}
                    onClick={() => focusIssues(item)}
                  >
                    {labels[item]} <span>{stats?.counts[item] ?? 0}</span>
                  </button>
                ),
              )}
            </div>
            <div className="issue-tools">
              <input
                className="search"
                aria-label="Search issues"
                placeholder="Search issue, PR, owner…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                className="select"
                aria-label="Filter by stage"
                value={stage}
                onChange={(event) => {
                  setStage(event.target.value);
                  if (event.target.value === "done") setShowClosed(true);
                }}
              >
                <option value="all">All stages</option>
                {STAGES.map((item) => (
                  <option key={item} value={item}>
                    {labels[item]}
                  </option>
                ))}
              </select>
              <select
                className="select"
                aria-label="Sort issues"
                value={sort}
                onChange={(event) =>
                  setSort(event.target.value as "priority" | "recent")
                }
              >
                <option value="priority">Priority first</option>
                <option value="recent">Recently updated</option>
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
                  <th>Pull request</th>
                  <th>Verify CI</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <tr key={issue.number}>
                    <td className="issue-title">
                      <span className="issue-number">#{issue.number}</span>
                      {issueHref(issue) ? (
                        <a
                          href={issueHref(issue)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {issue.title} ↗
                        </a>
                      ) : (
                        <span>{issue.title}</span>
                      )}
                      <button
                        type="button"
                        className="inspect-link"
                        onClick={() => void inspectIssue(issue)}
                      >
                        Inspect evidence →
                      </button>
                    </td>
                    <td>
                      <span className={`stage-tag ${tone(issue.stage)}`}>
                        {labels[issue.stage] ?? issue.stage}
                      </span>
                    </td>
                    <td>{roleLabels[issue.builder] ?? issue.builder}</td>
                    <td>
                      {issue.pr ? (
                        prHref(issue) ? (
                          <a
                            className="table-link"
                            href={prHref(issue)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            PR #{issue.pr} ↗
                          </a>
                        ) : (
                          `PR #${issue.pr}`
                        )
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <span className={`check-status ${issue.checks ?? ""}`}>
                        {issue.checks ?? "—"}
                      </span>
                    </td>
                    <td className="muted">{age(issue.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!issues.length && (
              <div className="table-empty">
                {data?.sources.github
                  ? "No issues match these filters."
                  : "Connect a campaign to see its issues."}{" "}
                {data?.sources.github && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStage("all");
                      setShowClosed(true);
                    }}
                  >
                    Show all issues
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="table-footer">
            <label>
              <input
                type="checkbox"
                checked={showClosed}
                onChange={(event) => setShowClosed(event.target.checked)}
              />{" "}
              Show closed issues
            </label>
            <span>Click a stage above to narrow the list</span>
          </div>
        </section>
        {selectedIssue !== null && (
          <section
            className="card section evidence-section"
            id="evidence"
            aria-label={`Evidence for issue ${selectedIssue}`}
          >
            <div className="section-heading">
              <div>
                <span className="overline">PR HEAD EVIDENCE</span>
                <h2>
                  Issue #{selectedIssue}
                  {evidence ? ` · ${evidence.issueTitle}` : ""}
                </h2>
                <p>
                  Check the PR head and the factory’s independent gates before a
                  human merge.
                </p>
              </div>
              <div className="evidence-actions">
                <button
                  type="button"
                  className="button ghost"
                  disabled={evidenceLoading}
                  onClick={() => {
                    const issue = data?.issues.find(
                      (item) => item.number === selectedIssue,
                    );
                    if (issue) void inspectIssue(issue);
                  }}
                >
                  ↻ Recheck
                </button>
                <button
                  type="button"
                  className="button ghost"
                  onClick={() => {
                    evidenceRequest.current += 1;
                    setSelectedIssue(null);
                    setEvidence(null);
                    setEvidenceLoading(false);
                  }}
                >
                  Close
                </button>
              </div>
            </div>
            {evidenceLoading ? (
              <p className="evidence-state">Reading current GitHub evidence…</p>
            ) : evidenceError ? (
              <p className="evidence-state warning-text">{evidenceError}</p>
            ) : evidence ? (
              <>
                <div className="evidence-meta">
                  <span title={evidence.retrievedAt}>
                    Fetched {new Date(evidence.retrievedAt).toLocaleString()}
                  </span>
                  <span className={`stage-tag ${tone(evidence.stage)}`}>
                    {labels[evidence.stage] ?? evidence.stage}
                  </span>
                  <span>
                    {evidence.prNumber
                      ? `PR #${evidence.prNumber}`
                      : "No linked PR"}
                  </span>
                  {evidence.gates && (
                    <code title={evidence.gates.head}>
                      Head {evidence.gates.head.slice(0, 12)}
                    </code>
                  )}
                  {mode === "live" && (
                    <>
                      <a
                        href={evidence.issueUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open issue ↗
                      </a>
                      {evidence.prUrl && (
                        <a
                          href={evidence.prUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open PR ↗
                        </a>
                      )}
                    </>
                  )}
                </div>
                {(evidence.stage === "waiting" ||
                  (evidence.blockedBy?.length ?? 0) > 0) && (
                  <div className="dependency-box">
                    <strong>Blocking issues</strong>
                    {evidence.blockedBy === null ? (
                      <p>Dependency data is unavailable from GitHub.</p>
                    ) : evidence.blockedBy.length ? (
                      <div className="dependency-list">
                        {evidence.blockedBy.map((blocker) => (
                          <span key={blocker.number}>
                            {mode === "live" ? (
                              <a
                                href={blocker.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                #{blocker.number} {blocker.title} ↗
                              </a>
                            ) : (
                              <span>
                                #{blocker.number} {blocker.title}
                              </span>
                            )}
                            <small>{blocker.state}</small>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p>GitHub reports no blocking issues for this ticket.</p>
                    )}
                    <p>
                      Factory dependencies unlock after blocker issues close and
                      their builder PRs merge.
                    </p>
                  </div>
                )}
                {evidence.gates ? (
                  <>
                    <div className="gate-grid">
                      {gateItems.map((gate) => (
                        <div className="gate-card" key={gate.name}>
                          <span className="overline">
                            {gate.name.toUpperCase()}
                          </span>
                          <strong className={`gate-state ${gate.state}`}>
                            {gateLabel(gate.state)}
                          </strong>
                          <p>{gate.detail}</p>
                          {mode === "live" && gate.url && (
                            <a href={gate.url} target="_blank" rel="noreferrer">
                              View evidence ↗
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="evidence-note">
                      {gateItems.every((gate) => gate.state === "pass")
                        ? "All four factory signals are present for this PR head. The human owner still reviews and merges."
                        : "One or more signals are missing, pending, failed, or tied to another head. Inspect the PR and issue before acting."}
                    </div>
                  </>
                ) : (
                  <div className="evidence-state">
                    No builder PR is linked to this issue in the current
                    campaign snapshot. Gate evidence appears after a PR is
                    opened.
                  </div>
                )}
                <p className="footnote">
                  The reviewer and tester states use only the latest verdict by
                  the factory’s authenticated GitHub actor. “Stale head” means
                  its Head line differs from the current PR head. This view is
                  read-only.
                </p>
              </>
            ) : null}
          </section>
        )}
        <div className="work-grid lower-grid">
          <section className="card section" id="agents">
            <div className="section-heading">
              <div>
                <span className="overline">RESOURCE VIEW</span>
                <h2>Agent usage</h2>
                <p>Measured tokens by role across recent local runs.</p>
              </div>
              <span className="section-meta">
                {data?.runs.length ?? 0} runs
              </span>
            </div>
            <div className="usage-summary">
              <div>
                <strong>
                  {data?.sources.activity && stats
                    ? format(stats.measuredTokens)
                    : "—"}
                </strong>
                <span>measured tokens</span>
              </div>
              <div>
                <strong>
                  {data?.sources.activity ? (stats?.repeatRuns ?? 0) : "—"}
                </strong>
                <span>repeat dispatches</span>
              </div>
              <div>
                <strong>
                  {data?.sources.activity ? (stats?.failedRuns ?? 0) : "—"}
                </strong>
                <span>failed turns</span>
              </div>
            </div>
            <div className="roles">
              {roleTotals.map(({ role, tokens, runs }) => (
                <div className="role" key={role}>
                  <div className="row-between">
                    <span>{roleLabels[role]}</span>
                    <span>
                      {data?.sources.activity ? format(tokens) : "—"}{" "}
                      <small>
                        · {data?.sources.activity ? runs.length : "—"} runs
                      </small>
                    </span>
                  </div>
                  <div className="bar">
                    <span
                      style={{ width: `${(tokens / maxRoleTokens) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <p className="footnote">
              Unknown usage is excluded. Up to 500 recent activity files are
              included; totals may span campaigns.
            </p>
          </section>
          <section className="card section manager-section" id="manager">
            <div className="section-heading">
              <div>
                <span className="overline">DIRECT CHANNEL</span>
                <h2>Talk to the manager</h2>
                <p>
                  {mode === "simulation"
                    ? "Explore sample responses without running Hermes."
                    : "Hermes manager · shared Beam slot"}
                </p>
              </div>
              <span className={`count-badge ${managerEnabled ? "green" : ""}`}>
                {managerEnabled ? "Ready" : "Offline"}
              </span>
            </div>
            <div className="chat">
              <div className="messages" aria-live="polite">
                {messages[mode].map((item, index) => (
                  <div className={`message ${item.who}`} key={index}>
                    <span>
                      {item.who === "user"
                        ? "YOU"
                        : mode === "simulation"
                          ? "DEMO MANAGER"
                          : "MANAGER"}
                    </span>
                    {item.text}
                  </div>
                ))}
                {busy && (
                  <div className="message manager">
                    <span>MANAGER</span>Working in the Beam slot…
                  </div>
                )}
              </div>
              <div className="suggestions">
                {[
                  "What needs my attention?",
                  "Explain #14",
                  "Summarize token usage",
                ].map((prompt) => (
                  <button
                    type="button"
                    key={prompt}
                    onClick={() => setDraft(prompt)}
                    disabled={!managerEnabled}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <form
                className="chat-form"
                onSubmit={(event) => void submit(event)}
              >
                <input
                  className="chat-input"
                  aria-label="Message manager"
                  placeholder={
                    managerEnabled
                      ? "Ask the manager…"
                      : "Manager chat requires the configured Linux host"
                  }
                  maxLength={2000}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={!managerEnabled}
                />
                <button
                  type="submit"
                  className="button primary"
                  disabled={busy || !draft.trim() || !managerEnabled}
                >
                  Send →
                </button>
              </form>
            </div>
          </section>
        </div>
        <footer className="footer">
          <span>
            Factory Control ·{" "}
            {mode === "simulation"
              ? "Sample campaign"
              : "Local operator dashboard"}
          </span>
          <div className="source-list">
            {sourceItems.map((item) => (
              <span key={item.name}>
                <i className={item.ready ? "ready" : "missing"} />
                {item.name}
              </span>
            ))}
          </div>
        </footer>
      </main>
    </div>
  );
}

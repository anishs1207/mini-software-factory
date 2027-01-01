import type { Run, Snapshot } from "./factory";

export type Signal = {
  id: string;
  kind: "failure" | "decision" | "stalled";
  title: string;
  detail: string;
  issueNumber?: number;
  issueUrl?: string;
  prUrl?: string;
};

const HOUR = 60 * 60 * 1000;

export function operationalSignals(
  snapshot: Snapshot,
  now = Date.now(),
): Signal[] {
  if (!snapshot.sources.github) return [];
  const signals: Signal[] = [];
  for (const issue of snapshot.issues) {
    if (issue.state !== "OPEN") continue;
    const base = {
      issueNumber: issue.number,
      issueUrl: issue.url,
      prUrl: issue.prUrl,
    };
    if (issue.checks === "failing") {
      signals.push({
        id: `ci-${issue.number}`,
        kind: "failure",
        title: `CI failing on #${issue.number}`,
        detail: "Inspect the current PR checks before another handoff.",
        ...base,
      });
    }
    if (issue.stage === "blocked" || issue.stage === "needs-manager") {
      signals.push({
        id: `manager-${issue.number}`,
        kind: "decision",
        title: `Manager decision for #${issue.number}`,
        detail:
          issue.stage === "blocked"
            ? "The issue is blocked and needs diagnosis or recovery."
            : "The queue handed this issue to the manager.",
        ...base,
      });
    } else if (issue.stage === "merge-ready") {
      signals.push({
        id: `merge-${issue.number}`,
        kind: "decision",
        title: `Human merge decision for #${issue.number}`,
        detail: "Inspect head-bound evidence and the PR before merging.",
        ...base,
      });
    }
    const updated = Date.parse(issue.updatedAt);
    if (
      ["in-progress", "review", "test", "merge-ready"].includes(issue.stage) &&
      Number.isFinite(updated) &&
      now - updated >= 24 * HOUR
    ) {
      signals.push({
        id: `stale-${issue.number}`,
        kind: "stalled",
        title: `No issue update for #${issue.number}`,
        detail: `${Math.floor((now - updated) / HOUR)} hours since the last GitHub issue update in ${issue.stage}.`,
        ...base,
      });
    }
  }
  return signals.sort(
    (a, b) =>
      ({ failure: 0, decision: 1, stalled: 2 })[a.kind] -
        { failure: 0, decision: 1, stalled: 2 }[b.kind] ||
      (a.issueNumber ?? 0) - (b.issueNumber ?? 0),
  );
}

export type DayActivity = {
  date: string;
  runs: number;
  failed: number;
  measuredTokens: number;
  unknownRuns: number;
};

export function activitySeries(
  runs: Run[],
  days: number,
  now = Date.now(),
): DayActivity[] {
  const count = Math.max(1, Math.min(30, Math.floor(days)));
  const today = new Date(now).toISOString().slice(0, 10);
  const start = Date.parse(`${today}T00:00:00.000Z`);
  const result: DayActivity[] = Array.from({ length: count }, (_, index) => ({
    date: new Date(start - (count - 1 - index) * 86400000)
      .toISOString()
      .slice(0, 10),
    runs: 0,
    failed: 0,
    measuredTokens: 0,
    unknownRuns: 0,
  }));
  const byDate = new Map(result.map((day) => [day.date, day]));
  for (const run of runs) {
    const timestamp = Date.parse(run.finishedAt);
    if (!Number.isFinite(timestamp) || timestamp > now) continue;
    const day = byDate.get(new Date(timestamp).toISOString().slice(0, 10));
    if (!day) continue;
    day.runs += 1;
    if (run.exitCode !== 0) day.failed += 1;
    if (run.tokens === null) day.unknownRuns += 1;
    else day.measuredTokens += run.tokens;
  }
  return result;
}

export const STAGES = [
  "waiting",
  "ready",
  "in-progress",
  "review",
  "test",
  "needs-manager",
  "merge-ready",
  "blocked",
  "done",
] as const;
export const ROLES = [
  "manager",
  "builder1",
  "builder2",
  "reviewer",
  "tester",
] as const;

export type Issue = {
  number: number;
  title: string;
  url: string;
  stage: string;
  builder: string;
  updatedAt: string;
  state: string;
  pr?: number;
  prUrl?: string;
  checks?: string;
};
export type Run = {
  runId: string;
  agent: string;
  issue: string;
  task: string;
  finishedAt: string;
  exitCode: number;
  tokens: number | null;
  model: string | null;
  attempt: number;
};
export type Snapshot = {
  mode: "live" | "simulation";
  generatedAt: string;
  campaign: string | null;
  spec: string | null;
  repo: string | null;
  armed: boolean;
  issues: Issue[];
  runs: Run[];
  warnings: string[];
  sources: {
    campaign: boolean;
    github: boolean;
    activity: boolean;
    manager: boolean;
  };
  links: { issues?: string; prs?: string; actions?: string; repo?: string };
};

export function metrics(data: Snapshot) {
  const open = data.issues.filter((issue) => issue.state === "OPEN");
  const counts = Object.fromEntries(
    STAGES.map((stage) => [
      stage,
      data.issues.filter((issue) => issue.stage === stage).length,
    ]),
  ) as Record<string, number>;
  const knownTokens = data.runs.reduce(
    (sum, run) => sum + (run.tokens ?? 0),
    0,
  );
  return {
    open: open.length,
    counts,
    mergeReady: counts["merge-ready"] ?? 0,
    blocked: counts.blocked ?? 0,
    measuredTokens: knownTokens,
    unknownRuns: data.runs.filter((run) => run.tokens === null).length,
    failedRuns: data.runs.filter((run) => run.exitCode !== 0).length,
    repeatRuns: data.runs.filter((run) => run.attempt > 1).length,
  };
}

export function demoSnapshot(): Snapshot {
  const repo = "https://github.com/example/atlas-product";
  const issue = (
    number: number,
    title: string,
    stage: string,
    builder: string,
    pr?: number,
  ): Issue => ({
    number,
    title,
    stage,
    builder,
    pr,
    url: `${repo}/issues/${number}`,
    prUrl: pr ? `${repo}/pull/${pr}` : undefined,
    checks: pr ? (stage === "merge-ready" ? "passing" : "pending") : undefined,
    updatedAt: new Date(Date.now() - number * 190000).toISOString(),
    state: stage === "done" ? "CLOSED" : "OPEN",
  });
  const now = Date.now();
  return {
    mode: "simulation",
    generatedAt: new Date().toISOString(),
    campaign: "product:7f3e2c91a440",
    spec: "specs/atlas.md",
    repo: "example/atlas-product",
    armed: true,
    issues: [
      issue(
        12,
        "Build account settings and validation",
        "in-progress",
        "builder1",
        21,
      ),
      issue(13, "Add report export", "review", "builder2", 22),
      issue(14, "Create onboarding flow", "merge-ready", "builder1", 23),
      issue(15, "Add audit trail", "waiting", "builder2"),
      issue(16, "Fix mobile navigation", "test", "builder2", 24),
      issue(
        17,
        "Investigate flaky smoke check",
        "needs-manager",
        "builder1",
        25,
      ),
      issue(18, "Set up product checks", "done", "builder1", 19),
    ],
    runs: [
      {
        runId: "demo-1",
        agent: "tester",
        issue: "16",
        task: "Acceptance checks for issue #16",
        finishedAt: new Date(now - 5 * 60000).toISOString(),
        exitCode: 0,
        tokens: 18420,
        model: "ollama-cloud/beam",
        attempt: 1,
      },
      {
        runId: "demo-2",
        agent: "reviewer",
        issue: "13",
        task: "Review PR #22",
        finishedAt: new Date(now - 21 * 60000).toISOString(),
        exitCode: 0,
        tokens: 24150,
        model: "ollama-cloud/beam",
        attempt: 1,
      },
      {
        runId: "demo-3",
        agent: "builder1",
        issue: "12",
        task: "Implement issue #12",
        finishedAt: new Date(now - 43 * 60000).toISOString(),
        exitCode: 0,
        tokens: 13080,
        model: "ollama-cloud/beam",
        attempt: 2,
      },
      {
        runId: "demo-4",
        agent: "manager",
        issue: "17",
        task: "Diagnose blocked check",
        finishedAt: new Date(now - 78 * 60000).toISOString(),
        exitCode: 1,
        tokens: null,
        model: null,
        attempt: 1,
      },
      {
        runId: "demo-5",
        agent: "builder2",
        issue: "16",
        task: "Implement issue #16",
        finishedAt: new Date(now - 105 * 60000).toISOString(),
        exitCode: 0,
        tokens: 11200,
        model: "ollama-cloud/beam",
        attempt: 1,
      },
    ],
    warnings: [],
    sources: { campaign: true, github: true, activity: true, manager: true },
    links: {
      repo,
      issues: `${repo}/issues`,
      prs: `${repo}/pulls`,
      actions: `${repo}/actions`,
    },
  };
}

export type GateState = "pass" | "fail" | "pending" | "missing" | "stale";
export type Verdict = {
  state: GateState;
  url?: string;
  at?: string;
  head?: string;
};
export type GateEvidence = {
  head: string;
  ci: GateState;
  review: Verdict;
  test: Verdict;
  factoryGate: GateState;
};
export type IssueEvidence = {
  source: "live" | "simulation";
  issueNumber: number;
  issueTitle: string;
  issueUrl: string;
  stage: string;
  prNumber?: number;
  prUrl?: string;
  blockedBy:
    { number: number; title: string; state: string; url: string }[] | null;
  gates: GateEvidence | null;
  retrievedAt: string;
};

export type IssueComment = {
  body?: string;
  author?: { login?: string };
  createdAt?: string;
  url?: string;
};
export type CheckRun = {
  name?: string;
  status?: string;
  conclusion?: string | null;
  app?: { slug?: string };
};
export type CommitStatus = { context?: string; state?: string };

function verdict(
  comments: IssueComment[],
  actor: string,
  kind: "REVIEW" | "TEST",
  head: string,
): Verdict {
  const latest = comments
    .filter(
      (comment) =>
        comment.author?.login === actor && comment.body?.startsWith(`${kind}:`),
    )
    .sort(
      (a, b) => Date.parse(b.createdAt ?? "") - Date.parse(a.createdAt ?? ""),
    )[0];
  if (!latest?.body) return { state: "missing" };
  const reportedHead = latest.body
    .split(/\r?\n/)
    .find((line) => /^Head: [0-9a-fA-F]{40}$/.test(line))
    ?.slice(6);
  const positive =
    kind === "REVIEW"
      ? latest.body.startsWith("REVIEW: APPROVED")
      : latest.body.startsWith("TEST: PASSED");
  const negative =
    kind === "REVIEW"
      ? latest.body.startsWith("REVIEW: CHANGES REQUESTED")
      : latest.body.startsWith("TEST: FAILED");
  const state: GateState =
    reportedHead !== head
      ? "stale"
      : positive
        ? "pass"
        : negative
          ? "fail"
          : "pending";
  return { state, url: latest.url, at: latest.createdAt, head: reportedHead };
}

export function summarizeGates(input: {
  head: string;
  actor: string;
  comments: IssueComment[];
  checks: CheckRun[];
  statuses: CommitStatus[];
}): GateEvidence {
  const verify = input.checks.filter(
    (check) => check.name === "verify" && check.app?.slug === "github-actions",
  );
  const ci: GateState = !verify.length
    ? "missing"
    : verify.some((check) =>
          ["failure", "cancelled", "timed_out", "action_required"].includes(
            check.conclusion ?? "",
          ),
        )
      ? "fail"
      : verify.every(
            (check) =>
              check.status === "completed" && check.conclusion === "success",
          )
        ? "pass"
        : "pending";
  const status = input.statuses.find(
    (item) => item.context === "factory-gates",
  );
  const factoryGate: GateState = !status
    ? "missing"
    : status.state === "success"
      ? "pass"
      : status.state === "failure" || status.state === "error"
        ? "fail"
        : "pending";
  return {
    head: input.head,
    ci,
    review: verdict(input.comments, input.actor, "REVIEW", input.head),
    test: verdict(input.comments, input.actor, "TEST", input.head),
    factoryGate,
  };
}

export function demoEvidence(issue: {
  number: number;
  title: string;
  url: string;
  stage: string;
  pr?: number;
  prUrl?: string;
}): IssueEvidence {
  const head = "a".repeat(40);
  const state =
    issue.stage === "merge-ready"
      ? "pass"
      : issue.stage === "needs-manager"
        ? "fail"
        : "pending";
  return {
    source: "simulation",
    issueNumber: issue.number,
    issueTitle: issue.title,
    issueUrl: issue.url,
    stage: issue.stage,
    prNumber: issue.pr,
    prUrl: issue.prUrl,
    blockedBy:
      issue.stage === "waiting"
        ? [
            {
              number: 12,
              title: "Build account settings and validation",
              state: "open",
              url: "https://github.com/example/atlas-product/issues/12",
            },
          ]
        : [],
    retrievedAt: new Date().toISOString(),
    gates: issue.pr
      ? {
          head,
          ci: state,
          review: {
            state:
              issue.stage === "merge-ready" || issue.stage === "test"
                ? "pass"
                : "missing",
            head:
              issue.stage === "merge-ready" || issue.stage === "test"
                ? head
                : undefined,
          },
          test: {
            state: issue.stage === "merge-ready" ? "pass" : "missing",
            head: issue.stage === "merge-ready" ? head : undefined,
          },
          factoryGate: issue.stage === "merge-ready" ? "pass" : "pending",
        }
      : null,
  };
}

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import {
  summarizeGates,
  type CheckRun,
  type CommitStatus,
  type IssueComment,
  type IssueEvidence,
} from "../../../../lib/gates";

export const dynamic = "force-dynamic";
const exec = promisify(execFile);
const config = path.join(homedir(), ".config", "briefing-agents");

async function setting(name: string) {
  try {
    return (await readFile(path.join(config, name), "utf8")).trim();
  } catch {
    return null;
  }
}
async function gh<T>(args: string[]): Promise<T> {
  const { stdout } = await exec("gh", args, {
    timeout: 15000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  return JSON.parse(stdout) as T;
}

type GhIssue = {
  number: number;
  title: string;
  url: string;
  labels: { name: string }[];
  comments: IssueComment[];
};
type GhPr = { number: number; url: string; body: string; headRefOid: string };

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ number: string }> },
) {
  const { number: rawNumber } = await context.params;
  const rawPr = request.nextUrl.searchParams.get("pr");
  if (
    !/^[1-9]\d*$/.test(rawNumber) ||
    (rawPr !== null && !/^[1-9]\d*$/.test(rawPr))
  )
    return NextResponse.json(
      { error: "Invalid issue or PR number." },
      { status: 400 },
    );
  const [repo, campaign] = await Promise.all([
    setting("repo-slug"),
    setting("campaign-label"),
  ]);
  if (
    !repo ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ||
    !campaign ||
    !/^product:[0-9a-f]{12}$/.test(campaign)
  )
    return NextResponse.json(
      { error: "No active product campaign." },
      { status: 503 },
    );
  try {
    const issue = await gh<GhIssue>([
      "issue",
      "view",
      rawNumber,
      "--repo",
      repo,
      "--json",
      "number,title,url,labels,comments",
    ]);
    if (!issue.labels.some((label) => label.name === campaign))
      return NextResponse.json(
        { error: "Issue is outside the active campaign." },
        { status: 404 },
      );
    const evidence: IssueEvidence = {
      source: "live",
      issueNumber: issue.number,
      issueTitle: issue.title,
      issueUrl: issue.url,
      stage:
        issue.labels
          .find((label) => label.name.startsWith("factory:"))
          ?.name.slice(8) ?? "unlabeled",
      retrievedAt: new Date().toISOString(),
      blockedBy: null,
      gates: null,
    };
    try {
      const blockers = await gh<
        { number: number; title: string; state: string; html_url: string }[]
      >([
        "api",
        `repos/${repo}/issues/${rawNumber}/dependencies/blocked_by?per_page=100`,
      ]);
      evidence.blockedBy = blockers.map((blocker) => ({
        number: blocker.number,
        title: blocker.title,
        state: blocker.state,
        url: blocker.html_url,
      }));
    } catch {
      /* Dependency endpoint may be unavailable; keep this state unknown. */
    }
    if (rawPr) {
      const pr = await gh<GhPr>([
        "pr",
        "view",
        rawPr,
        "--repo",
        repo,
        "--json",
        "number,url,body,headRefOid",
      ]);
      const linksIssue = new RegExp(
        `(^|\\W)(?:closes|fixes|resolves)\\s+#${rawNumber}(?!\\d)`,
        "im",
      ).test(pr.body || "");
      if (!linksIssue || !/^[0-9a-fA-F]{40}$/.test(pr.headRefOid))
        return NextResponse.json(
          { error: "PR does not link this issue or has no valid head." },
          { status: 400 },
        );
      const [actor, checks, statuses] = await Promise.all([
        gh<{ login: string }>(["api", "user"]),
        gh<{ check_runs: CheckRun[] }>([
          "api",
          `repos/${repo}/commits/${pr.headRefOid}/check-runs?per_page=100`,
        ]),
        gh<{ statuses: CommitStatus[] }>([
          "api",
          `repos/${repo}/commits/${pr.headRefOid}/status`,
        ]),
      ]);
      evidence.prNumber = pr.number;
      evidence.prUrl = pr.url;
      evidence.gates = summarizeGates({
        head: pr.headRefOid,
        actor: actor.login,
        comments: issue.comments ?? [],
        checks: checks.check_runs ?? [],
        statuses: statuses.statuses ?? [],
      });
    }
    return NextResponse.json(evidence, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Could not read current issue evidence from GitHub." },
      { status: 503 },
    );
  }
}

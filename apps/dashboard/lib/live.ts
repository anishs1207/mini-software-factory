import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { Issue, Run, Snapshot } from "./factory";

const exec = promisify(execFile);
const config = path.join(homedir(), ".config", "briefing-agents");
const usage = path.resolve(
  process.cwd(),
  "..",
  "..",
  ".local-evidence",
  "usage",
);
const slugPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

async function configValue(name: string) {
  try {
    return (await readFile(path.join(config, name), "utf8")).trim();
  } catch {
    return null;
  }
}

async function ghJson<T>(args: string[]): Promise<T> {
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
  updatedAt: string;
  state: string;
};
type GhPr = {
  number: number;
  url: string;
  body: string;
  state: string;
  statusCheckRollup?: { name?: string; conclusion?: string; status?: string }[];
};

function prForIssue(prs: GhPr[], number: number) {
  return prs.find((pr) =>
    new RegExp(
      `(^|\\W)(?:closes|fixes|resolves)\\s+#${number}(?!\\d)`,
      "im",
    ).test(pr.body || ""),
  );
}

export async function liveSnapshot(): Promise<Snapshot> {
  const [campaign, spec, rawRepo, armed] = await Promise.all([
    configValue("campaign-label"),
    configValue("spec-path"),
    configValue("repo-slug"),
    configValue("queue-armed"),
  ]);
  const repo = rawRepo && slugPattern.test(rawRepo) ? rawRepo : null;
  const warnings: string[] = [];
  const result: Snapshot = {
    mode: "live",
    generatedAt: new Date().toISOString(),
    campaign,
    spec,
    repo,
    armed: !!campaign && armed === campaign,
    issues: [],
    runs: [],
    warnings,
    sources: {
      campaign: !!campaign && !!repo,
      github: false,
      activity: false,
      manager: false,
    },
    links: repo
      ? {
          repo: `https://github.com/${repo}`,
          issues: `https://github.com/${repo}/issues`,
          prs: `https://github.com/${repo}/pulls`,
          actions: `https://github.com/${repo}/actions`,
        }
      : {},
  };
  if (!repo || !campaign)
    warnings.push(
      "No active campaign selected. Run start-campaign.sh on the factory host to connect live GitHub work.",
    );
  if (campaign && !result.armed)
    warnings.push("The selected campaign is not armed for queue dispatch.");
  if (process.platform === "linux") {
    try {
      await access(path.join(config, "credentials.env"));
      result.sources.manager = true;
    } catch {
      /* Manager is unavailable until credentials are configured. */
    }
  }

  if (repo && campaign) {
    try {
      const [issues, prs] = await Promise.all([
        ghJson<GhIssue[]>([
          "issue",
          "list",
          "--repo",
          repo,
          "--state",
          "all",
          "--label",
          campaign,
          "--limit",
          "500",
          "--json",
          "number,title,url,labels,updatedAt,state",
        ]),
        ghJson<GhPr[]>([
          "pr",
          "list",
          "--repo",
          repo,
          "--state",
          "all",
          "--limit",
          "500",
          "--json",
          "number,url,body,state,statusCheckRollup",
        ]),
      ]);
      result.issues = issues.map((item): Issue => {
        const labels = item.labels.map((label) => label.name);
        const pr = prForIssue(prs, item.number);
        const checks = pr?.statusCheckRollup?.filter(
          (check) => check.name === "verify",
        );
        return {
          number: item.number,
          title: item.title,
          url: item.url,
          state: item.state,
          updatedAt: item.updatedAt,
          stage:
            labels.find((label) => label.startsWith("factory:"))?.slice(8) ??
            "unlabeled",
          builder:
            labels.find((label) => label.startsWith("agent:"))?.slice(6) ??
            "unassigned",
          pr: pr?.number,
          prUrl: pr?.url,
          checks: checks?.length
            ? checks.some((check) =>
                [
                  "FAILURE",
                  "CANCELLED",
                  "TIMED_OUT",
                  "ACTION_REQUIRED",
                ].includes(check.conclusion ?? ""),
              )
              ? "failing"
              : checks.every((check) => check.conclusion === "SUCCESS")
                ? "passing"
                : "pending"
            : pr
              ? "unknown"
              : undefined,
        };
      });
      result.sources.github = true;
    } catch {
      warnings.push(
        "GitHub could not be read. Check gh authentication and repository access on this host.",
      );
    }
  }
  try {
    const names = (await readdir(usage))
      .filter((name) => name.endsWith(".activity.json"))
      .sort()
      .reverse()
      .slice(0, 500);
    const records = await Promise.all(
      names.map(async (name) => {
        try {
          return JSON.parse(
            await readFile(path.join(usage, name), "utf8"),
          ) as Record<string, unknown>;
        } catch {
          return null;
        }
      }),
    );
    result.runs = records
      .filter(
        (record): record is Record<string, unknown> =>
          !!record && record.activity_type === "agent_run",
      )
      .map((record): Run => {
        const tokens =
          typeof record.tokens === "object" && record.tokens !== null
            ? (record.tokens as Record<string, unknown>)
            : {};
        return {
          runId: String(record.run_id ?? "unknown"),
          agent: String(record.agent ?? "unknown"),
          issue: String(record.issue ?? ""),
          task: String(record.task ?? ""),
          finishedAt: String(record.finished_at ?? ""),
          exitCode: Number(record.exit_code ?? 0),
          tokens: typeof tokens.total === "number" ? tokens.total : null,
          model: typeof record.model === "string" ? record.model : null,
          attempt: Number(record.attempt ?? 1),
        };
      });
    result.sources.activity = result.runs.length > 0;
  } catch {
    warnings.push(
      "No local activity records found yet. Run a factory agent to populate usage metrics.",
    );
  }
  return result;
}

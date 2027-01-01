export const statuses = [
  "SPEC_RECEIVED",
  "PLANNING",
  "IMPLEMENTING",
  "PR_PENDING",
  "PR_CREATED",
  "VERIFYING",
  "APPROVED",
  "CHANGES_REQUESTED",
  "REVISING",
  "PR_UPDATED",
  "BLOCKED",
] as const;

export type Status = (typeof statuses)[number];
export type Task = {
  id: string;
  title: string;
  specification: string;
  acceptanceCriteria: string[];
  status: Status;
  builder: string | null;
  verifier: string | null;
  branch: string | null;
  workspace: string | null;
  prUrl: string | null;
  findings: string[];
  attempts: number;
  createdAt: string;
  updatedAt: string;
  result: string | null;
};
export type Registry = {
  updatedAt: string;
  concurrencyLimit: number;
  tasks: Task[];
};
export type Snapshot = {
  registry: Registry | null;
  error: string | null;
  checkedAt: string;
};
export type Group =
  "Queued" | "Building" | "Verification" | "Approved" | "Blocked";

export const groups: Group[] = [
  "Queued",
  "Building",
  "Verification",
  "Approved",
  "Blocked",
];
export const labels: Record<Status, string> = {
  SPEC_RECEIVED: "Spec received",
  PLANNING: "Planning",
  IMPLEMENTING: "Implementing",
  PR_PENDING: "PR pending",
  PR_CREATED: "PR created",
  VERIFYING: "Verifying",
  APPROVED: "Approved",
  CHANGES_REQUESTED: "Changes requested",
  REVISING: "Revising",
  PR_UPDATED: "PR updated",
  BLOCKED: "Blocked",
};

export function groupFor(status: Status): Group {
  if (status === "APPROVED") return "Approved";
  if (status === "BLOCKED") return "Blocked";
  if (["SPEC_RECEIVED", "PLANNING"].includes(status)) return "Queued";
  if (["PR_CREATED", "VERIFYING", "PR_UPDATED"].includes(status))
    return "Verification";
  return "Building";
}

export function summarize(tasks: Task[]) {
  const counts = Object.fromEntries(
    groups.map((group) => [group, 0]),
  ) as Record<Group, number>;
  for (const task of tasks) counts[groupFor(task.status)]++;
  const approved = counts.Approved;
  return {
    counts,
    active: counts.Building + counts.Verification,
    attention: tasks.filter(
      (task) =>
        task.status === "BLOCKED" || task.status === "CHANGES_REQUESTED",
    ),
    firstPass: approved
      ? Math.round(
          (tasks.filter(
            (task) => task.status === "APPROVED" && task.attempts === 1,
          ).length /
            approved) *
            100,
        )
      : null,
    retries: tasks.reduce(
      (total, task) => total + Math.max(0, task.attempts - 1),
      0,
    ),
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === "string")
  );
}

function date(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function validPrUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^https:\/\/github\.com\/[^/\s?#]+\/[^/\s?#]+\/pull\/[1-9]\d*$/.test(value)
  );
}

export function parseRegistry(value: unknown): Registry {
  if (
    !record(value) ||
    !date(value.updatedAt) ||
    !Number.isSafeInteger(value.concurrencyLimit) ||
    Number(value.concurrencyLimit) < 1 ||
    !Array.isArray(value.tasks)
  ) {
    throw new Error(
      "Registry needs updatedAt, a positive concurrencyLimit, and a tasks array.",
    );
  }
  const ids = new Set<string>();
  for (const task of value.tasks) {
    if (
      !record(task) ||
      typeof task.id !== "string" ||
      !task.id.trim() ||
      ids.has(task.id) ||
      typeof task.title !== "string" ||
      !task.title.trim() ||
      typeof task.specification !== "string" ||
      !strings(task.acceptanceCriteria) ||
      !statuses.includes(task.status as Status) ||
      !strings(task.findings) ||
      !Number.isSafeInteger(task.attempts) ||
      Number(task.attempts) < 0 ||
      Number(task.attempts) > 3 ||
      !date(task.createdAt) ||
      !date(task.updatedAt) ||
      Date.parse(task.updatedAt) < Date.parse(task.createdAt) ||
      !["builder", "verifier", "branch", "workspace", "result"].every(
        (key) => task[key] === null || typeof task[key] === "string",
      ) ||
      !(task.prUrl === null || validPrUrl(task.prUrl))
    ) {
      throw new Error(
        "Invalid task: check unique IDs, lifecycle status, timestamps, attempts (0–3), and GitHub PR URLs.",
      );
    }
    ids.add(task.id);
  }
  return value as Registry;
}

export function demoRegistry(): Registry {
  const now = Date.now();
  const examples: [string, Status, string | null, number][] = [
    ["Add workspace authentication", "IMPLEMENTING", "builder-014", 1],
    ["Build the billing settings page", "VERIFYING", "builder-013", 1],
    ["Connect the notification service", "CHANGES_REQUESTED", "builder-016", 2],
    ["Export project activity as CSV", "PLANNING", null, 0],
    ["Add usage limits to the API", "BLOCKED", "builder-011", 3],
    ["Create the project onboarding flow", "APPROVED", "builder-010", 1],
    ["Add team invitation emails", "APPROVED", "builder-009", 2],
    ["Set up project health checks", "APPROVED", "builder-008", 1],
  ];
  return {
    updatedAt: new Date(now).toISOString(),
    concurrencyLimit: 4,
    tasks: examples.map(([title, status, builder, attempts], index) => ({
      id: `TASK-${String(14 - index).padStart(3, "0")}`,
      title,
      status,
      builder,
      attempts,
      specification: `Implement ${title.toLowerCase()} with validation, error handling, and regression coverage.`,
      acceptanceCriteria: [
        "The requested flow works end to end.",
        "Error and empty states are covered.",
        "Tests, lint, and type checks pass.",
      ],
      verifier: [
        "VERIFYING",
        "APPROVED",
        "CHANGES_REQUESTED",
        "BLOCKED",
      ].includes(status)
        ? `reviewer-${14 - index}`
        : null,
      branch: builder ? `agent/task-${14 - index}` : null,
      workspace: builder ? `/worktrees/task-${14 - index}` : null,
      prUrl: null,
      findings:
        status === "BLOCKED"
          ? [
              "Three attempts exhausted. The API integration still fails its acceptance checks.",
            ]
          : status === "CHANGES_REQUESTED"
            ? [
                "Retry delivery when the notification provider returns a temporary error.",
              ]
            : [],
      createdAt: new Date(now - (index + 2) * 3600000).toISOString(),
      updatedAt: new Date(now - (index + 1) * 240000).toISOString(),
      result:
        status === "APPROVED"
          ? "Independent verification passed. Ready for human review and merge."
          : null,
    })),
  };
}

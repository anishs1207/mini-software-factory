# Factory Control dashboard

The dashboard monitors the active Mini Software Factory campaign. It runs as a separate Next.js process and reads the factory's existing state. It does not start the queue or agent services.

## Run locally on the factory host

Use Node.js 26.14 or newer. From the repository root, install dependencies with `npm ci`, then run `npm run dev --workspace dashboard`. Open [http://localhost:3001](http://localhost:3001). The app binds to `127.0.0.1` because manager chat can ask Hermes to act with the factory's credentials. For remote use, connect through an authenticated SSH tunnel to port 3001.

Live mode reads `~/.config/briefing-agents/{campaign-label,spec-path,repo-slug,queue-armed}`, GitHub issues and PRs through the local `gh` CLI, and up to 500 recent `.local-evidence/usage/*.activity.json` records. It needs the same authenticated VM user as the factory. The app distinguishes unavailable data from a real zero, shows source status, and explains how to connect a campaign. It refreshes every 30 seconds; Refresh forces another read. No credentials or raw usage files are returned to the browser.

Manager chat invokes `apps/agents/dashboard-manager-turn.sh` on the factory host. Each request uses the shared Beam slot, resumes the dashboard chat session when possible, and writes an activity record. A dashboard chat turn can create or change GitHub work because it is a real manager request. The script needs the existing Hermes, Python, jq, flock, and factory credential setup. Chat is available only when this app runs alongside `apps/agents` on a configured Linux factory host. The chat API requires a same-origin request. Do not expose this local operator app directly to the network.

Simulation mode uses clearly marked example data and contextual scripted manager replies; it never calls Hermes or GitHub. Operators can select a pipeline stage to filter the issue list, search by issue, PR, or owner, sort by priority or recency, and reveal closed work. Attention items lead to the relevant issue or PR. Agent usage shows measured tokens, repeat dispatches, failed turns, and unknown usage separately.

## Operational evidence

The operations watch flags open issues with failing `verify` CI, human or manager decisions, and issues in active stages with no GitHub issue update for 24 hours. These are inspection prompts, not a replacement for the queue's gate logic. The activity chart shows completed runs and failed turns by UTC day over 7 or 14 days. It reads only the latest 500 local activity files, so a long campaign may have partial trend history and totals may span campaigns.

Choose **Inspect evidence** on an issue to fetch its current builder PR head, the `verify` check, the latest trusted reviewer and tester verdicts, and the `factory-gates` commit status. Verdicts pass only when their `Head:` line matches the current PR head. The inspector shows its fetch time and provides **Recheck** for a fresh read before a merge decision. It also shows GitHub blocking issues when available. It does not expose raw issue comments, credentials, or usage files. The inspector is read-only; the human owner still reviews and merges on GitHub.

Dashboard checks: `npm test --workspace dashboard`, `npm run lint --workspace dashboard`, `npm run check-types --workspace dashboard`, and `npm run build --workspace dashboard`.

The direction follows the shift from usage-only charts toward reviewable work: [Factory Workstreams](https://docs.factory.com/workstreams/tasks) groups tasks by human attention and exposes PR checks, while [Factory Agent Effectiveness](https://docs.factory.com/agent-effectiveness/overview) links sessions to issues and shipped artifacts. [LangSmith monitoring](https://docs.langchain.com/langsmith/alerts) uses explicit thresholds for run errors, count, latency, and cost. This dashboard implements issue-linked evidence and local run health because this factory records them. Future cost, latency, delivery-speed, and alert metrics need durable campaign attribution, pricing, and release telemetry first; the UI does not invent them.

# Factory Control dashboard

The dashboard monitors the active Mini Software Factory campaign. It runs as a separate Next.js process and reads the factory's existing state. It does not start the queue or agent services.

## Run locally on the factory host

Use Node.js 26.14 or newer. From the repository root, install dependencies with `npm ci`, then run `npm run dev --workspace dashboard`. Open [http://localhost:3001](http://localhost:3001). The app binds to `127.0.0.1` because manager chat can ask Hermes to act with the factory's credentials. For remote use, connect through an authenticated SSH tunnel to port 3001.

Live mode reads `~/.config/briefing-agents/{campaign-label,spec-path,repo-slug,queue-armed}`, GitHub issues and PRs through the local `gh` CLI, and up to 500 recent `.local-evidence/usage/*.activity.json` records. It needs the same authenticated VM user as the factory. The app distinguishes unavailable data from a real zero, shows source status, and explains how to connect a campaign. It refreshes every 30 seconds; Refresh forces another read. No credentials or raw usage files are returned to the browser.

Manager chat invokes `apps/agents/dashboard-manager-turn.sh` on the factory host. Each request uses the shared Beam slot, resumes the dashboard chat session when possible, and writes an activity record. A dashboard chat turn can create or change GitHub work because it is a real manager request. The script needs the existing Hermes, Python, jq, flock, and factory credential setup. Chat is available only when this app runs alongside `apps/agents` on a configured Linux factory host. The chat API requires a same-origin request. Do not expose this local operator app directly to the network.

Simulation mode uses clearly marked example data and contextual scripted manager replies; it never calls Hermes or GitHub. Operators can select a pipeline stage to filter the issue list, search by issue, PR, or owner, sort by priority or recency, and reveal closed work. Attention items lead to the relevant issue or PR. Agent usage shows measured tokens, repeat dispatches, failed turns, and unknown usage separately.

Dashboard checks: `npm test --workspace dashboard`, `npm run lint --workspace dashboard`, `npm run check-types --workspace dashboard`, and `npm run build --workspace dashboard`.

The design includes features that match this factory's evidence sources: workstream status and human action queues inspired by [Factory Workstreams](https://docs.factory.com/workstreams/overview), and per-agent usage and output context inspired by [Factory Analytics](https://factory.com/product/analytics). It does not estimate costs or agent effectiveness because this factory does not record prices or a defensible baseline.

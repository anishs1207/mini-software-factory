# Factory checks

These tests exercise bootstrap, queue policy, usage reporting, and release mechanics. They do not prescribe a product architecture or acceptance suite. Each product's builder supplies `product-check.sh` in its PR. The reviewer and tester compare that script and its results with the selected spec and issue acceptance criteria.

Each product supplies its own independent checks without changing the factory tests.

The `verify` GitHub Actions job runs on pull requests and pushes to `main`, checking patch whitespace only. Run `apps/agents/ci-check.sh` locally for the factory checks. It parses shell scripts, compiles Python files, and runs the factory tests, including watchdog and usage accounting fixtures. The archived example's `product-check.sh` can also be run locally; it installs locked dependencies, lints, type checks, runs unit tests, builds the Next.js standalone server, and checks generated static assets. Run `npm ci`, `npm run build`, `npm run lint`, `npm run check-types`, and `npm test --workspace apps/code-review` locally for the npm workspace.

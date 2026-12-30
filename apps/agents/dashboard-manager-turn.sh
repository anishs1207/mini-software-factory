#!/usr/bin/env bash
# One dashboard manager turn; stdin is the user request and stdout is Hermes output.
set -Eeuo pipefail
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
credentials="$HOME/.config/briefing-agents/credentials.env"
[[ -f "$credentials" ]] || { echo 'Manager credentials are not configured on this host.' >&2; exit 1; }
export PATH="$HOME/.npm-global/bin:$HOME/.local/bin:$HOME/.hermes/bin:$PATH"
set -a
source "$credentials"
set +a
config="$HOME/.config/briefing-agents"
if [[ -f "$config/repo-slug" ]]; then
  export GH_REPO="$(cat "$config/repo-slug")"
fi
usage_dir="$repo_dir/.local-evidence/usage"
mkdir -p "$usage_dir"
chmod 700 "$repo_dir/.local-evidence" "$usage_dir"
umask 077
exec 9>"$usage_dir/dashboard-manager.lock"
flock -w 10 9 || { echo 'Another dashboard manager turn is in progress.' >&2; exit 1; }
prompt="$(mktemp)"
trap 'rm -f "$prompt"' EXIT
cat > "$prompt"
[[ -s "$prompt" ]] || { echo 'Empty manager request.' >&2; exit 2; }
if grep -Eq '^[[:space:]]*implement[[:space:]]+' "$prompt"; then unset GH_REPO; fi
run_id="$(date -u +%Y%m%dT%H%M%SZ)-manager-dashboard-$$"
started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
resume=()
session_file="$usage_dir/dashboard-manager.session"
if [[ -s "$session_file" ]]; then
  session_ref="$(cat "$session_file")"
  [[ "$session_ref" =~ ^[A-Za-z0-9_-]+$ ]] && resume=(--resume "$session_ref")
fi
cd "$repo_dir"
if bash "$repo_dir/apps/agents/beam-slot.sh" hermes -p manager --usage-file "$usage_dir/$run_id.hermes.json" \
  chat --toolsets coding --oneshot --query-file "$prompt" "${resume[@]}"; then
  result=0
else
  result=$?
fi
finished_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 "$repo_dir/apps/agents/activity.py" record \
  --usage-dir "$usage_dir" --run-id "$run_id" --agent manager \
  --task 'Dashboard manager chat' --purpose manager_conversation \
  --source-stage dashboard-chat --started-at "$started_at" --finished-at "$finished_at" --exit-code "$result"
if [[ -f "$usage_dir/$run_id.hermes.json" ]]; then
  session_id="$(jq -er '.session_id | select(type == "string" and length > 0)' "$usage_dir/$run_id.hermes.json" 2>/dev/null || true)"
  if [[ "$session_id" =~ ^[A-Za-z0-9_-]+$ ]]; then printf '%s\n' "$session_id" > "$session_file"; fi
fi
exit "$result"

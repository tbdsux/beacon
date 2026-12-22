#!/usr/bin/env bash
# Posts a deploy annotation to Beacon. All input comes from environment variables (see action.yml),
# so a commit message is never run as code. Needs curl and jq, which GitHub's runners include.
set -euo pipefail

fail() {
  echo "::error title=Beacon deploy::$1"
  exit 1
}

command -v jq >/dev/null || fail "jq is not installed on this runner."
[[ "${BEACON_URL:-}" =~ ^https?://[^[:space:]]+$ ]] ||
  fail "url must start with https:// or http://."
# Also keeps quotes and line breaks out of the curl config below.
[[ "${BEACON_API_KEY:-}" =~ ^bcn_[A-Za-z0-9_-]+$ ]] ||
  fail "api-key is empty or not a Beacon API key. Is the secret available to this workflow?"
[[ -n "${BEACON_WEBSITE_ID:-}" ]] || fail "website-id is empty."

event="${GITHUB_EVENT_PATH:-/dev/null}"
# After a workflow_run event GITHUB_SHA is the default branch, not the commit that was deployed.
sha=$(jq -r '.workflow_run.head_sha // empty' "$event")
sha="${sha:-${GITHUB_SHA:-}}"
title="${BEACON_TITLE:-${sha:0:7}}"
[[ -n "$title" ]] || fail "title is empty and there is no commit to name the deploy after."

description="${BEACON_DESCRIPTION:-}"

if [[ -z "$description" ]]; then
  description=$(jq -r '(.workflow_run // .).head_commit.message // empty | split("\n")[0]' "$event")
fi

# Only push events carry the message; for the rest, ask the checkout if there is one.
if [[ -z "$description" && -n "$sha" ]]; then
  description=$(git log -1 --format=%s "$sha" -- 2>/dev/null || true)
fi

# Beacon counts UTF-16 units, where an emoji is two.
payload=$(
  jq --null-input --compact-output --ascii-output \
    --arg websiteId "$BEACON_WEBSITE_ID" --arg title "$title" --arg description "$description" '
    def clip($max): .[:$max]
      | until((explode | map(if . > 65535 then 2 else 1 end) | add // 0) <= $max; .[:-1]);
    {$websiteId, title: ($title | clip(200)), description: ($description | clip(2000)), category: "deploy"}'
)

# The key goes through stdin, since other processes can read a command's arguments. Without
# retries: a request that timed out may have been saved, and a second one would split the deploy.
response=$(
  printf 'header = "Authorization: Bearer %s"\n' "$BEACON_API_KEY" |
    curl --config - --silent --show-error --max-time 30 \
      --header "Content-Type: application/json" --data-binary "$payload" \
      --write-out '\n%{http_code}' --url "${BEACON_URL%/}/api/v1/annotations"
) || fail "Could not reach Beacon."

status="${response##*$'\n'}"

if [[ "$status" != 201 ]]; then
  # On one line, so nothing in the answer can start a workflow command.
  reason=$(jq -r '.error | strings' <<<"${response%$'\n'*}" 2>/dev/null | tr -d '\r\n' | cut -c1-200 || true)
  fail "Beacon answered $status${reason:+: $reason}."
fi

echo "Marked the deploy in Beacon."

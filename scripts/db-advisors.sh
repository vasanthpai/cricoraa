#!/usr/bin/env bash
# Supabase's database checks (security and performance, `supabase issues`) on the local database
# after the migrations. Fails on any warning or critical issue that isn't accepted below, so a
# migration that leaves a table open or a policy slow is caught in its PR (docs/testing.md).
set -euo pipefail

# Accepted, with the reason. Remove an entry once it is fixed.
#   multiple_permissive_policies: several policies on one table, each simple to read and test
#   (owner, team managers, the player). Merging them is a security change of its own; the cost
#   is small at our size. Look again before the first big tournament.
ACCEPTED='["multiple_permissive_policies"]'

report=$(supabase issues --severity warning --output-format json)
found=$(jq -r --argjson ok "$ACCEPTED" \
  '.issues[] | select(.id as $id | $ok | index($id) | not) | "\(.severity) \(.id): \(.title)"' \
  <<<"$report")
accepted=$(jq -r --argjson ok "$ACCEPTED" \
  '[.issues[] | select(.id as $id | $ok | index($id)) | .id] | join(", ")' <<<"$report")

echo "Accepted (see scripts/db-advisors.sh): ${accepted:-none}"
if [ -n "$found" ]; then
  echo "Database checks found:"
  echo "$found"
  echo "Details: supabase issues --severity warning"
  exit 1
fi
echo "Nothing else."

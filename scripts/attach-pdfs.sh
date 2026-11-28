#!/usr/bin/env bash
# Attaches the earlier invoice PDFs in the given folder(s) to the production register.
#   DATABASE_URL="…" scripts/attach-pdfs.sh [--dry-run] <folder>...
# Without DATABASE_URL in the environment the production value is pulled from Vercel into a
# temporary file (deleted on exit); that only works while the variable is not marked Sensitive.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "${DATABASE_URL:-}" ]; then
  exec node_modules/.bin/tsx scripts/attach-pdfs.ts "$@"
fi
if [ ! -f .vercel/project.json ]; then
  vercel link --yes --project "${VERCEL_PROJECT:-company-fakture}" --scope "${VERCEL_SCOPE:-faruksmajic-7232s-projects}" 1>&2
fi
envfile="$(mktemp)"
trap 'rm -f "$envfile"' EXIT
# CLI messages go to stderr so a failure is visible; the file itself is never printed.
vercel env pull "$envfile" --environment=production --yes 1>&2
if ! grep -qE '^(DATABASE_URL|POSTGRES_URL)="?postgres' "$envfile"; then
  echo "The production database URL is Sensitive on Vercel and cannot be pulled." >&2
  echo "Copy the connection string from Vercel -> Storage -> Neon and run:" >&2
  echo '  DATABASE_URL="$(pbpaste)" npm run attach-pdfs -- <folder>' >&2
  exit 1
fi
node --env-file="$envfile" node_modules/.bin/tsx scripts/attach-pdfs.ts "$@"

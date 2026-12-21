#!/usr/bin/env bash
# Backup restore drill for the example Worker's D1 database (docs/operations.md, chapter 11).
#
#   1. export the database with `wrangler d1 export`                (the backup)
#   2. count the rows in every table of the source                  (what the backup must contain)
#   3. restore the dump into a scratch local database               (the same command a real restore uses)
#   4. run scripts/restore-drill.check.ts against a second throwaway copy in the Workers runtime:
#      row counts, audit chain, today's migrations on top, /healthz
#   5. print how long it took: that is your real recovery time for this database
#
# Safe by default: the source is the LOCAL database (.wrangler/state) and every write goes to a temporary
# directory. Nothing remote is touched unless you pass BOTH --remote and --yes-read-production, and even then
# the remote database is only read (export and SELECT COUNT); the restore is always local.
#
# Usage:
#   scripts/restore-drill.sh                                   # local database
#   scripts/restore-drill.sh --remote --yes-read-production    # export production, restore locally
#   scripts/restore-drill.sh --keep                            # keep the temp dir (it holds personal data: delete it)
set -euo pipefail

DB="secure-mvp-example"
SOURCE="--local"
CONFIRMED=0
KEEP=0
for arg in "$@"; do
  case "$arg" in
    --remote) SOURCE="--remote" ;;
    --yes-read-production) CONFIRMED=1 ;;
    --keep) KEEP=1 ;;
    --db=*) DB="${arg#--db=}" ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done
if [[ "$SOURCE" == "--remote" && "$CONFIRMED" != 1 ]]; then
  echo "Refusing: --remote reads production data. Add --yes-read-production if that is what you mean." >&2
  exit 2
fi

cd "$(dirname "$0")/.."
umask 077 # the dump holds personal data: readable by you only
WORK="$(mktemp -d "${TMPDIR:-/tmp}/restore-drill.XXXXXX")"
cleanup() { if [[ "$KEEP" == 1 ]]; then echo "kept: $WORK (delete it when done)"; else rm -rf "$WORK"; fi; }
trap cleanup EXIT
started=$(date +%s)
wr() { npx --no-install wrangler "$@"; }

echo "1/4 export $DB ($SOURCE)"
wr d1 export "$DB" "$SOURCE" --output "$WORK/backup.sql" >/dev/null
[[ -s "$WORK/backup.sql" ]] || { echo "export is empty" >&2; exit 1; }

echo "2/4 count rows in the source"
# Read-only queries. sqlite_ and _cf_ tables are internal to D1 and not part of the export.
tables_json=$(wr d1 execute "$DB" "$SOURCE" --json --command \
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name")
# One row, one column per table: SELECT (SELECT COUNT(*) FROM "a") AS "a", ...
count_sql=$(node -e '
  const rows = JSON.parse(process.argv[1])[0].results;
  if (!rows.length) process.exit(1);
  const q = (n) => `"${n.replace(/"/g, "\"\"")}"`;
  console.log("SELECT " + rows.map((r) => `(SELECT COUNT(*) FROM ${q(r.name)}) AS ${q(r.name)}`).join(", "));
' "$tables_json")
row_counts() { node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{const r=JSON.parse(s);if(!Array.isArray(r))throw new Error(s);console.log(JSON.stringify(r[0].results[0]))})'; }
wr d1 execute "$DB" "$SOURCE" --json --command "$count_sql" | row_counts > "$WORK/counts.json"
echo "    $(cat "$WORK/counts.json")"

echo "3/4 restore into a scratch local database"
wr d1 execute "$DB" --local --persist-to "$WORK/scratch" --file "$WORK/backup.sql" >/dev/null
restored=$(wr d1 execute "$DB" --local --persist-to "$WORK/scratch" --json --command "$count_sql" | row_counts)
if [[ "$restored" != "$(cat "$WORK/counts.json")" ]]; then
  echo "row counts differ after restore: $restored" >&2
  exit 1
fi
echo "    row counts match"

echo "4/4 check the restored data in the Workers runtime"
RESTORE_SQL_FILE="$WORK/backup.sql" EXPECTED_COUNTS_FILE="$WORK/counts.json" \
  npx --no-install vitest run --config vitest.restore.config.ts

echo "restore drill passed in $(( $(date +%s) - started ))s. Write this time down (chapter 11)."

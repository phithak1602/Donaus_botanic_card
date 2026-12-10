#!/usr/bin/env bash
# Apply the database/migrations/NNN_*.sql files a database does not have yet, in number order.
# A file counts as applied when its schema_version value (the INSERT … schema_version line) is in the table.
#   tools/apply-migrations.sh <db_name> [mysql args…]
#   e.g. tools/apply-migrations.sh botanic_card_quest -u root -p
# MYSQL=/path/to/mysql overrides the client (default: mysql on PATH, else XAMPP's).
# Never imports schema.sql/seed.sql: for a database that is already in use (CLAUDE.md).
set -euo pipefail
DB="${1:?usage: tools/apply-migrations.sh <db_name> [mysql args…]}"
shift
MYSQL="${MYSQL:-$(command -v mysql || echo /c/xampp/mysql/bin/mysql.exe)}"
if [ "$#" -eq 0 ]; then set -- -uroot; fi
DIR="$(cd "$(dirname "$0")/../database/migrations" && pwd)"

have="$("$MYSQL" "$@" -N -e "SELECT version FROM \`$DB\`.schema_version")"
for f in "$DIR"/[0-9][0-9][0-9]_*.sql; do
  v="$(grep -oiE "schema_version[^;]*VALUES *\('[^']+'\)" "$f" | sed -E "s/.*\('([^']+)'\).*/\1/" | tail -1)"
  if [ -z "$v" ]; then echo "skip $(basename "$f"): no schema_version line" >&2; continue; fi
  if grep -qxF "$v" <<<"$have"; then continue; fi
  echo "$DB: applying $(basename "$f") ($v)"
  "$MYSQL" "$@" "$DB" < "$f"
done
echo "$DB: up to date"

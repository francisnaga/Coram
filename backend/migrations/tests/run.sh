#!/usr/bin/env bash
# Applies all migrations to an EMPTY database and runs the SQL tests.
# Usage: PGHOST=... PGUSER=... PGDATABASE=empty_test_db backend/migrations/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
run() { psql -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null; echo "ok  $1"; }
run tests/supabase_stub.sql
for f in 0[0-9][0-9]_*.sql; do [[ $f == *_verify.sql ]] || run "$f"; done
for f in tests/rls_smoke.sql tests/rls_workflows.sql tests/rls_calendar.sql tests/assert_invariants.sql; do run "$f"; done

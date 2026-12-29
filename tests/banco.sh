#!/usr/bin/env bash
# Sobe um PostgreSQL descartável na porta 54329 e aplica shim + schema.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
D=/tmp/rpg-pg
run() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
run "$BIN/pg_ctl -D $D/data stop -m immediate" >/dev/null 2>&1 || true
rm -rf $D && mkdir -p $D && chmod 777 $D
cp "$DIR/tests/shim-supabase.sql" "$DIR/supabase/schema.sql" "$DIR"/supabase/migrations/*.sql $D/ && chmod 644 $D/*.sql
run "$BIN/initdb -D $D/data -U postgres -A trust" >/dev/null
run "$BIN/pg_ctl -D $D/data -o '-p 54329 -k $D -h 127.0.0.1' -l $D/log -w start" >/dev/null
psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54329 -U postgres -f $D/shim-supabase.sql
psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54329 -U postgres -f $D/schema.sql
for m in "$DIR"/supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54329 -U postgres -f "$D/$(basename "$m")"
done
echo "Banco de teste pronto."

#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://127.0.0.1:3000}
api="$base/api/messages/uploads"
admin=/tmp/nova-cookie2
member=/tmp/nova-second-cookie
peer=$(python3 -c 'import json; print(json.load(open("/tmp/nova-second.json"))["user"]["id"])')
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
request(){ curl -fsS -b "$1" -H 'Content-Type: application/json' "${@:2}"; }
code(){ curl -sS -o /dev/null -w '%{http_code}' "$@"; }
post(){ request "$admin" -d "$1" "$api"; }
test "$(code "$api")" = 401
request "$admin" "$api" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["enabled"] and d["maxBytes"]==32*1024*1024'
# Real two-chunk byte transfer; no 45 GB allocation in CI.
python3 - "$tmp" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1])
(p/'first').write_bytes(bytes(range(256))*(8*1024*1024//256))
(p/'last').write_bytes(b'actual second chunk')
PY
size=$(($(wc -c < "$tmp/first")+$(wc -c < "$tmp/last")))
first_hash=$(sha256sum "$tmp/first" | cut -d ' ' -f1)
last_hash=$(sha256sum "$tmp/last" | cut -d ' ' -f1)
id=$(post "{\"action\":\"start\",\"peer\":$peer,\"name\":\"resumable-ci.bin\",\"size\":$size}" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["chunkCount"]==2; print(d["id"])')
test "$(code -b "$member" "$api?id=$id")" = 404
test "$(code -b "$member" -H 'Content-Type: application/json' -d "{\"action\":\"complete\",\"id\":\"$id\"}" "$api")" = 404
test "$(code -b "$admin" -H 'Content-Type: application/json' -d "{\"action\":\"complete\",\"id\":\"$id\"}" "$api")" = 409
test "$(code -b "$admin" -H 'Content-Type: application/json' -d "{\"action\":\"start\",\"peer\":$peer,\"name\":\"overquota.bin\",\"size\":33554432}" "$api")" = 507
chunk(){ curl -fsS -b "$admin" -X PUT -H 'Content-Type: application/octet-stream' -H "X-Chunk-SHA256: $2" --data-binary "@$3" "$api/chunk?id=$id&index=$1"; }
test "$(code -b "$member" -X PUT -H 'Content-Type: application/octet-stream' -H "X-Chunk-SHA256: $last_hash" --data-binary "@$tmp/last" "$api/chunk?id=$id&index=1")" = 404
test "$(code -b "$admin" -X PUT -H 'Content-Type: application/octet-stream' -H "X-Chunk-SHA256: $first_hash" --data-binary "@$tmp/last" "$api/chunk?id=$id&index=1")" = 422
chunk 1 "$last_hash" "$tmp/last" | grep -q '"received":true'
chunk 1 "$last_hash" "$tmp/last" | grep -q '"received":true'
request "$admin" "$api?id=$id" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["received"]==[1] and d["hashes"]["1"]==sys.argv[1]' "$last_hash"
test "$(code -b "$admin" -H 'Content-Type: application/json' -d "{\"action\":\"complete\",\"id\":\"$id\"}" "$api")" = 409
chunk 0 "$first_hash" "$tmp/first" | grep -q '"received":true'
mid=$(post "{\"action\":\"complete\",\"id\":\"$id\"}" | python3 -c 'import json,sys; m=json.load(sys.stdin)["message"]; assert m["attachment"]["size"]==int(sys.argv[1]); print(m["id"])' "$size")
retry=$(post "{\"action\":\"complete\",\"id\":\"$id\"}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["message"]["id"])')
test "$mid" = "$retry"
request "$member" "$base/api/messages?peer=1" | python3 -c 'import json,sys; m=next(m for m in json.load(sys.stdin)["messages"] if m["id"]==int(sys.argv[1])); assert m["attachment"]["size"]==int(sys.argv[2])' "$mid" "$size"
download="$api/download?id=$mid"
test "$(code "$download")" = 401
# Read the complete attachment and a range across the real chunk boundary.
cat "$tmp/first" "$tmp/last" > "$tmp/combined"
curl -fsS -b "$member" "$download" | cmp - "$tmp/combined"
curl -fsS -b "$member" -H 'Range: bytes=8388605-8388611' "$download" > "$tmp/range"
python3 - "$tmp" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1]);assert (p/'range').read_bytes()==(p/'combined').read_bytes()[8388605:8388612]
PY
test "$(code -b "$member" -H 'Range: bytes=999999999999-' "$download")" = 416
cancel=$(post "{\"action\":\"start\",\"peer\":$peer,\"name\":\"cancel-ci.bin\",\"size\":10}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
post "{\"action\":\"cancel\",\"id\":\"$cancel\"}" | grep -q '"canceled":true'
test "$(code -b "$admin" "$api?id=$cancel")" = 404
echo 'Resumable attachment quota, ownership, checksums, retry, finalization, download and cancel verified'

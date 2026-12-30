#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://127.0.0.1:3000}
owner=/tmp/nova-second-cookie
reader=/tmp/nova-cookie2
request(){ curl -fsS -b "$1" -H 'Content-Type: application/json' "${@:2}"; }
code(){ curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
api="$base/api/collaboration/groups"
group=$(request "$owner" -d '{"name":"Revision CI","memberIDs":[1]}' "$api" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
url="$base/api/collaboration/groups/messages?group=$group"
initial=$(request "$reader" "$url" | python3 -c 'import json,sys; print(json.load(sys.stdin)["editCursor"])')
payload='{"text":"Original group message","nonce":"group-revision-ci-001","priority":"important"}'
id=$(request "$owner" -d "$payload" "$url" | python3 -c 'import json,sys; m=json.load(sys.stdin)["message"]; assert m["priority"]=="important" and m["revision"]==0; print(m["id"])')
request "$reader" "$url" | python3 -c 'import json,sys; m=json.load(sys.stdin)["messages"][0]; assert m["text"]=="Original group message" and m["priority"]=="important"'
edit=$(printf '{"id":%s,"revision":0,"text":"Revised group message","priority":"urgent"}' "$id")
test "$(code -b "$reader" -X PATCH -d "$edit" "$url")" = 409
request "$owner" -X PATCH -d "$edit" "$url" | python3 -c 'import json,sys; m=json.load(sys.stdin)["message"]; assert m["revision"]==1 and m["priority"]=="urgent"'
test "$(code -b "$owner" -X PATCH -d "$edit" "$url")" = 409
request "$reader" "$url&after=$id&editAfter=$initial" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["messages"]==[] and len(d["edits"])==1 and d["edits"][0]["revision"]==1 and d["edits"][0]["text"]=="Revised group message" and d["edits"][0]["priority"]=="urgent" and not d["hasMoreEdits"]'
retry=$(request "$owner" -d "$payload" "$url" | python3 -c 'import json,sys; m=json.load(sys.stdin)["message"]; assert m["revision"]==1 and m["text"]=="Revised group message"; print(m["id"])')
test "$retry" = "$id"
test "$(code -b "$owner" -d '{"text":"Original group message","nonce":"group-revision-ci-001","priority":"normal"}' "$url")" = 409
request "$owner" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"remove_member\"}" "$api" | grep -q true
test "$(code -b "$reader" "$url&after=$id&editAfter=$initial")" = 403
echo 'Group edit authorization, revision sync and nonce retry verified'

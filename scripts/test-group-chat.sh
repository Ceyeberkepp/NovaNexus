#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://127.0.0.1:3000}
admin=/tmp/nova-cookie2
member=/tmp/nova-second-cookie
second_id=$(python3 -c 'import json; print(json.load(open("/tmp/nova-second.json"))["user"]["id"])')
api="$base/api/collaboration/groups"
request(){ curl -fsS -b "$1" -H 'Content-Type: application/json' "${@:2}"; }
code(){ curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
test "$(code "$api")" = 401
# Regular users can create private collaboration groups; workspace Admin role grants no access.
group=$(request "$member" -d '{"name":"Collaboration CI","description":"Separate from RBAC"}' "$api" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
url="$base/api/collaboration/groups/messages?group=$group"
request "$member" "$api" | python3 -c 'import json,sys; assert any(g["id"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
request "$admin" "$api" | python3 -c 'import json,sys; assert not any(g["id"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
test "$(code -b "$admin" "$url")" = 403
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"add_member\"}" "$api")" = 403
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"add_member\"}" "$api" | grep -q true
payload='{"text":"Actual persisted collaboration message","nonce":"group-ci-message-001"}'
first=$(request "$member" -d "$payload" "$url" | python3 -c 'import sys,json;print(json.load(sys.stdin)["message"]["id"])')
second=$(request "$member" -d "$payload" "$url" | python3 -c 'import sys,json;print(json.load(sys.stdin)["message"]["id"])')
test "$first" = "$second"
request "$admin" "$url" | python3 -c 'import json,sys; a=json.load(sys.stdin)["messages"]; assert len(a)==1 and a[0]["text"]=="Actual persisted collaboration message"'
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"remove_member\"}" "$api")" = 403
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"remove_member\"}" "$api" | grep -q true
test "$(code -b "$admin" "$url")" = 403
request "$admin" "$base/api/admin/groups" | python3 -c 'import json,sys; assert not any(g["name"]=="Collaboration CI" for g in json.load(sys.stdin)["groups"])'
request "$member" "$api" | python3 -c 'import json,sys; assert not any(g["name"]=="Test Group" for g in json.load(sys.stdin)["groups"])'
echo 'Private collaboration groups, membership and RBAC separation verified'

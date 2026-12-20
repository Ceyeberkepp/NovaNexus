#!/usr/bin/env bash
# Run after the existing CI bootstrap and second-user authentication steps.
set -euo pipefail
base=${1:-http://127.0.0.1:3000}
admin=/tmp/nova-cookie2
member=/tmp/nova-second-cookie
second_id=$(python3 -c 'import json; print(json.load(open("/tmp/nova-second.json"))["user"]["id"])')
request(){ curl -fsS -b "$1" -H 'Content-Type: application/json' "${@:2}"; }
code(){ curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
group=$(request "$admin" -d '{"name":"Group Conversation CI","description":"Authorization test"}' "$base/api/admin/groups" | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')
url="$base/api/groups/chat/messages?group=$group"
policy="$base/api/admin/groups/chat"
groups="$base/api/admin/groups"
test "$(code "$url")" = 401
test "$(code -b "$admin" "$url")" = 403
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$group,\"enabled\":true}" "$policy")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"enabled\":true}" "$policy" | grep -q true
test "$(code -b "$admin" "$url")" = 403
test "$(code -b "$member" "$url")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"add_member\"}" "$groups" | grep -q true
request "$member" "$base/api/groups/chats" | grep -q 'Group Conversation CI'
payload='{"text":"Actual persisted group message","nonce":"group-ci-message-001"}'
first=$(request "$member" -d "$payload" "$url" | python3 -c 'import sys,json; print(json.load(sys.stdin)["message"]["id"])')
second=$(request "$member" -d "$payload" "$url" | python3 -c 'import sys,json; print(json.load(sys.stdin)["message"]["id"])')
test "$first" = "$second"
test "$(code -b "$member" -d '{"text":"Different message","nonce":"group-ci-message-001"}' "$url")" = 409
test "$(code -b "$admin" "$url")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"add_member\"}" "$groups" | grep -q true
request "$admin" "$url" | python3 -c 'import sys,json; m=json.load(sys.stdin)["messages"]; assert len(m)==1 and m[0]["text"]=="Actual persisted group message"'
# Roster restrictions fail closed even if chat was already enabled.
request "$admin" -X PATCH -d "{\"groupID\":$group,\"action\":\"permissions\",\"membersView\":false,\"managerManageMembers\":false,\"leadManageMembers\":false}" "$groups" | grep -q true
test "$(code -b "$member" "$url")" = 403
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"enabled\":true}" "$policy")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"action\":\"permissions\",\"membersView\":true,\"managerManageMembers\":false,\"leadManageMembers\":false}" "$groups" | grep -q true
test "$(code -b "$member" "$url")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"enabled\":true}" "$policy" | grep -q true
request "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"remove_member\"}" "$groups" | grep -q true
test "$(code -b "$member" "$url")" = 403
test "$(code -b "$member" -d "$payload" "$url")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"enabled\":false}" "$policy" | grep -q true
test "$(code -b "$admin" "$url")" = 403
system=$(request "$admin" "$groups" | python3 -c 'import sys,json; print(next(g["id"] for g in json.load(sys.stdin)["groups"] if g["system_role"]=="Admin"))')
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$system,\"enabled\":true}" "$policy")" = 403
request "$admin" -X DELETE -d "{\"groupID\":$group}" "$groups" | grep -q true
echo 'Group conversation authorization and persistence verified'

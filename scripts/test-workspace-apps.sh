#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://127.0.0.1:3000}
admin=/tmp/nova-cookie2
member=/tmp/nova-second-cookie
apps="$base/api/workspace/apps"
manage="$base/api/admin/workspace/apps"
request(){ curl -fsS -b "$1" -H 'Content-Type: application/json' "${@:2}"; }
code(){ curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
test "$(code "$apps")" = 401
test "$(code -b "$member" -d '{}' "$manage")" = 403
for cookie in "$member" "$admin"; do
  request "$cookie" "$apps" | python3 -c 'import json,sys; a=json.load(sys.stdin)["apps"]; assert all(x["kind"]=="external" for x in a)'
  for native in chat calls schedule groups assistant; do
    for action in add pin; do
      test "$(code -b "$cookie" -d "{\"key\":\"$native\",\"action\":\"$action\"}" "$apps")" = 403
    done
  done
done
test "$(code -b "$admin" -d '{"name":"Bad Link","description":"Unsafe","publisher":"Test","url":"javascript:alert(1)"}' "$manage")" = 400
id=$(request "$admin" -d '{"name":"CI organization document portal","description":"Integration acceptance","publisher":"Test org","url":"https://docs.example.test/"}' "$manage" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
key="external:$id"
request "$admin" "$apps" | python3 -c 'import json,sys; key=sys.argv[1]; assert any(x["key"]==key and not x["enabled"] for x in json.load(sys.stdin)["apps"])' "$key"
request "$member" "$apps" | python3 -c 'import json,sys; assert not any(x["key"]==sys.argv[1] for x in json.load(sys.stdin)["apps"])' "$key"
test "$(code -b "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$apps")" = 403
test "$(code -b "$admin" -X PATCH -d "{\"id\":$id,\"enabled\":true}" "$manage")" = 400
digest=$(request "$admin" "$apps" | python3 -c 'import json,sys; print(next(x["approvalDigest"] for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]))' "$key")
request "$admin" -X PATCH -d "{\"id\":$id,\"enabled\":true,\"approvalDigest\":\"$digest\"}" "$manage" | grep -q true
test "$(code -b "$member" -d "{\"key\":\"$key\",\"action\":\"pin\"}" "$apps")" = 409
request "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"pin\"}" "$apps" | grep -q true
request "$member" "$apps" | python3 -c 'import json,sys; a=next(x for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]); assert a["enabled"] and a["added"] and a["pinned"]' "$key"
request "$admin" "$apps" | python3 -c 'import json,sys; a=next(x for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]); assert not a["added"] and not a["pinned"]' "$key"
request "$member" -d "{\"key\":\"$key\",\"action\":\"unpin\"}" "$apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"remove\"}" "$apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"pin\"}" "$apps" | grep -q true
# Group apps are persisted, strictly group-member scoped and owner managed.
group_api="$base/api/collaboration/groups"
gid=$(request "$member" -d '{"name":"CI app shortcuts group"}' "$group_api" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
group_apps="$group_api/apps?group=$gid"
test "$(code "$group_apps")" = 401
test "$(code -b "$admin" "$group_apps")" = 403
request "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$group_apps" | grep -q true
request "$member" "$group_apps" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["canManage"] and any(a["key"]==sys.argv[1] and a["added"] for a in d["apps"])' "$key"
request "$member" -X PATCH -d "{\"groupID\":$gid,\"userID\":1,\"action\":\"add_member\"}" "$group_api" | grep -q true
test "$(code -b "$admin" -d "{\"key\":\"$key\",\"action\":\"remove\"}" "$group_apps")" = 403
request "$admin" "$group_apps" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not d["canManage"] and len(d["apps"])==1 and d["apps"][0]["key"]==sys.argv[1]' "$key"
request "$admin" -X PATCH -d "{\"id\":$id,\"enabled\":false}" "$manage" | grep -q true
request "$admin" "$group_apps" | python3 -c 'import json,sys; assert json.load(sys.stdin)["apps"]==[]'
test "$(code -b "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$group_apps")" = 403
test "$(code -b "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$apps")" = 403
digest=$(request "$admin" "$apps" | python3 -c 'import json,sys; print(next(x["approvalDigest"] for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]))' "$key")
request "$admin" -X PATCH -d "{\"id\":$id,\"enabled\":true,\"approvalDigest\":\"$digest\"}" "$manage" | grep -q true
request "$member" "$apps" | python3 -c 'import json,sys; a=next(x for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]); assert not a["added"] and not a["pinned"]' "$key"
request "$admin" "$group_apps" | python3 -c 'import json,sys; assert json.load(sys.stdin)["apps"]==[]'
request "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$group_apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"remove\"}" "$group_apps" | grep -q true
request "$admin" "$group_apps" | python3 -c 'import json,sys; assert json.load(sys.stdin)["apps"]==[]'
request "$member" -X PATCH -d "{\"groupID\":$gid,\"userID\":1,\"action\":\"remove_member\"}" "$group_api" | grep -q true
test "$(code -b "$admin" "$group_apps")" = 403

# An edit is a new external destination/description: revoke approval and both scopes atomically.
request "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"pin\"}" "$apps" | grep -q true
request "$member" -d "{\"key\":\"$key\",\"action\":\"add\"}" "$group_apps" | grep -q true
edit="{\"id\":$id,\"name\":\"Edited portal\",\"description\":\"Updated description\",\"publisher\":\"Test org\",\"url\":\"https://new.example.test/\"}"
test "$(code -b "$member" -X PUT -d "$edit" "$manage")" = 403
test "$(code -b "$admin" -X PUT -d "{\"id\":$id,\"enabled\":true}" "$manage")" = 400
test "$(code -b "$admin" -X PUT -d "{\"id\":$id,\"name\":\"Bad\",\"description\":\"Bad\",\"publisher\":\"Test\",\"url\":\"http://unsafe.example.test\"}" "$manage")" = 400
request "$member" "$apps" | python3 -c 'import json,sys; a=next(x for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]); assert a["enabled"] and a["added"] and a["pinned"]' "$key"
old_digest=$digest
request "$admin" -X PUT -d "$edit" "$manage" | grep -q true
test "$(code -b "$admin" -X PATCH -d "{\"id\":$id,\"enabled\":true,\"approvalDigest\":\"$old_digest\"}" "$manage")" = 409
request "$member" "$apps" | python3 -c 'import json,sys; assert not any(x["key"]==sys.argv[1] for x in json.load(sys.stdin)["apps"])' "$key"
request "$member" "$group_apps" | python3 -c 'import json,sys; assert not any(a["key"]==sys.argv[1] for a in json.load(sys.stdin)["apps"])' "$key"
request "$admin" "$apps" | python3 -c 'import json,sys; a=next(x for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]); assert not a["enabled"] and a["name"]=="Edited portal" and a["url"]=="https://new.example.test/"' "$key"
digest=$(request "$admin" "$apps" | python3 -c 'import json,sys; print(next(x["approvalDigest"] for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]))' "$key")
request "$admin" -X PATCH -d "{\"id\":$id,\"enabled\":true,\"approvalDigest\":\"$digest\"}" "$manage" | grep -q true
request "$member" "$apps" | python3 -c 'import json,sys; a=next(x for x in json.load(sys.stdin)["apps"] if x["key"]==sys.argv[1]); assert a["enabled"] and not a["added"] and not a["pinned"]' "$key"
request "$admin" -X DELETE -d "{\"id\":$id}" "$manage" | grep -q true
request "$member" "$apps" | python3 -c 'import json,sys; assert not any(x["key"]==sys.argv[1] for x in json.load(sys.stdin)["apps"])' "$key"
echo 'Workspace Apps catalog approval, persistence, isolation and revocation verified'

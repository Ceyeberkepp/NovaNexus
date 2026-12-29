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

# The directory must page all memberships without revealing another user's group.
page_group=$(request "$member" -d '{"name":"A directory page CI"}' "$api" | python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
test "$(code -b "$member" "$api?limit=251")" = 400
test "$(code -b "$member" "$api?after=-1")" = 400
request "$member" "$api?after=$((group-1))&limit=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); g=int(sys.argv[1]); assert [r["id"] for r in d["groups"]]==[g] and d["nextAfter"]==g' "$group"
request "$member" "$api?after=$group&limit=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert [r["id"] for r in d["groups"]]==[int(sys.argv[1])] and d["nextAfter"] is None' "$page_group"
request "$admin" "$api?after=$((group-1))&limit=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not any(r["id"] in [int(x) for x in sys.argv[1:]] for r in d["groups"])' "$group" "$page_group"
request "$member" -X PATCH -d "{\"groupID\":$page_group,\"action\":\"delete_group\",\"confirmName\":\"A directory page CI\"}" "$api" | grep -q true
url="$base/api/collaboration/groups/messages?group=$group"
request "$member" "$api" | python3 -c 'import json,sys; assert any(g["id"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
request "$admin" "$api" | python3 -c 'import json,sys; assert not any(g["id"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
test "$(code -b "$admin" "$url")" = 403
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"add_member\"}" "$api")" = 403
# A nonmember (even an admin) cannot be made owner, and ownership cannot be self-transferred.
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"transfer_owner\"}" "$api")" = 404
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"transfer_owner\"}" "$api")" = 403
# A missing target must not create a dangling membership.
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":9223372036854775807,\"action\":\"add_member\"}" "$api")" = 404
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"add_member\"}" "$api" | grep -q true
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"add_member\"}" "$api" | grep -q true
request "$member" "$api" | python3 -c 'import json,sys; g=next(g for g in json.load(sys.stdin)["groups"] if g["id"]==int(sys.argv[1])); assert g["members"].count(1)==1' "$group"
payload='{"text":"Actual persisted collaboration message","nonce":"group-ci-message-001"}'
first=$(request "$member" -d "$payload" "$url" | python3 -c 'import sys,json;print(json.load(sys.stdin)["message"]["id"])')
second=$(request "$member" -d "$payload" "$url" | python3 -c 'import sys,json;print(json.load(sys.stdin)["message"]["id"])')
test "$first" = "$second"
unread="$base/api/collaboration/groups/unread"
test "$(code "$unread")" = 401
request "$admin" "$unread" | python3 -c 'import sys,json; d=json.load(sys.stdin); assert any(g["group"]==int(sys.argv[1]) and g["count"]==1 for g in d["groups"])' "$group"
request "$member" "$unread" | python3 -c 'import sys,json; assert not any(g["group"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
test "$(code -b "$admin" -d "{\"group\":$group,\"through\":9223372036854775807}" "$unread")" = 404
request "$admin" -d "{\"group\":$group,\"through\":$first}" "$unread" | grep -q true
request "$admin" "$unread" | python3 -c 'import sys,json; assert not any(g["group"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
next=$(request "$member" -d '{"text":"New unread group message","nonce":"group-ci-message-002"}' "$url" | python3 -c 'import json,sys;print(json.load(sys.stdin)["message"]["id"])')
request "$admin" -d "{\"group\":$group,\"through\":$first}" "$unread" | grep -q true
request "$admin" "$unread" | python3 -c 'import sys,json; assert any(g["group"]==int(sys.argv[1]) and g["count"]==1 for g in json.load(sys.stdin)["groups"])' "$group"
request "$admin" -d "{\"group\":$group,\"through\":$next}" "$unread" | grep -q true
request "$admin" "$url" | python3 -c 'import json,sys; a=json.load(sys.stdin)["messages"]; assert len(a)==2 and a[0]["text"]=="Actual persisted collaboration message"'
# History uses stable group-scoped keyset cursors and bounded pages.
request "$admin" "$url&limit=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["hasMore"] and len(d["messages"])==1 and d["messages"][0]["id"]==int(sys.argv[1])' "$next"
request "$admin" "$url&before=$next&limit=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not d["hasMore"] and len(d["messages"])==1 and d["messages"][0]["id"]==int(sys.argv[1])' "$first"
request "$admin" "$url&after=$first&limit=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not d["hasMore"] and len(d["messages"])==1 and d["messages"][0]["id"]==int(sys.argv[1])' "$next"
test "$(code -b "$admin" "$url&before=0")" = 400
test "$(code -b "$admin" "$url&limit=101")" = 400
test "$(code -b "$admin" "$url&before=$next&after=$first")" = 400
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"remove_member\"}" "$api")" = 403
# Members cannot seize ownership; the current owner can transfer it to an active member.
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"transfer_owner\"}" "$api")" = 403
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"transfer_owner\"}" "$api" | grep -q true
request "$admin" "$api" | python3 -c 'import json,sys; g=next(g for g in json.load(sys.stdin)["groups"] if g["id"]==int(sys.argv[1])); assert g["owner"]==1 and int(sys.argv[2]) in g["members"]' "$group" "$second_id"
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"remove_member\"}" "$api")" = 403
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"leave\"}" "$api")" = 403
request "$member" "$url" | python3 -c 'import json,sys; assert len(json.load(sys.stdin)["messages"])==2'
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"leave\"}" "$api" | grep -q true
test "$(code -b "$member" "$url")" = 403
request "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"add_member\"}" "$api" | grep -q true
request "$admin" -X PATCH -d "{\"groupID\":$group,\"userID\":$second_id,\"action\":\"transfer_owner\"}" "$api" | grep -q true
request "$member" -X PATCH -d "{\"groupID\":$group,\"userID\":1,\"action\":\"remove_member\"}" "$api" | grep -q true
test "$(code -b "$admin" "$url")" = 403
test "$(code -b "$admin" -d "{\"group\":$group,\"through\":$next}" "$unread")" = 403
request "$admin" "$unread" | python3 -c 'import sys,json; assert not any(g["group"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$group"
request "$admin" "$base/api/admin/groups" | python3 -c 'import json,sys; assert not any(g["name"]=="Collaboration CI" for g in json.load(sys.stdin)["groups"])'
request "$member" "$api" | python3 -c 'import json,sys; assert not any(g["name"]=="Test Group" for g in json.load(sys.stdin)["groups"])'
# Initial roster creation must be atomic and visible to every invited member.
test "$(code -b "$member" -d '{"name":"Rejected atomic group","memberIDs":[1,9223372036854775807]}' "$api")" = 404
request "$member" "$api" | python3 -c 'import json,sys; assert not any(g["name"]=="Rejected atomic group" for g in json.load(sys.stdin)["groups"])'
test "$(code -b "$member" -d '{"name":"Duplicate member group","memberIDs":[1,1]}' "$api")" = 400
new_group=$(request "$member" -d '{"name":"Chat-created group","memberIDs":[1]}' "$api" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
request "$admin" "$api" | python3 -c 'import json,sys; g=next(g for g in json.load(sys.stdin)["groups"] if g["id"]==int(sys.argv[1])); assert sorted(g["members"])==sorted([1,int(sys.argv[2])])' "$new_group" "$second_id"
request "$admin" "$base/api/collaboration/groups/messages?group=$new_group" | python3 -c 'import json,sys; assert json.load(sys.stdin)["messages"]==[]'
echo 'Private collaboration groups, atomic Chat creation, membership and RBAC separation verified'

# Group settings are owner-only even when another member is a workspace admin.
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$new_group,\"action\":\"update_details\",\"name\":\"Unauthorized\"}" "$api")" = 403
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$new_group,\"action\":\"update_details\",\"name\":\"X\"}" "$api")" = 400
request "$member" -X PATCH -d "{\"groupID\":$new_group,\"action\":\"update_details\",\"name\":\"Renamed chat group\",\"description\":\"Updated details\"}" "$api" | grep -q true
request "$admin" "$api" | python3 -c 'import json,sys; g=next(g for g in json.load(sys.stdin)["groups"] if g["id"]==int(sys.argv[1])); assert g["name"]=="Renamed chat group" and g["description"]=="Updated details"' "$new_group"
new_url="$base/api/collaboration/groups/messages?group=$new_group"
request "$member" -d '{"text":"Message to delete with group","nonce":"group-delete-test-001"}' "$new_url" | grep -q message
test "$(code -b "$admin" -X PATCH -d "{\"groupID\":$new_group,\"action\":\"delete_group\",\"confirmName\":\"Renamed chat group\"}" "$api")" = 403
test "$(code -b "$member" -X PATCH -d "{\"groupID\":$new_group,\"action\":\"delete_group\",\"confirmName\":\"Chat-created group\"}" "$api")" = 409
request "$admin" "$new_url" | grep -q 'Message to delete with group'
request "$member" -X PATCH -d "{\"groupID\":$new_group,\"action\":\"delete_group\",\"confirmName\":\"Renamed chat group\"}" "$api" | grep -q true
test "$(code -b "$member" "$new_url")" = 403
test "$(code -b "$admin" "$new_url")" = 403
request "$admin" "$api" | python3 -c 'import json,sys; assert not any(g["id"]==int(sys.argv[1]) for g in json.load(sys.stdin)["groups"])' "$new_group"
request "$member" "$url" | grep -q 'Actual persisted collaboration message'
echo 'Group owner settings and confirmed group deletion verified'


# Group attachment access and retry are scoped to the private group.
file=$(mktemp)
trap 'rm -f "$file"' EXIT
printf 'Private group file bytes' > "$file"
attachment_group=$(request "$member" -d '{"name":"File sharing group","memberIDs":[1]}' "$api" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
attach_url="$base/api/collaboration/groups/attachment?group=$attachment_group"
file_id=$(curl -fsS -b "$member" -F "file=@$file;filename=private.txt" -F 'nonce=group-attachment-001' "$attach_url" | python3 -c 'import json,sys; print(json.load(sys.stdin)["message"]["id"])')
retry_id=$(curl -fsS -b "$member" -F "file=@$file;filename=private.txt" -F 'nonce=group-attachment-001' "$attach_url" | python3 -c 'import json,sys; print(json.load(sys.stdin)["message"]["id"])')
test "$file_id" = "$retry_id"
curl -fsS -b "$admin" "$attach_url&id=$file_id" | cmp - "$file"
# Document preview reuses the download authorization in both chat types.
curl -fsS -b "$admin" "$attach_url&id=$file_id&document=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["kind"]=="text" and d["text"]=="Private group file bytes"'
curl -fsS -D - -o /dev/null -b "$member" "$attach_url&id=$file_id&document=1" | grep -qi '^Cache-Control: private, no-store'
test "$(code "$attach_url&id=$file_id&document=1")" = 401
direct_id=$(curl -fsS -b "$admin" -F "file=@$file;filename=direct-preview.txt" "$base/api/messages/attachment?peer=$second_id" | python3 -c 'import json,sys; print(json.load(sys.stdin)["message"]["id"])')
direct_url="$base/api/messages/attachment?id=$direct_id"
curl -fsS -b "$member" "$direct_url&document=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["kind"]=="text" and d["text"]=="Private group file bytes"'
curl -fsS -b "$admin" "$direct_url" | cmp - "$file"
test "$(code "$direct_url&document=1")" = 401
request "$admin" "$base/api/collaboration/groups/messages?group=$attachment_group" | python3 -c 'import json,sys; m=json.load(sys.stdin)["messages"]; assert len(m)==1 and m[0]["attachment"]["name"]=="private.txt"'
request "$member" -X PATCH -d "{\"groupID\":$attachment_group,\"userID\":1,\"action\":\"remove_member\"}" "$api" | grep -q true
test "$(code -b "$admin" "$attach_url&id=$file_id")" = 404
test "$(code -b "$admin" "$attach_url&id=$file_id&document=1")" = 404
test "$(code -b "$member" "$base/api/collaboration/groups/attachment?group=$group&id=$file_id&document=1")" = 404
test "$(curl -sS -o /dev/null -w '%{http_code}' -b "$admin" -F "file=@$file;filename=private.txt" -F 'nonce=group-attachment-002' "$attach_url")" = 403
test "$(code -b "$member" "$base/api/collaboration/groups/attachment?group=$group&id=$file_id")" = 404
echo 'Private group file sharing and membership revocation verified'

# Preview content must be an approved raster image, never active HTML.
gif_path=$(mktemp)
trap 'rm -f "$file" "$gif_path"' EXIT
printf '%s' 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' | base64 -d > "$gif_path"
gif_id=$(curl -fsS -b "$member" -F "file=@$gif_path;filename=reaction.gif" -F 'nonce=group-attachment-gif-001' "$attach_url" | python3 -c 'import json,sys; m=json.load(sys.stdin)["message"]; assert m["attachment"]["type"]=="image/gif"; print(m["id"])')
curl -fsS -D - -o /dev/null -b "$member" "$attach_url&id=$gif_id&preview=1" | grep -qi '^Content-Disposition: inline'
curl -fsS -D - -o /dev/null -b "$member" "$attach_url&id=$file_id&preview=1" | grep -qi '^Content-Disposition: attachment'
test "$(code -b "$admin" "$attach_url&id=$gif_id&preview=1")" = 404
test "$(code -b "$member" "$attach_url&id=$gif_id&document=1")" = 422
echo 'Safe private group GIF and document preview authorization verified'

# Search is restricted to current members and matches stored filenames as text.
search_url="$base/api/collaboration/groups/search"
request "$member" -d "{\"group\":$attachment_group,\"query\":\"PRIVATE.TXT\"}" "$search_url" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert len(d["messages"])==1 and d["messages"][0]["attachment"]["name"]=="private.txt"'
test "$(code -b "$admin" -d "{\"group\":$attachment_group,\"query\":\"private\"}" "$search_url")" = 403
request "$member" -d "{\"group\":$group,\"query\":\"private.txt\"}" "$search_url" | python3 -c 'import json,sys; assert json.load(sys.stdin)["messages"]==[]'
test "$(code -b "$member" -d "{\"group\":$group,\"query\":\"x\"}" "$search_url")" = 400
echo 'Private collaboration history search verified'


# File browser must ignore text messages and enforce current group membership.
request "$member" -d '{"text":"Plain chat content","nonce":"files-browser-text-001"}' "$base/api/collaboration/groups/messages?group=$attachment_group" | grep -q message
request "$member" -d "{\"group\":$attachment_group,\"filesOnly\":true}" "$search_url" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert sorted(m["attachment"]["name"] for m in d["messages"])==["private.txt","reaction.gif"]'
request "$member" -d "{\"group\":$attachment_group,\"filesOnly\":true,\"query\":\"GIF\"}" "$search_url" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert len(d["messages"])==1 and d["messages"][0]["attachment"]["name"]=="reaction.gif"'
test "$(code -b "$admin" -d "{\"group\":$attachment_group,\"filesOnly\":true}" "$search_url")" = 403
request "$member" -d "{\"group\":$group,\"filesOnly\":true}" "$search_url" | python3 -c 'import json,sys; assert json.load(sys.stdin)["messages"]==[]'
echo 'Private shared file browser verified'

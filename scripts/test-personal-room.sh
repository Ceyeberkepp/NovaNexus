#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://127.0.0.1:3000}
owner=/tmp/nova-cookie2
member=/tmp/nova-second-cookie
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
request(){ curl -fsS -b "$1" -H 'Content-Type: application/json' "${@:2}"; }
status(){ curl -sS -o "$dir/response.json" -w '%{http_code}' -H 'Content-Type: application/json' "$@"; }
personal="$base/api/meetings/personal"
guest="$base/api/meetings/guest-token"
waiting="$base/api/meetings/waiting"
password='ci-personal-meeting-password'
test "$(status "$personal")" = 401
room=$(request "$owner" -d "{\"password\":\"$password\",\"action\":\"create\"}" "$personal" | python3 -c 'import json,re,sys; d=json.load(sys.stdin); assert re.fullmatch(r"[0-9]{8}",d["room"]); assert d["urlPath"]=="/"+d["room"] and d["passwordProtected"] and "password" not in d; print(d["room"])')
request "$owner" "$personal" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["room"]==sys.argv[1] and "password" not in d' "$room"
request "$owner" "$personal?reveal=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["room"]==sys.argv[1] and d["password"]==sys.argv[2]' "$room" "$password"
request "$member" "$personal?reveal=1" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("room")!=sys.argv[1] and "password" not in d' "$room"
test "$(status -b "$member" "$waiting?room=$room")" = 403
test "$(status -b "$member" -d "{\"room\":\"$room\",\"password\":\"new-password\"}" "$base/api/meetings/password")" = 403
test "$(status -d "{\"room\":\"$room\",\"name\":\"CI Guest\",\"password\":\"wrong-password\"}" "$guest")" = 403
test "$(status -d "{\"room\":\"$room\",\"name\":\"CI Guest\",\"password\":\"$password\"}" "$guest")" = 202
key=$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["waiting"] and "token" not in d; print(d["waitingKey"])' "$dir/response.json")
printf '::add-mask::%s\n' "$key"
id=$(request "$owner" "$waiting?room=$room" | python3 -c 'import json,sys; rows=json.load(sys.stdin)["waiting"]; assert len(rows)==1 and rows[0]["name"]=="CI Guest" and rows[0]["guest"]; print(rows[0]["id"])')
test "$(status -b "$member" -d "{\"room\":\"$room\",\"id\":\"$id\",\"action\":\"admit\"}" "$waiting")" = 403
test "$(status -d "{\"room\":\"$room\",\"name\":\"Another Guest\",\"waitingKey\":\"$key\"}" "$guest")" = 410
request "$owner" -d "{\"room\":\"$room\",\"id\":\"$id\",\"action\":\"admit\"}" "$waiting" | grep -q '"ok":true'
test "$(status -d "{\"room\":\"$room\",\"name\":\"CI Guest\",\"waitingKey\":\"$key\"}" "$guest")" = 200
python3 -c 'import json,sys,base64; d=json.load(open(sys.argv[1])); claims=json.loads(base64.urlsafe_b64decode(d["token"].split(".")[1]+"===")); assert d["guest"] and not d["isHost"] and claims["video"]["room"]==sys.argv[2] and claims["video"]["roomJoin"] and not claims["video"].get("roomAdmin")' "$dir/response.json" "$room"
request "$owner" -d '{"action":"change","password":"ci-rotated-meeting-password"}' "$personal" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["room"]==sys.argv[1] and d["passwordProtected"]' "$room"
test "$(status -d "{\"room\":\"$room\",\"name\":\"CI Guest\",\"waitingKey\":\"$key\"}" "$guest")" = 410
echo "Personal meeting ID, owner password reveal, guest admission and credential rotation verified."

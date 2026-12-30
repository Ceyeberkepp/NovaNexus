#!/usr/bin/env bash
# Private-LAN trial only. Interrupts active calls, never modifies existing YAML.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
fail(){ echo "[Nexus relay] $*" >&2; exit 1; }
base(){ docker compose -f docker-compose.yml -f docker-compose.media-host.yml "$@"; }
trial(){ docker compose -f docker-compose.yml -f docker-compose.media-host.yml -f media-relay-staging/compose.yml "$@"; }
[[ $EUID == 0 ]] || fail "Run as root."
[[ ${2:-} == --confirm-maintenance ]] || fail "Usage: $0 activate|rollback --confirm-maintenance (interrupts calls)"
[[ -f media-relay-staging/compose.yml && -f media-relay-staging/livekit.yaml ]] || fail "Stage the relay first."
command -v flock >/dev/null || fail "flock required."
exec 9>/run/lock/novanexus-media-relay.lock
flock -n 9 || fail "Another relay operation is running."
base config --quiet
trial config --quiet
health(){ curl -ksS -o /dev/null -w '%{http_code}' --connect-timeout 2 --max-time 5 https://127.0.0.1/api/health || true; }
signal(){ curl -ksS -o /dev/null -w '%{http_code}' --connect-timeout 2 --max-time 5 https://127.0.0.1/rtc || true; }
ready(){
 local id status
 for _ in $(seq 1 25); do
   id="$(base ps -q livekit)"
   if [[ -n "$id" && "$(docker inspect --format '{{.State.Running}}' "$id")" == true ]] &&
      [[ "$(health)" == 200 ]]; then
     status="$(signal)"
     if [[ "$status" == "$signal_before" ]]; then return 0; fi
   fi
   sleep 1
 done
 return 1
}
restore(){
 echo "[Nexus relay] Restoring the original LiveKit service and removing trial relay."
 base up -d --no-deps --force-recreate livekit || return 1
 trial stop nexus-media-relay || return 1
 trial rm -f nexus-media-relay || return 1
}
case "${1:-}" in
 rollback)
   restore || fail "Rollback failed; consult docs/media-relay-trial.md."
   echo "[Nexus relay] Original configuration restored; verify known-good calls."
   exit 0;;
 activate) ;;
 *) fail "Unknown command";;
esac
id="$(base ps -q livekit)"
[[ -n "$id" && "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$id")" == host ]] || fail "Expected existing host-network LiveKit."
[[ "$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/etc/livekit.yaml"}}{{.Source}}{{end}}{{end}}' "$id")" == "$(realpath livekit.yaml)" ]] || fail "LiveKit is not using original config; rollback previous trial first."
[[ "$(health)" == 200 ]] || fail "Existing HTTPS health check failed; no changes made."
signal_before="$(signal)"
[[ "$signal_before" =~ ^[234][0-9][0-9]$ ]] || fail "Existing signaling not reachable; no changes made."
https_before="$(base ps -q https)"
[[ -n "$https_before" ]] || fail "Existing HTTPS container not found."
relay_started=0
media_changed=0
finished=0
cleanup(){
 local rc=$?
 trap - EXIT
 if [[ "$finished" != 1 ]]; then
   if [[ "$media_changed" == 1 ]]; then
     restore || echo "[Nexus relay] WARNING: automatic rollback failed; consult docs." >&2
   elif [[ "$relay_started" == 1 ]]; then
     trial stop nexus-media-relay && trial rm -f nexus-media-relay || true
   fi
 fi
 exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Validate private staged endpoint from config without printing credentials.
python3 - <<'PY'
import pathlib, socket, sys, yaml
config = yaml.safe_load(pathlib.Path("media-relay-staging/livekit.yaml").read_text())
entry = config["rtc"]["turn_servers"][0]
s = socket.socket()
s.settimeout(1)
try:
    if s.connect_ex((entry["host"], entry["port"])) == 0:
        sys.exit("Requested relay port already responds; no changes made")
finally:
    s.close()
PY
relay_started=1
trial up -d --build --no-deps nexus-media-relay
python3 - <<'PY'
import pathlib, socket, time, yaml
entry = yaml.safe_load(pathlib.Path("media-relay-staging/livekit.yaml").read_text())["rtc"]["turn_servers"][0]
for _ in range(30):
    try:
        with socket.create_connection((entry["host"], entry["port"]), timeout=1):
            break
    except OSError:
        time.sleep(1)
else:
    raise SystemExit("Relay listener not reachable; no media change made")
PY
media_changed=1
trial up -d --no-deps --force-recreate livekit
ready || fail "LiveKit or signaling did not recover."
sleep 3
ready || fail "LiveKit did not stay healthy."
[[ "$(base ps -q https)" == "$https_before" ]] || fail "HTTPS container changed unexpectedly."
id="$(base ps -q livekit)"
[[ "$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/etc/livekit.yaml"}}{{.Source}}{{end}}{{end}}' "$id")" == "$(realpath media-relay-staging/livekit.yaml)" ]] || fail "Candidate mount not active."
finished=1
echo "[Nexus relay] LAN trial active; existing HTTPS unchanged. Test Android two-way media now."
echo "[Nexus relay] Rollback: bash scripts/activate-media-relay-trial.sh rollback --confirm-maintenance"

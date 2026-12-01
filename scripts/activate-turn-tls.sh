#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/.."
[[ $# == 3 ]] || { echo "Usage: $0 hostname fullchain private-key" >&2; exit 2; }
host=$1
export NOVANEXUS_TURN_CERT="$(realpath "$2")"
export NOVANEXUS_TURN_KEY="$(realpath "$3")"
bash scripts/turn-tls-preflight.sh "$host" "$NOVANEXUS_TURN_CERT" "$NOVANEXUS_TURN_KEY"
base=(docker compose -f docker-compose.yml)
id=$("${base[@]}" ps -q livekit)
[[ -n "$id" ]] || { echo "Expected existing LiveKit deployment"; exit 1; }
mode=$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$id")
if [[ "$mode" == host ]]; then
  base+=(-f docker-compose.media-host.yml)
  overlay=docker-compose.turn-tls-host.yml
else
  # Only accept the standard Compose backend network; custom layouts need review.
  project=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$id")
  [[ -n "$project" && "$mode" == "${project}_backend" ]] || { echo "Unsupported LiveKit network mode: $mode" >&2; exit 1; }
  overlay=docker-compose.turn-tls.yml
fi
tls=("${base[@]}" -f "$overlay")
"${tls[@]}" config --quiet
curl -kfsS https://127.0.0.1/api/health >/dev/null
umask 077
backup=$(mktemp -d /root/nexus-turn-backup.XXXXXXXX)
cp -p livekit.yaml "$backup/livekit.yaml"
python3 scripts/turn-tls-config.py livekit.yaml "$backup/prepared.yaml" "$host"
rollback() {
  trap - ERR
  cp -p "$backup/livekit.yaml" livekit.yaml
  "${base[@]}" up -d --no-deps --force-recreate livekit
  echo "TURN activation failed; restored previous configuration from $backup" >&2
  exit 1
}
trap rollback ERR
cp "$backup/prepared.yaml" livekit.yaml
"${tls[@]}" up -d --no-deps --force-recreate livekit
ready=0
for i in {1..30}; do
  if timeout 3 openssl s_client -connect 127.0.0.1:5349 -servername "$host" -verify_hostname "$host" -verify_return_error -brief </dev/null >/dev/null 2>&1 && curl -kfsS https://127.0.0.1/api/health >/dev/null; then
    ready=1
    break
  fi
  sleep 2
done
[[ "$ready" == 1 ]] || rollback
trap - ERR
echo "Local TLS listener verified. Backup: $backup"
echo "External TURN allocation and two-device media must still be verified."
echo "Keep the TLS overlay and certificate environment on future LiveKit recreations."

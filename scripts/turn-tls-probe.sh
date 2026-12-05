#!/usr/bin/env bash
# Run from an independent network after activation. TLS is not TURN allocation.
set -euo pipefail
if [[ $# != 1 || ! "$1" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ || "$1" != *.* ]]; then
  echo "Usage: $0 TURN_HOST" >&2
  exit 2
fi
host=$1
if ! timeout 15 openssl s_client -connect "$host:5349" -servername "$host" -verify_hostname "$host" -verify_return_error -brief </dev/null; then
  echo "TURN TLS endpoint failed TCP or certificate verification" >&2
  exit 1
fi
echo "TLS endpoint verified from this network; authenticated TURN allocation and media still require testing."

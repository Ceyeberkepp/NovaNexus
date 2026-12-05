#!/usr/bin/env bash
# Read-only preflight for opt-in TURN TLS. Never prints private key material.
set -euo pipefail
if [[ $# != 3 ]]; then
  echo "Usage: $0 TURN_HOST FULLCHAIN PRIVATE_KEY" >&2
  exit 2
fi
host=$1 cert=$2 key=$3
[[ "$host" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ && "$host" == *.* ]] || { echo "Expected a DNS hostname" >&2; exit 2; }
[[ -r "$cert" && -r "$key" ]] || { echo "Certificate or key is unreadable" >&2; exit 1; }
openssl x509 -in "$cert" -noout -checkend 86400
# Verify hostname and chain using the system trust store, not the supplied leaf as a trust anchor.
openssl verify -purpose sslserver -verify_hostname "$host" -untrusted "$cert" "$cert"
cert_pub=$(openssl x509 -in "$cert" -pubkey -noout | openssl pkey -pubin -outform DER | openssl dgst -sha256)
key_pub=$(openssl pkey -in "$key" -passin pass: -pubout -outform DER | openssl dgst -sha256)
[[ "$cert_pub" == "$key_pub" ]] || { echo "Certificate and key do not match" >&2; exit 1; }
getent ahosts "$host" >/dev/null || { echo "TURN hostname does not resolve" >&2; exit 1; }
echo "Local certificate, key and DNS preflight passed. External reachability and TURN allocation are not yet verified."

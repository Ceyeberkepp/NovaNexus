#!/usr/bin/env bash
# Read-only, namespace-aware media readiness; never prints credentials.
set -euo pipefail
port="${MEDIA_UDP_PORT:-7882}"
[[ "$port" =~ ^[0-9]+$ ]] && ((port>0 && port<=65535)) || exit 2
echo "=== Media readiness (run in Nexus, not outer host) ==="
if ! command -v ss >/dev/null; then echo "UNKNOWN: ss unavailable"; exit 2; fi
sockets="$(ss -uanmH "( sport = :$port )")"
if [[ -z "$sockets" ]]; then echo "UNKNOWN: no media socket in this namespace"; exit 2; fi
printf '%s\n' "$sockets" | awk '
/skmem:/ {
 n++; s=$0; sub(/^.*skmem:\(/,"",s); sub(/\).*$/,"",s);
 split(s,a,","); rb=tb=d=0;
 for(i in a){if(a[i]~/^rb/)rb=substr(a[i],3)+0;else if(a[i]~/^tb/)tb=substr(a[i],3)+0;else if(a[i]~/^d/)d=substr(a[i],2)+0}
 printf "Socket %d: receive=%d send=%d bytes cumulative_drops=%d\n",n,rb,tb,d;
 if(rb<4194304||tb<4194304) low=1
}
END {if(!n) print "UNKNOWN: socket memory unavailable"; else if(low) print "NOTICE: small socket buffers; check outer Linux host limits, then verify after a maintenance restart"; else print "PASS: socket buffer readiness (not a throughput test)"}'
echo "=== UDP namespace counters ==="
grep '^Udp:' /proc/net/snmp || true
echo "=== Host tuning visibility ==="
for k in rmem_max wmem_max; do
 if [[ -r /proc/sys/net/core/$k ]]; then printf '%s=' "$k"; cat "/proc/sys/net/core/$k"; else echo "$k: unavailable in this namespace; inspect outer host"; fi
done
echo "No settings changed. External route and live video quality require separate tests."

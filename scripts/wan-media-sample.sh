#!/usr/bin/env bash
# Read-only timed counters while a remote participant experiences poor video.
set -euo pipefail
seconds=${1:-60}
[[ "$seconds" =~ ^[0-9]{1,3}$ ]] && (( seconds>=5 && seconds<=300 )) || { echo "Usage: $0 [5-300 seconds]" >&2; exit 2; }
command -v ss >/dev/null
iface=$(ip -o route show default | awk 'NR==1{for(i=1;i<NF;i++)if($i=="dev"){print $(i+1);exit}}')
[[ -n "$iface" && -d "/sys/class/net/$iface/statistics" ]] || { echo "No default interface found"; exit 2; }
sample(){
 printf 'timestamp=%s\n' "$(date -Is)"
 for key in rx_bytes tx_bytes rx_packets tx_packets rx_dropped tx_dropped rx_errors tx_errors; do
  printf '%s=' "$key"; cat "/sys/class/net/$iface/statistics/$key"
 done
 awk '/^Udp:/{if(!seen++){for(i=2;i<=NF;i++)name[i]=$i}else{for(i=2;i<=NF;i++)printf "udp_%s=%s\n",name[i],$i}}' /proc/net/snmp
 for port in 7882 3478; do
  ss -uanmH "( sport = :$port )" | awk -v port="$port" '/skmem:/ {s=$0;sub(/^.*skmem:\(/,"",s);sub(/\).*$/,"",s);split(s,a,",");for(i in a)if(a[i]~/^(rb|tb|d)/)printf "port_%s_socket_%d_%s\n",port,NR,a[i]}'
 done
}
echo "Interface: $iface; duration: $seconds seconds; namespace-wide counters, not per-call."
echo "START"; sample
sleep "$seconds"
echo "END"; sample
echo "No settings changed. Compare counter increments; unrelated traffic may contribute."

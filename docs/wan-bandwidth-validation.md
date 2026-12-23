# External media bandwidth validation
A local 1080p30 call can deliver 5.8 Mbps while WAN calls report under 0.6 Mbps.
This identifies a route-dependent symptom, not a proven cause. Do not reduce
camera capture or increase minimum encoder bitrate to compensate.
1. During a constrained external call run `bash scripts/wan-media-sample.sh 60`
   in the Nexus container. Run the same sampler on the outer Proxmox host
   independently if applicable (socket output may be absent there).
2. Save Call health at both ends. On the phone select Video settings > Media
   network route > Prefer TURN relay, save, leave and rejoin. Confirm outgoing
   camera route actually says TURN relay; fallback to direct is not a relay test.
3. Compare on the same network, camera, room and motion for at least 60 seconds.
   A working relay requires authenticated allocation and a reachable endpoint.
   The existing TURN TLS activation script is opt-in and restarts LiveKit;
   do not run it during an active call or without a verified DNS/cert/gateway.
4. Compare outgoing estimate, actual bitrate, FPS, RTT and loss. Counter
   increments in UDP receive-buffer errors, interface drops or socket drops
   warrant investigation in the corresponding namespace. Zero counters do
   not rule out WAN congestion or feedback issues.
5. Keep normal ICE selection as default until the alternate path is verified.

# Integrated alternate-port relay trial (not production-qualified)

The Android failure reproduced over the same Wi-Fi in Chrome and Samsung Internet.
Signaling worked; ICE did not nominate a pair. The existing embedded UDP TURN and
direct TCP/UDP remain untouched. This opt-in trial adds a relay to the **same
Nexus Compose project**, not a separate installation, DNS name or hosted relay.
The initial LAN test uses TURN/TCP 3479 without requiring a certificate; WebRTC
media still uses DTLS-SRTP. TURN/TLS on 5349 is optional with an existing trusted
certificate and directly reachable existing DNS name. Do not publish 3479 to the
Internet. Neither option uses HTTPS 443.

LiveKit's embedded TLS listener normally advertises 443 rather than its local
listener port. The trial therefore supplies explicit `rtc.turn_servers` entries
with the actual custom port and short-lived authentication (shared-secret
configuration must be validated against the pinned server image). Existing
`turn`, `rtc` settings and API keys remain in the original YAML.

## Qualification and limitations

- Requires an already host-networked LiveKit and its existing LAN candidate.
- The bundled image removes the upstream privileged-port executable capability and runs without Linux capabilities. It uses a separate Docker bridge, published TCP port bound to
  the existing host LAN IPv4, no UDP port publication, no TCP peer relay, and
  denies peers except the existing SFU IPv4. IPv6 relay peers are denied.
- The same-IP rule does not restrict individual peer UDP ports; this trial must
  stay on a trusted lab LAN until egress-to-SFU-only policy is qualified. It is
  not a public TURN deployment.
- Optional TLS needs a certificate for the existing hostname and DNS resolution
  to the direct Nexus LAN IP on client devices. A Cloudflare HTTP tunnel cannot
  carry raw TURN/TLS on 5349. No certificate validation bypass is permitted.
- Docker bridge relay candidate reachability, shared-secret support in the
  pinned LiveKit image, authenticated allocation, and a real Android call
  remain required. Do not merge or treat as a working fix based on unit tests.
- Do not run the normal installer/updater during the trial. Its default Compose
  invocation does not include this overlay. Roll back the trial first; after
  success the upgrade lifecycle must be integrated and tested separately.

## Automated qualification gate

The dedicated CI job now additionally joins two independent Chromium browser contexts to the pinned LiveKit image. One uses normal ICE; the other is restricted to the staged alternate TCP URL without injecting any TURN credentials. It requires increasing outbound audio/video and inbound audio/video counters in both browsers, and a successful selected TCP relay candidate on the controlled device. This is a local test, not a production Android or Wi-Fi test. A listening port alone is insufficient, and this test must pass before the trial is recommended.

## Prepare on the Nexus host

Use a maintenance window: activating or rolling back restarts only LiveKit and
interrupts meetings. HTTPS and database should be preserved. Do not use during
an active call. Confirm the existing host IP and unused requested ports. Python
3, PyYAML, Docker Compose, and optional OpenSSL are required.

From the candidate checkout in /opt/novanexus, verify the existing host-network
LiveKit container and stage the candidate. The command below is an example
for the reported LAN address. It creates root-owned credential files; it never
prints secrets, rewrites the original livekit.yaml, or starts a service.

```sh
python3 scripts/media-relay-stage.py --lan-ip 192.168.0.52 --tcp-port 3479
```

For optional TLS, append `--tls-host` with the **existing** direct DNS hostname,
`--tls-port 5349`, `--certificate` and `--private-key` with paths to the matching
trusted full-chain certificate and key. The script checks trust, hostname,
expiration and key match. No new DNS name or certificate service is created.

## Guarded lab activation and rollback

The preferred trial command is `bash scripts/activate-media-relay-trial.sh activate --confirm-maintenance` after staging. It checks existing health and host mode, starts the relay first, checks its LAN TCP listener, then recreates only LiveKit and verifies matching HTTPS container, signaling, and candidate mount. It rolls back the LiveKit mount if activation fails. Use the same script with `rollback --confirm-maintenance` to restore. The manual equivalent below is for diagnosis.

Only after confirming the prerequisites and examining the release/CI evidence.
Do not print the generated configuration; it contains short-lived-credential
signing material. Use this wrapper from /opt/novanexus:

```sh
base() { docker compose -f docker-compose.yml -f docker-compose.media-host.yml "$@"; }
trial() { docker compose -f docker-compose.yml -f docker-compose.media-host.yml -f media-relay-staging/compose.yml "$@"; }
test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$(base ps -q livekit)")" = host || exit 1
trial config --quiet
trial up -d --build --no-deps nexus-media-relay
trial ps nexus-media-relay
```

Before enabling in LiveKit, verify the relay is running, no unexpected ports
are published, and the LAN TCP connection reaches the relay. If a startup check
fails, remove the relay without touching LiveKit. Then during the maintenance
window:

```sh
trial up -d --no-deps --force-recreate livekit
trial ps livekit nexus-media-relay
```

Check that HTTPS and signaling continue to work and that LiveKit accepts the
configuration. Do not share raw logs or signaling credentials. Require Android
on Wi-Fi to join in Chrome and installed PWA, two-way audio and video, then test
iPhone and desktop. Call health must demonstrate connected ICE and selected
relay transport for the affected device. Run automatic then controlled relay
mode and a reconnect. If the relay is not nominated, the trial is not a repair.

Rollback restores the previous livekit.yaml bind mount without modifying its
contents and removes the temporary relay:

```sh
base up -d --no-deps --force-recreate livekit
trial stop nexus-media-relay
trial rm -f nexus-media-relay
```

Verify the previous known-good iPhone/desktop calls. The staged files include
a private key (if TLS was staged) and a signing secret; keep them private and
remove the staging directory only after rollback is complete.

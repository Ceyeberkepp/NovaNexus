<p align="center"><img src="public/nexus-workspace-logo.svg" alt="Nexus Workspace by Nova" width="720" /></p>

# Nexus Workspace by Nova

The redesigned purple-and-white Nexus Workspace SVG is the default branding for the login, app sidebar, browser icon and startup page. It keeps the existing color palette with a simpler curved N and a compact favicon. Administrators can still replace the branding from the web GUI; saved custom branding takes precedence.

---

## Privacy, guest limits and Terms acceptance

- **No tracking pixels or third-party analytics:** The login background is a local CSS gradient instead of an image fetched from Unsplash. The Caddy content-security policy allows only local images, and the app does not embed advertising pixels, analytics SDKs or cross-site advertising identifiers. Necessary session cookies, temporary request-rate counters, and security/audit records remain in use.
- **Unauthenticated visitor limits:** Public pages, static assets, branding and the Terms endpoint are rate-limited to 180 requests per minute per visitor, with a separate 6,000-per-minute safeguard per directly connected origin. Rate counters are held only in server memory and expire after one minute. Login has its existing stricter per-account limits. Behind Cloudflare, `CF-Connecting-IP` helps separate visitors, while the origin safeguard limits forged headers; this is not a substitute for optional Cloudflare edge WAF/bot protections. If a large team shares a proxy or NAT, adjust the thresholds after testing.
- **Terms & Conditions:** A canonical, versioned agreement is published at `GET /api/terms`. After authenticating, every member must actively check an agreement checkbox and submit `POST /api/terms`; the database stores the accepted version and UTC timestamp per user. The backend blocks authenticated workspace APIs before acknowledgment, while allowing password changes, logout and reading the Terms. An updated agreement version requires reacceptance.
- **Administrative review:** The bundled Terms are a starting organizational policy, not legal advice. Review the wording, privacy practices, retention obligations and meeting recording laws before production use. The Terms do not replace a detailed privacy notice or contractual compliance assessment.

# NovaNexus

**A unified, self-hosted workspace platform — under active development.**

NovaNexus is being built as a secure, self-hosted environment for teams and administrators. Its planned workspace combines communication, scheduling, account administration, and extensible services in a single interface.

> **Development status:** NovaNexus is **not yet production-ready**. The imported React workspace contains prototype features. Direct messaging, personal calendar events, and LiveKit-based video meeting integration now have initial implementations. Some group messaging and guest flows remain development-preview. Authenticator-app TOTP MFA and recovery codes have an implementation, but require deployment-specific verification. MCP, parts of administration, and validated high-capacity or cross-network media deployment remain unfinished.

## Confirmed Windows/iPhone video repair and new-install default

On 2026-11-27, the self-hosted Nexus Workspace installation was tested with a real Windows laptop and iPhone and the user confirmed the video call worked after both changes:
1. LiveKit moved to host networking with the internal `media-signaling-bridge`, preserving Caddy and Cloudflare Tunnel.
2. LiveKit `rtc.interfaces.includes` restricted ICE discovery to the actual LAN interface (`eth0` in that deployment) rather than Docker bridge addresses (`docker0` or `br-*`). The working deployment reported `192.168.0.52` as its LAN interface.

The permanent default was merged to `main` in PR #65 (commit `2fd9b14`). New installations select the default-route interface, generate the restricted ICE configuration, and use host-network LiveKit with a private signaling bridge. Upgrades preserve existing media credentials and `livekit.yaml`. See [the host-media deployment guide](docs/media-host-network.md).

**Scope:** This is a confirmed working Windows/iPhone deployment, not a guarantee that every public network works. External users may still require actual WAN port forwarding or a reachable authenticated TURN/TLS relay. Cloudflare HTTP Tunnel handles HTTPS/WSS signaling, not UDP media.

## Mobile call speakerphone/audio output

- The in-call mobile toolbar includes **Call audio output**. Browsers exposing the Audio Output Devices API can choose an available speaker, Bluetooth headset, or system-default output via the LiveKit room audio-output switch.
- iPhone/iOS Safari does **not** provide a reliable web API to force the phone speakerphone/earpiece route. Nexus displays system audio-routing guidance instead of a misleading switch; the iOS system controls this path. Connected Bluetooth/audio devices may be available through iOS Control Center.
- Nexus never changes the remote participant’s output or requests microphone permissions just to pretend to enable speakerphone. Mobile audio routing is subject to browser capabilities, audio permissions, and OS output settings.
- The meeting stage's LiveKit active-speaker event state is initialized and updated during meetings.

## Video meeting stage and consent-based control

- A live shared screen automatically becomes the primary stage; participant cameras remain in a thumbnail filmstrip.
- When no one is sharing, the current LiveKit active speaker becomes the primary video (and updates when the speaker changes).
- Remote mouse/keyboard takeover is **not enabled by browser screen sharing**. Implementing real takeover requires an authenticated, opt-in desktop agent, explicit per-session approval by the sharer, and immediate revocation. Track this separately in [issue #66](https://github.com/Ceyeberkepp/NovaNexus/issues/66). No silent control is permitted.

## Workspace functionality

The original visual design is retained and gradually connected to working APIs:

- **Admin Console:** six original sections (Users, Groups, Security, Meetings, Branding, Logs), plus AI Assistant settings. User create/edit/disable/enable and administrator password resets persist in PostgreSQL. Groups, group membership, audit logs, branded assets, and workspace/meeting/session settings are backed by server APIs.
- **Chat Settings:** original Notifications, Display, Sidebar, Advanced and Calls preferences restored. Browser-specific options are saved locally; chat refresh, time display and recent-activity sorting have working behavior. Email notifications, group read receipts and Markdown formatting are not enabled until their supporting services exist.
- **Video Conference:** LiveKit provides audio, video, screen sharing, chat and participant controls. The Video Settings dialog includes device switching, camera preview, audio processing and video capture preferences; the live meeting toolbar includes local browser screen recording and a copyable invite link. Recording downloads locally (not cloud recording). Host-managed breakout creation and assignment are implemented, but require real multi-browser verification. Guest lobby approval, remote control and broadcast egress still require server features.
- **Nexus AI Assistant:** authenticated AI chat through a private Ollama service. The one-click installer prepares a small local starter model (`qwen2.5:0.5b`). No external API key is required. Answers may be inaccurate; the assistant cannot read private messages or modify accounts. Admins may disable the assistant. The model can require additional RAM and download time.

**Important:** These integrations remain development-preview functionality. Real cross-browser media, firewall/NAT, optional large meetings, and security audit must pass before a production deployment.

### Calls workspace — real accounts and call history

The **Calls** sidebar button opens a Teams-inspired calling workspace, retaining NovaNexus's purple branding. The left panel searches only active accounts stored in the workspace database; select a real member and press **Call** or **Video**. The right panel reads real PostgreSQL call records with **All, Missed, Incoming, Outgoing and Voicemail** filters, chronological sorting, and repeat-call shortcuts. Answer/end timestamps and session end actions support call duration reporting for completed calls.

**No sample users, fabricated presence or simulated call history are used in this Calls workspace.** When no calls have occurred, the list is empty. The Voicemail filter explicitly says the service is not configured rather than inventing voicemails. Call forwarding likewise needs a future routing service. Browser microphone preference is saved to the user's chat/video preferences.

### Guest meetings and optional passwords (development PR)

Guests can join a normal eight-digit meeting via a direct link or meeting ID using a display name and an optional meeting password, without creating an account. The host may set or clear a meeting password in the meeting pre-join screen. Meeting passwords are stored as Argon2 hashes; the server validates access and returns a short-lived, room-scoped LiveKit token. Direct-call rooms and breakout rooms are not accessible through this guest endpoint. Guests have no workspace/chat/file permissions.

**Status:** Under review; requires successful CI and an actual host/guest/browser call test before production deployment. Existing user sessions and meeting IDs are preserved.

**Next development areas:** Chat file/photo uploads with authorized downloads; permission-scoped LightNAS SMB/NFS or API shares; and an administrator-controlled plugin catalog with signed/approved extensions. These are not implemented by this change.

### Meeting numbers, direct calls and settings

- **Meeting numbers:** NovaNexus reserves unique random eight-digit numbers in PostgreSQL. Join links have the form \`https://10.5.5.51/12345678\` on local IP installs. The number is a sample; the app generates a new one when starting each meeting.
- **Custom meeting links:** In **Admin → Meetings → Public meeting link domain**, an administrator can select an existing HTTPS origin such as \`https://nexu.cyverax.com\`. Links will then end in \`/12345678\` on that domain. The URL setting does not register DNS, deploy a tunnel, open firewalls or configure TURN/WebRTC media; those must already be working. The video service needs reachable media ports or an appropriate relay.
- **Chat calls:** Calling a member creates a private ringing record and shows Accept / Decline in the recipient's workspace. Both users join automatically after acceptance; declining does not enter a room. Ringing calls expire automatically.
- **Video controls:** The meeting toolbar has a bottom-right **More (three dots)** menu for device settings, link copying, local recording and host-managed breakout rooms. The host can create breakouts, assign members and remove rooms. Assigned members are redirected through authenticated tokens.
- **Recording:** The built-in browser recorder saves a WebM recording of the screen/window selected by the user, when browser permissions allow. Screen audio depends on the browser and the selected capture source; this is not server-side recording, cloud archiving or a recording of every independent feed.
- **Chat appearance:** Chat Settings → Display preserves the original themes and now adds solid, aurora, dots, grid and waves backgrounds.
- **Password reset:** Admin → Users lets an administrator choose and confirm a new password of at least eight characters (no generated password), after confirming the administrator's own password. Previous sessions are revoked and the member must change that password at next sign-in.

### One IP for local access and Cloudflare

NovaNexus uses its **original server IP and port 443** for both local browsers and the Cloudflare Tunnel. There is **no separate tunnel IP, 18081 listener, or second HTTPS port**. For example, the same service URL works locally and as Cloudflare's origin: `https://192.168.0.52/`.

**Cloudflare Zero Trust → Networks → Tunnels → Routes:** for `nexus.cyverax.com`, select **HTTPS** and origin **`192.168.0.52:443`**. Leave **Additional application settings → HTTP → HTTP Host Header** blank. The HTTPS origin now accepts Cloudflare's public Host header by default, without changing the local IP, HTTPS port, or TLS certificate. Existing installations must run the updated installer to apply the Caddy route change. This does not add a second IP, hostname, or port. For a public blank page, inspect the browser Network tab: `/` and its `/assets/*.js` requests should return 200 with JavaScript MIME types; a 404 or HTML response for an asset indicates routing or cache mismatch. Remove any previously configured `18081` or localhost origin. The machine running `cloudflared` must be able to reach `192.168.0.52` on TCP 443; the installer does not control Cloudflare's dashboard, tunnel connector, or local firewall.

On an IP-only installation, Caddy issues a certificate using the appliance's local certificate authority, exported to `/opt/novanexus/novanexus-local-root-ca.crt`. Copy that certificate to the **machine/container that actually runs cloudflared** and set Cloudflare **CA Pool** to the *absolute path to that file on the connector machine* (for example, `/etc/cloudflared/novanexus-ca.crt`), **NOT** the certificate's `-----BEGIN CERTIFICATE-----` PEM text. If cloudflared runs inside a container, the file must be mounted into that container and the CA Pool value must be its in-container path. Keep **Disable TLS certificate verification** turned **off**. For the IP origin `192.168.0.52:443`, generally leave **Origin Server Name** empty unless using a certificate for a DNS hostname. Make sure `cloudflared` can actually reach the LAN IP on TCP 443, because certificate settings cannot fix a network timeout. See also the concrete verification command below. Do not add a new public-facing listener or disable origin verification permanently. If Cloudflare displays “Could not find route to edit,” resolve the route/tunnel association in Cloudflare before retrying.

Run `sudo bash /opt/novanexus/scripts/check-cloudflare-origin.sh` on the appliance after upgrading. **If cloudflared is running on the appliance itself**, the CA Pool may reference `/opt/novanexus/novanexus-local-root-ca.crt` provided the connector process can read it. If it runs on a different host or in a container, copying/mounting the CA on the connector is required. To test from the connector host (after copying the CA), run `curl --cacert /path/on/connector/novanexus-ca.crt https://192.168.0.52/api/health`; the expected body contains `"status":"ok"`.  It tests **the same original HTTPS IP:443** with certificate verification. Then test from the connector host using the copied CA, and inspect cloudflared logs for remaining 502 errors. The test does not validate outside-network WebRTC media; LiveKit media requires reachable ports or a separate media relay.

Port **80** is for HTTP-to-HTTPS redirection only. If occupied, the installer chooses a non-conflicting redirect port or reports a conflict; this does not change the HTTPS origin on **443**. The installer will fail if 443 is already occupied rather than switching the main GUI to a different port.

### Real MFA and user identity

The Admin Users screen allows assigning a **username** (3–32 lowercase letters, digits, underscores, or hyphens) as well as name and email. The login screen accepts either the username or email. Users can activate **authenticator-app TOTP** from **Account Security** and receive ten single-use recovery codes; sign-in requires the code after the account password. Keep recovery codes somewhere safe. Administrator password resets do not silently disable MFA.

### Access from both LAN and the internet

The installer now supports **both local-IP HTTPS and an optional public HTTPS hostname** on the same installation. Existing users, meetings, and PostgreSQL volumes are preserved on upgrade. On a default LAN installation, the GUI remains at `https://10.5.5.51/` (replace with your actual server IP). If you supply `NOVANEXUS_PUBLIC_DOMAIN=nexu.cyverax.com` when installing or upgrading, Caddy also serves `https://nexu.cyverax.com/` with automatic publicly trusted TLS, provided the domain's DNS and inbound HTTP/HTTPS work.

The app prefers the configured external hostname when generating shareable meeting URLs, such as `https://nexu.cyverax.com/12345678`. The existing LAN IP address remains an option for internal browsers and administrators. If no public hostname is configured, links use the host you are browsing.

### Troubleshooting calls that ring but have no audio/video on 5G

When the website and incoming call are visible but a remote participant sees `could not establish pc connection`, the WSS control channel has reached LiveKit but the **ICE/WebRTC media candidate is unreachable**. Cloudflare Tunnel's HTTP route for `https://nexus.cyverax.com` does not carry LiveKit's UDP media.

**Proxmox host → Proxmox LXC → LightNAS → nested Linux container → Docker:** verify media ingress through **every** layer (or use an explicitly configured external TURN relay). The standard embedded LiveKit listeners are **TCP 7881**, **UDP 7882**, and fallback **UDP 3478**. The existing HTTPS GUI stays on **`192.168.0.52:443`**; these media ports are not extra website addresses and must be available to outside callers, not just locally. Forward the public gateway's media ports through Proxmox/LightNAS to the NovaNexus Linux container, with the correct firewalls and network mappings. Do not assume the Proxmox host's working `curl https://192.168.0.52/api/health` proves these media ports work. An HTTP-only tunnel cannot solve this by a Host-header setting.

If your Cloudflare Tunnel was created directly in the Cloudflare dashboard, the NovaNexus installer might not know that external calling is required, and could still render `rtc.use_external_ip: false` and a private `node_ip`. For public calls, first configure a reachable WebRTC media path, then inside the **NovaNexus Linux container** run:

```bash
curl -fsSL https://raw.githubusercontent.com/Ceyeberkepp/NovaNexus/main/scripts/install.sh -o /root/novanexus-install.sh
NOVANEXUS_MEDIA_MODE=public bash /root/novanexus-install.sh
bash /opt/novanexus/scripts/check-media.sh
```

The installer saves `NOVANEXUS_MEDIA_MODE=public` for future upgrades and renders LiveKit public ICE candidates using STUN. Use `NOVANEXUS_MEDIA_MODE=lan` for LAN-only deployments; **do not switch to public mode without public media forwarding or a relay**, because changing candidates alone cannot make remote audio/video work. The diagnostic intentionally avoids printing API keys and cannot confirm WAN reachability. Test from a device on cellular data after setting up port forwarding/TURN and check the LiveKit container logs and browser WebRTC diagnostics if still failing.

The iPhone URL in the supplied screenshot is `nexus.ceyeberkeep.com`, while the earlier working route was `nexus.cyverax.com`; verify that **both hostnames**, if intentionally used, point to the intended NovaNexus site and forward WebSocket upgrades. Neither public hostname changes the separate ICE media forwarding requirement.

### Media stability in nested LightNAS/Proxmox deployments

Nexus now renders LiveKit with `skip_external_ip_validation: true` when public media is enabled. This avoids rejecting an otherwise usable public address merely because NAT hairpin/self-validation is blocked inside nested Proxmox LXC and Docker. Both the public and LAN candidates remain advertised. The installer also enables `allow_tcp_fallback`, `tcp_fallback_rtt_threshold: 1500`, and `allow_udp_unstable_fallback`, allowing the SFU to transition an unstable UDP session to a directly reachable ICE/TCP path where possible. On a terminated client connection, the web UI makes up to two delayed, fresh-token reconnection attempts.

**These changes do not replace network infrastructure.** If a corporate firewall blocks both UDP and direct ICE/TCP, Cloudflare Tunnel HTTPS signaling alone cannot transport WebRTC media. A publicly reachable, certificate-valid TURN/TLS service (preferably on its own public TCP 443 endpoint) is required. The one-click installer does **not** silently provision a relay endpoint it does not control, and its successful CI cannot establish remote TURN/TLS availability. Confirm using a 5G phone and a separate corporate-network browser.

**Required router/firewall ingress for direct self-hosting:** TCP **80** (ACME/redirect), TCP **443** (GUI, auth API and secure WebSockets), UDP **7882** and TCP **7881** (WebRTC media), and UDP **3478** (LiveKit's authenticated TURN/UDP fallback). Media ports bypass the HTTP proxy. Do **not** expose PostgreSQL, Ollama or the internal Go/LiveKit API ports (5432, 11434, 3000 or 7880).

The installer can install and configure the services and validate local HTTPS, but **cannot create a DNS record, bypass carrier-grade NAT, automatically reconfigure an upstream router, or verify external clients from inside the network**. Confirm the public hostname, port forwarding, and media from a truly external device. An HTTPS-only tunnel is sufficient for the web UI and signaling, **not** WebRTC UDP/TCP media unless an externally reachable media relay or TURN service is separately configured. TURN/TLS on a trusted public media hostname provides wider coverage for restrictive corporate networks but is not bundled/configured by this installer.

If you already have `https://10.5.5.51`, re-running the one-click installer with the public hostname configured upgrades the existing install in place; it does not destroy saved data. Public exposure is **not production-certified** while the dependency-security audit and end-to-end tests remain incomplete.

## One-click installation (Ubuntu / Debian)

> **Development preview — not production-certified.** This installs the implemented Go API, PostgreSQL, React frontend, HTTPS reverse proxy and LiveKit media service; it does not automatically make guest invitations, webinar-scale conferencing, MFA or MCP production-ready. Review the script before running it with administrator privileges.

**One command** on a fresh Debian/Ubuntu server where you are already `root` (works even when `curl` is not installed):

```bash
apt-get update && apt-get install -y ca-certificates curl && curl -fsSL https://raw.githubusercontent.com/Ceyeberkepp/NovaNexus/main/scripts/install.sh -o /root/novanexus-install.sh && bash /root/novanexus-install.sh
```

This single command installs the bootstrap downloader if needed, then launches the installer. The installer automatically installs the remaining packages and configures **Docker's official APT repository** to install Engine, Buildx, Compose, and containerd. It then builds the Go backend and React frontend, starts PostgreSQL, Caddy HTTPS, LiveKit and the private Ollama AI service, and attempts to pull the starter model. **You do not manually configure Docker or the database.** On systems already containing `curl`, you may use only the download-and-run portion. Review the downloaded installer before running untrusted code as root.

**Video meetings:** Authenticated users can start/join rooms using the built-in camera, microphone, screen-sharing and leave controls. Room limits accept **1–1000** participants; this is a configured room limit, **not** a verified claim that a single host can sustain 1000 simultaneous audio/video streams. The installer publishes **7881/TCP**, **7882/UDP**, and **3478/UDP** (authenticated TURN/UDP fallback) for WebRTC media. These ports must be reachable from participants' devices; Docker and Caddy cannot fix an upstream firewall/router. Private-IP HTTPS must be trusted by client browsers for webcam and WebSocket usage. For high-capacity internet rooms you need appropriate SFU scaling, bandwidth engineering, TURN/NAT and real load testing. Guest access is not yet enabled.

**No domain required:** the installer detects the host IPv4 address and configures `https://SERVER_IP` using a private local TLS certificate authority. On other devices the root CA must be trusted to avoid certificate warnings. A public DNS name can be specified with `NOVANEXUS_DOMAIN` if preferred, with a publicly issued TLS certificate subject to DNS and port requirements. It does not automatically create DNS or modify upstream router/firewall settings.

**Note:** A container or VM must permit Docker and port 443; host-level restrictions cannot be bypassed by an installer. An existing installation is not overwritten.

For details see [INSTALL.md](INSTALL.md). **This is a development preview, not a production-certified installer.**
**Web GUI:** the installer prints `NovaNexus Web GUI: https://SERVER_IP/` at completion. **First login:** username `admin` with a unique randomly generated temporary password printed at installation (no setup code). You must change the password before opening the dashboard. The current bootstrap password is saved in the root-only `/opt/novanexus/.env`.

For installation details, supported environments and known blockers see [INSTALL.md](INSTALL.md). **Never use this development-preview installer on a production host until deployment and release validation are completed.**

## Project overview

| Area | Current state |
| --- | --- |
| Workspace interface | React UI prototype imported |
| Authentication and permissions | Go / PostgreSQL implementation merged; further security testing required |
| Administrator onboarding | Unique initial password with mandatory password change |
| Database | PostgreSQL container bundled with application |
| REST API | Go authentication/user-management API merged; broader APIs remain unimplemented |
| HTTPS | Caddy HTTPS proxy bundled; real-domain certificate test outstanding |
| One-command installation | Installer present on main; full fresh-host test outstanding |
| Messaging and channels | Not production-ready |
| Video calls and conferencing | Not production-ready |
| Calendar and scheduling | Not production-ready |
| MCP and extended integrations | Not implemented and verified |
| Audit logging, backup, recovery, and MFA | Release blockers |

**Do not interpret the UI prototype as a fully working service.** The existing backend and deployment foundation has been merged, but the broader service remains incomplete.

## Planned architecture

```text
                     HTTPS :443
                         |
                Caddy reverse proxy
                         |
               Go application / API
                    |         |
               React UI   PostgreSQL
```

The backend is being implemented in **Go**. New browser API code is being written in **TypeScript** with strict type checks. The original React interface still contains JSX/JavaScript and is being modernized. No claim is made that programming-language choice alone guarantees security.

## One-command installer

The goal is **one install command**, with the installer automatically preparing all required runtime services. The development installer covers:

1. Confirming a supported Ubuntu/Debian host and architecture.
2. Installing missing tools, Docker Engine, and Docker Compose.
3. Collecting the public domain name and TLS registration email.
4. Pulling the application and building the React frontend and Go API.
5. Creating PostgreSQL and administrator-bootstrap credentials.
6. Starting the database, application, and HTTPS reverse proxy.
7. Checking the HTTPS health endpoint before reporting completion.

Docker is an **implementation detail** of the packaged runtime; users should not need to install its components individually. A public domain with correct DNS and network access is required for publicly trusted HTTPS certificates.

**The installer remains a development preview.** Do not deploy this branch on a production machine or assume a complete collaboration platform merely because its containers start.

The foundational Go/HTTPS installer changes were merged in [production-hardening PR #2](https://github.com/Ceyeberkepp/NovaNexus/pull/2).

## Initial administrator

The development installer provisions the requested first-login credentials:

- **Username:** `admin`
- **Temporary password:** unique random password displayed by the installer (no setup code)
- **First-login requirement:** change the temporary password (minimum 8 characters) before the workspace dashboard becomes available

The known default credentials must **not** provide unrestricted access. Administrator recovery, MFA, and broader account security still require review before public deployment.

## Development

The imported frontend uses Vite, React, Tailwind CSS, and Lucide. For local frontend-only development on a trusted machine:

```bash
npm install
npm run dev
```

This runs the UI development server; it does **not** automatically deploy the Go API, PostgreSQL, or HTTPS and must **not** be exposed as a production workspace.

The Go API, deployment stack, first-login authentication, and container smoke tests were merged through [PR #2](https://github.com/Ceyeberkepp/NovaNexus/pull/2). They are still not a complete production-ready collaboration system.

## Security and source licensing

NovaNexus is intended to be **proprietary**, not an open-source project. Third-party packages retain their own licenses. A proprietary license notice alone does not make a public repository private or prevent people from viewing its source.

Before production deployment:

- Make the GitHub repository **private** if the source must not be publicly accessible.
- Apply branch protection, required checks/reviews, and maintainer MFA.
- Verify login, authorization, secret storage, backups, restoration, updates, and full TLS deployment.
- Complete end-to-end testing for every advertised subsystem.

See the merged [security and deployment work in PR #2](https://github.com/Ceyeberkepp/NovaNexus/pull/2).

## Roadmap

**Priority 1:** secure Go authentication and database-backed user administration, deployment validation, HTTPS, and the single-command installer.

**Priority 2:** persistent collaboration services, actual conferencing infrastructure, messaging, scheduling, and role-checked APIs.

**Priority 3:** MCP integrations, auditability, monitoring, backup/recovery, and release hardening.

---

**Status:** Active development. **No production release is certified.**


### Optional GIPHY GIF search (direct and group chats)

Create browser API keys in the [GIPHY Developer Dashboard](https://developers.giphy.com/dashboard/), one per chat section. Configure `NEXUS_GIPHY_CHAT_KEY` and `NEXUS_GIPHY_GROUP_KEY` in the deployment environment, then recreate only the app service. These keys are intentionally provided to authenticated browsers; do not use privileged credentials. With no keys, the existing built-in picker remains available. The browser calls GIPHY directly with PG content filtering; chat history stores only a versioned GIPHY ID, not media bytes or provider URLs. Review GIPHY attribution marks and production approval before public rollout. GIPHY sees search queries and media requests, but Nexus does not send chat text or identity to the provider. Built-in GIFs remain separate.

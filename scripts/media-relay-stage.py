#!/usr/bin/env python3
"""Prepare an authenticated same-host relay trial; no service is restarted."""
import argparse
import copy
import ipaddress
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile

import yaml

IMAGE = "novanexus-media-relay:4.19.2-r0"
STAGE = "media-relay-staging"
RELAY_GID = 65534
# Restrict the initial test to directly reachable private networks.
PRIVATE_NETS = tuple(ipaddress.ip_network(x) for x in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))


def private_ip(value):
    ip = ipaddress.IPv4Address(value)
    if not any(ip in net for net in PRIVATE_NETS):
        raise ValueError("LAN IPv4 address required")
    return str(ip)


def port(value):
    if isinstance(value, bool) or not isinstance(value, int) or not 1024 <= value <= 65535 or value in {3478, 7880, 7881, 7882}:
        raise ValueError("choose an unused alternate TCP port (1024-65535)")
    return value


def hostname(value):
    if not re.fullmatch(r"(?=.{4,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", value):
        raise ValueError("existing certificate DNS name required")
    return value.lower()


def plan(config, lan, tcp_port, secret, tls=None):
    lan, tcp_port = private_ip(lan), port(tcp_port)
    if not re.fullmatch(r"[a-f0-9]{64}", secret):
        raise ValueError("invalid generated shared secret")
    if not isinstance(config, dict) or not isinstance(config.get("rtc"), dict):
        raise ValueError("existing LiveKit configuration required")
    rtc = config["rtc"]
    if rtc.get("udp_port") != 7882 or rtc.get("tcp_port") != 7881:
        raise ValueError("custom media ports require manual review")
    if rtc.get("turn_servers"):
        raise ValueError("existing relay configuration requires manual review")
    if config.get("turn", {}).get("enabled") is not True:
        raise ValueError("existing embedded TURN must stay enabled")
    entries = [{"host": lan, "port": tcp_port, "protocol": "tcp", "secret": secret, "ttl": 14400}]
    lines = [
        f"listening-port={tcp_port}", "no-udp", "no-dtls", "no-tcp-relay", "no-cli",
        "no-multicast-peers", "secure-stun", "fingerprint", "use-auth-secret",
        f"static-auth-secret={secret}", f"realm={lan}",
        "denied-peer-ip=0.0.0.0-255.255.255.255",
        "denied-peer-ip=::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff",
        f"allowed-peer-ip={lan}", "min-port=49160", "max-port=49259",
        "user-quota=12", "total-quota=80", "pidfile=/tmp/nexus-turn.pid",
    ]
    ports = [f"{lan}:{tcp_port}:{tcp_port}/tcp"]
    mounts = [f"./{STAGE}/turnserver.conf:/etc/nexus-turn/turnserver.conf:ro"]
    if tls:
        domain, tls_port = hostname(tls[0]), port(tls[1])
        if tls_port == tcp_port:
            raise ValueError("relay ports must be different")
        entries.append({"host": domain, "port": tls_port, "protocol": "tls", "secret": secret, "ttl": 14400})
        lines += [f"tls-listening-port={tls_port}", "cert=/etc/nexus-turn/fullchain.pem", "pkey=/etc/nexus-turn/privkey.pem"]
        ports.append(f"{lan}:{tls_port}:{tls_port}/tcp")
        mounts.extend([f"./{STAGE}/{name}:/etc/nexus-turn/{name}:ro" for name in ("fullchain.pem", "privkey.pem")])
    else:
        lines.append("no-tls")
    new = copy.deepcopy(config)
    new["rtc"]["turn_servers"] = entries
    compose = {
        "services": {
            "livekit": {"volumes": [f"./{STAGE}/livekit.yaml:/etc/livekit.yaml:ro"]},
            "nexus-media-relay": {
                "image": IMAGE, "build": {"context": "./docker/media-relay"}, "user": "65534:65534", "restart": "unless-stopped",
                "command": ["-c", "/etc/nexus-turn/turnserver.conf", "--log-file=stdout"],
                "ports": ports, "volumes": mounts, "networks": ["media-relay"],
                "security_opt": ["no-new-privileges:true"], "cap_drop": ["ALL"],
            },
        },
        "networks": {"media-relay": {"driver": "bridge", "enable_ipv6": False}},
    }
    return new, "\n".join(lines) + "\n", compose


def openssl(*args):
    return subprocess.run(["openssl", *map(str, args)], check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def validate_cert(cert, key, domain):
    openssl("verify", "-verify_hostname", domain, "-purpose", "sslserver", "-untrusted", cert, cert)
    openssl("x509", "-in", cert, "-noout", "-checkend", "86400")
    if openssl("x509", "-in", cert, "-pubkey", "-noout") != openssl("pkey", "-in", key, "-pubout", "-passin", "pass:"):
        raise ValueError("certificate and key mismatch")


def write_private(path, data, relay=False):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as stream:
        stream.write(data)
    if relay:
        os.chown(path, 0, RELAY_GID)
        path.chmod(0o640)


def stage(root, lan, tcp_port, tls=None):
    root = Path(root)
    final = root / STAGE
    if final.exists() or final.is_symlink():
        raise ValueError("existing staging directory; refuse overwrite")
    original = yaml.safe_load((root / "livekit.yaml").read_text())
    new, relay, overlay = plan(original, lan, tcp_port, secrets.token_hex(32), tls)
    if tls:
        validate_cert(tls[2], tls[3], tls[0])
    tmp = Path(tempfile.mkdtemp(prefix=".media-relay-stage-", dir=root))
    try:
        write_private(tmp / "livekit.yaml", yaml.safe_dump(new, sort_keys=False).encode())
        write_private(tmp / "turnserver.conf", relay.encode(), relay=True)
        write_private(tmp / "compose.yml", yaml.safe_dump(overlay, sort_keys=False).encode())
        if tls:
            for name, source in (("fullchain.pem", tls[2]), ("privkey.pem", tls[3])):
                write_private(tmp / name, Path(source).read_bytes(), relay=True)
        if yaml.safe_load((tmp / "livekit.yaml").read_text()) != new:
            raise ValueError("candidate serialization failed")
        final.mkdir(mode=0o700)
        try:
            for file in tmp.iterdir():
                os.replace(file, final / file.name)
        except Exception:
            shutil.rmtree(final)
            raise
    finally:
        shutil.rmtree(tmp)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lan-ip", required=True)
    parser.add_argument("--tcp-port", type=int, default=3479)
    parser.add_argument("--tls-host")
    parser.add_argument("--tls-port", type=int, default=5349)
    parser.add_argument("--certificate", type=Path)
    parser.add_argument("--private-key", type=Path)
    a = parser.parse_args()
    if os.geteuid() != 0:
        parser.error("run as root to protect relay credentials")
    tls_fields = [a.tls_host, a.certificate, a.private_key]
    if any(tls_fields) and not all(tls_fields):
        parser.error("TLS requires existing hostname, certificate and private key together")
    tls = (a.tls_host, a.tls_port, a.certificate, a.private_key) if all(tls_fields) else None
    try:
        stage(Path(__file__).resolve().parent.parent, a.lan_ip, a.tcp_port, tls)
    except (ValueError, OSError, yaml.YAMLError, subprocess.CalledProcessError):
        parser.exit(1, "Relay staging refused; check LAN address, ports, existing config and TLS prerequisites. No services changed.\n")
    print("Same-host relay candidate staged. No services changed. Review trial activation and rollback documentation.")


if __name__ == "__main__":
    main()

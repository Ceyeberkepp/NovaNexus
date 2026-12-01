#!/usr/bin/env python3
"""Prepare a separate LiveKit configuration; never overwrite the source."""
import argparse
import re
from pathlib import Path

def prepare(text, host):
    if not re.fullmatch(r"(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]*", host):
        raise ValueError("Expected a DNS hostname")
    lines = text.splitlines(keepends=True)
    starts = [i for i, line in enumerate(lines) if re.match(r"^turn:\s*(?:#.*)?$", line.rstrip())]
    if len(starts) != 1:
        raise ValueError("Expected one existing TURN block")
    start = starts[0]
    end = next((i for i in range(start+1,len(lines)) if lines[i].strip() and not lines[i].startswith((" ","#","\t"))),len(lines))
    body = lines[start+1:end]
    if not any(re.fullmatch(r"  enabled:\s*true\s*", line) for line in body):
        raise ValueError("Existing TURN must be enabled")
    fields = {"domain":host,"tls_port":"5349","cert_file":"/etc/turn-tls/fullchain.pem","key_file":"/etc/turn-tls/privkey.pem","external_tls":"false"}
    for line in body:
        match = re.match(r"^\s+([a-z_]+)\s*:",line)
        if match and match.group(1) in fields:
            raise ValueError("Existing TLS settings require manual review")
    return "".join(lines[:start+1]+[f"  {k}: {v}\n" for k,v in fields.items()]+lines[start+1:])

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source",type=Path)
    p.add_argument("destination",type=Path)
    p.add_argument("hostname")
    a = p.parse_args()
    result = prepare(a.source.read_text(),a.hostname)
    with a.destination.open("x") as f:
        f.write(result)

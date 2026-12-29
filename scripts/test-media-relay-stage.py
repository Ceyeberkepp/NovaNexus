import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
spec = importlib.util.spec_from_file_location("relay", Path(__file__).with_name("media-relay-stage.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
BASE = {"rtc": {"tcp_port": 7881, "udp_port": 7882, "allow_tcp_fallback": True}, "turn": {"enabled": True, "udp_port": 3478}, "keys": {"test": "fixture"}}
SECRET = "ab" * 32

class Relay(unittest.TestCase):
    def test_tcp_preserves_existing(self):
        new, conf, compose = m.plan(BASE, "192.168.0.52", 3479, SECRET)
        self.assertEqual(new["turn"], BASE["turn"])
        self.assertEqual(new["keys"], BASE["keys"])
        self.assertEqual({k:v for k,v in new["rtc"].items() if k != "turn_servers"}, BASE["rtc"])
        self.assertNotIn("turn_servers", BASE["rtc"])
        self.assertEqual(new["rtc"]["turn_servers"][0]["protocol"], "tcp")
        self.assertIn("no-tls", conf)
        self.assertIn("allowed-peer-ip=192.168.0.52", conf)
        self.assertIn("no-tcp-relay", conf)
        self.assertEqual(compose["services"]["nexus-media-relay"]["ports"], ["192.168.0.52:3479:3479/tcp"])
        self.assertNotIn("https", compose["services"])
        self.assertEqual(compose["services"]["nexus-media-relay"]["build"]["context"], "./docker/media-relay")
        self.assertEqual(compose["services"]["nexus-media-relay"]["cap_drop"], ["ALL"])

    def test_tls_advertises_actual_port(self):
        new, conf, compose = m.plan(BASE, "192.168.0.52", 3479, SECRET, ("nexus.example.com", 5349))
        tls = new["rtc"]["turn_servers"][1]
        self.assertEqual((tls["host"], tls["port"], tls["protocol"]), ("nexus.example.com", 5349, "tls"))
        self.assertIn("tls-listening-port=5349", conf)
        self.assertNotIn("no-tls", conf)
        self.assertEqual(compose["services"]["nexus-media-relay"]["ports"], ["192.168.0.52:3479:3479/tcp", "192.168.0.52:5349:5349/tcp"])

    def test_bad_inputs(self):
        for ip, p in [("8.8.8.8",3479),("127.0.0.1",3479),("192.168.0.52",443),("192.168.0.52",7881)]:
            with self.subTest(ip=ip, p=p), self.assertRaises(ValueError):
                m.plan(BASE, ip, p, SECRET)
        with self.assertRaises(ValueError):
            m.plan(BASE, "192.168.0.52", 3479, SECRET, ("nexus.example.com",3479))
        with self.assertRaises(ValueError):
            m.plan(BASE, "192.168.0.52", 3479, "fake")

    def test_stage_preserves_base_and_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            orig = m.yaml.safe_dump(BASE)
            (root / "livekit.yaml").write_text(orig)
            with patch.object(m.os, "chown"):
                m.stage(root, "192.168.0.52",3479)
                target = root / m.STAGE
                self.assertEqual((target / "livekit.yaml").stat().st_mode & 0o777, 0o600)
                self.assertEqual((target / "turnserver.conf").stat().st_mode & 0o777, 0o640)
                self.assertEqual(target.stat().st_mode & 0o777, 0o700)
                self.assertEqual((root / "livekit.yaml").read_text(),orig)
                with self.assertRaises(ValueError):
                    m.stage(root,"192.168.0.52",3479)

    def test_custom_relay_refused(self):
        with self.assertRaises(ValueError):
            m.plan({**BASE,"rtc":{**BASE["rtc"],"turn_servers":[{"host":"existing"}]}}, "192.168.0.52",3479,SECRET)

if __name__ == "__main__":
    unittest.main()

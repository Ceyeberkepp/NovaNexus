import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location("config", pathlib.Path(__file__).with_name("turn-tls-config.py"))
config = importlib.util.module_from_spec(spec)
spec.loader.exec_module(config)

class TurnConfigTest(unittest.TestCase):
    def test_preserve_existing_settings(self):
        source = "rtc:\n  udp_port: 7882\nturn:\n  enabled: true\n  udp_port: 3478\nkeys:\n  example: secret\n"
        result = config.prepare(source, "turn.example.com")
        self.assertIn("  tls_port: 5349\n", result)
        self.assertIn("  domain: turn.example.com\n", result)
        self.assertIn("  udp_port: 3478\n", result)
        self.assertIn("rtc:\n  udp_port: 7882\n", result)
        self.assertTrue(result.endswith("keys:\n  example: secret\n"))
    def test_reject_existing_tls(self):
        with self.assertRaises(ValueError):
            config.prepare("turn:\n  enabled: true\n  tls_port: 443\n", "turn.example.com")
    def test_reject_invalid_hostname(self):
        with self.assertRaises(ValueError):
            config.prepare("turn:\n  enabled: true\n", "bad\nkey: value")
    def test_reject_disabled_turn(self):
        with self.assertRaises(ValueError):
            config.prepare("turn:\n  enabled: false\n", "turn.example.com")

if __name__ == "__main__":
    unittest.main()

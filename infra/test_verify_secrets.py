import importlib.util
import unittest
from pathlib import Path


spec = importlib.util.spec_from_file_location('secret_scanner', Path(__file__).with_name('verify-secrets.py'))
scanner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scanner)


class SecretScannerTests(unittest.TestCase):
    def test_detects_github_tokens_without_printing_them(self):
        synthetic = b'gh' + b'p_' + b'a' * 36
        self.assertTrue(scanner.matching(synthetic, []))
        self.assertFalse(scanner.matching(b'example-placeholder', []))

    def test_detects_known_runtime_credentials(self):
        self.assertTrue(scanner.matching(b'prefix-synthetic-value-suffix', [b'synthetic-value']))
        self.assertFalse(scanner.matching(b'example', [b'synthetic-value']))


if __name__ == '__main__':
    unittest.main()

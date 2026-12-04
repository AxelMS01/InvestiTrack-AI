import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class InitEnvironmentTests(unittest.TestCase):
    def setUp(self):
        self.repo = Path(__file__).resolve().parent.parent

    def test_generated_ai_secrets_and_external_gemini_key(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "infra").mkdir()
            shutil.copyfile(self.repo / "infra" / "init-env.py", root / "infra" / "init-env.py")
            shutil.copyfile(self.repo / ".env.example", root / ".env.example")
            output = root / ".env.test"
            subprocess.run(
                [sys.executable, str(root / "infra" / "init-env.py"), "--output", output.name],
                check=True,
                capture_output=True,
                text=True,
            )
            values = dict(line.split("=", 1) for line in output.read_text(encoding="utf-8").splitlines()
                          if "=" in line and not line.startswith("#"))

        self.assertTrue(values["AI_DB_PASSWORD"])
        self.assertTrue(values["AI_CLIENT_SECRET"])
        self.assertEqual(values["GEMINI_API_KEY"], "")
        self.assertEqual(values["GEMINI_MODEL"], "gemini-3.5-flash-lite")

    def test_existing_environment_is_preserved_and_missing_ai_values_added(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "infra").mkdir()
            shutil.copyfile(self.repo / "infra" / "init-env.py", root / "infra" / "init-env.py")
            shutil.copyfile(self.repo / ".env.example", root / ".env.example")
            environment = root / ".env"
            environment.write_text("EXISTING_VALUE=keep-me\n", encoding="utf-8")
            subprocess.run(
                [sys.executable, str(root / "infra" / "init-env.py")],
                check=True,
                capture_output=True,
                text=True,
            )
            values = dict(line.split("=", 1) for line in environment.read_text(encoding="utf-8").splitlines()
                          if "=" in line and not line.startswith("#"))

        self.assertEqual(values["EXISTING_VALUE"], "keep-me")
        self.assertTrue(values["AI_DB_PASSWORD"])
        self.assertTrue(values["AI_CLIENT_SECRET"])
        self.assertEqual(values["GEMINI_API_KEY"], "")
        self.assertEqual(values["GEMINI_MODEL"], "gemini-3.5-flash-lite")


if __name__ == "__main__":
    unittest.main()

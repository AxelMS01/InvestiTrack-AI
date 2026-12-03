import contextlib
import csv
import importlib.util
import io
import unittest
from pathlib import Path
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("inventory", Path(__file__).with_name("check-profile-subjects.py"))
inventory = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inventory)


class InventoryTest(unittest.TestCase):
    def run_inventory(self, profiles, keycloak):
        files = {"profiles.csv": profiles, "keycloak.csv": keycloak}
        output, error = io.StringIO(), io.StringIO()
        with patch("sys.argv", ["inventory", "profiles.csv", "keycloak.csv"]), \
             patch("builtins.open", side_effect=lambda path, **kwargs: io.StringIO(files[path])), \
             contextlib.redirect_stdout(output), contextlib.redirect_stderr(error):
            status = inventory.main()
        return status, output.getvalue()

    def test_reports_only_unmatched_subjects(self):
        status, output = self.run_inventory("identity_id,identity_subject\na,one\nb,two\n",
                                            "keycloak_id\none\n")
        self.assertEqual(status, 0)
        self.assertEqual(list(csv.reader(output.splitlines())), [
            ["identity_id", "identity_subject", "finding"],
            ["b", "two", "NOT_IN_KEYCLOAK_INVENTORY"]])

    def test_rejects_empty_or_invalid_inventories(self):
        for source in ("keycloak_id\n", "wrong_column\none\n", "keycloak_id\n\"\"\n"):
            with self.subTest(source=source):
                status, output = self.run_inventory("identity_id,identity_subject\na,one\n", source)
                self.assertEqual(status, 2)
                self.assertEqual(output, "")


if __name__ == "__main__":
    unittest.main()

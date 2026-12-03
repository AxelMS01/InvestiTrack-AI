import copy
import importlib.util
import os
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("PUBLIC_ORIGIN", "https://example.invalid")
spec = importlib.util.spec_from_file_location("configure_realm", Path(__file__).with_name("configure-realm.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class RealmUpdateTests(unittest.TestCase):
    def test_preserves_existing_settings_and_is_repeatable(self):
        state = {
            "realm": {"realm": "investitrack", "sslRequired": "none", "registrationAllowed": False},
            "client": {"id": "client-id", "clientId": "investitrack-web", "publicClient": True,
                       "redirectUris": ["http://localhost:8080/auth/callback"],
                       "webOrigins": ["http://localhost:8080"],
                       "attributes": {"pkce.code.challenge.method": "S256",
                                      "post.logout.redirect.uris": "http://localhost:8080/login"}},
        }

        def request(path, method="GET", body=None, token=None, form=False):
            if "openid-connect/token" in path:
                return {"access_token": "test-token"}
            key = "client" if "/clients" in path else "realm"
            if method == "PUT":
                state[key] = copy.deepcopy(body)
                return None
            return [copy.deepcopy(state[key])] if key == "client" else copy.deepcopy(state[key])

        with patch.dict(os.environ, {"KEYCLOAK_SETUP_ADMIN_USERNAME": "test", "KEYCLOAK_SETUP_ADMIN_PASSWORD": "test"}), \
             patch.object(module, "request", side_effect=request):
            module.main()
            after_first = copy.deepcopy(state)
            module.main()
        self.assertEqual(state, after_first)
        self.assertEqual(state["realm"]["sslRequired"], "external")
        self.assertFalse(state["realm"]["registrationAllowed"])
        self.assertEqual(state["client"]["attributes"]["pkce.code.challenge.method"], "S256")
        self.assertIn(module.origin + "/auth/callback", state["client"]["redirectUris"])
        self.assertIn("http://localhost:8080/auth/callback", state["client"]["redirectUris"])

    def test_wildcard_prevents_any_write(self):
        writes = []

        def request(path, method="GET", body=None, token=None, form=False):
            if method == "PUT":
                writes.append(path)
            if "openid-connect/token" in path:
                return {"access_token": "test-token"}
            if "/clients" in path:
                return [{"id": "x", "clientId": "investitrack-web", "publicClient": True,
                         "redirectUris": ["*"]}]
            return {"realm": "investitrack"}

        with patch.dict(os.environ, {"KEYCLOAK_SETUP_ADMIN_USERNAME": "test", "KEYCLOAK_SETUP_ADMIN_PASSWORD": "test"}), \
             patch.object(module, "request", side_effect=request), self.assertRaises(SystemExit):
            module.main()
        self.assertEqual(writes, [])


if __name__ == "__main__":
    unittest.main()

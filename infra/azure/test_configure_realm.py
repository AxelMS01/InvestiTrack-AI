import copy
import importlib.util
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
import unittest
from unittest.mock import patch

os.environ.setdefault("PUBLIC_ORIGIN", "https://example.invalid")
spec = importlib.util.spec_from_file_location("configure_realm", Path(__file__).with_name("configure-realm.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def new_state():
    return {
        "realm": {"realm": "investitrack", "sslRequired": "none", "registrationAllowed": False},
        "clients": [
            {"id": "browser-id", "clientId": "investitrack-web", "publicClient": True,
             "redirectUris": ["http://localhost:8080/auth/callback"],
             "webOrigins": ["http://localhost:8080"],
             "attributes": {"pkce.code.challenge.method": "S256",
                            "post.logout.redirect.uris": "http://localhost:8080/login"}},
            {"id": "unrelated-id", "clientId": "existing-service", "publicClient": False,
             "enabled": True, "serviceAccountsEnabled": True, "description": "preserve me"},
        ],
        "scopes": [],
        "client_defaults": {},
        "client_optionals": {},
        "mappers": {},
    }


def fake_request(state, writes):
    root = "/admin/realms/investitrack"

    def request(path, method="GET", body=None, token=None, form=False):
        parsed = urlsplit(path)
        route = parsed.path
        if route.endswith("/protocol/openid-connect/token"):
            return {"access_token": "test-token"}
        if route == root:
            if method == "PUT":
                writes.append(route)
                state["realm"] = copy.deepcopy(body)
                return None
            return copy.deepcopy(state["realm"])
        if route == root + "/clients" and parsed.query:
            query = parse_qs(parsed.query)
            client_id = query["clientId"][0]
            return [copy.deepcopy(client) for client in state["clients"]
                    if client.get("clientId") == client_id]
        if route == root + "/clients":
            writes.append(route)
            client = copy.deepcopy(body)
            client["id"] = "ai-client-id"
            state["clients"].append(client)
            state["client_defaults"][client["id"]] = []
            state["client_optionals"][client["id"]] = []
            state["mappers"][client["id"]] = []
            return None
        if route == root + "/client-scopes":
            if method == "POST":
                writes.append(route)
                scope = copy.deepcopy(body)
                scope["id"] = "scope-" + scope["name"].replace(":", "-")
                state["scopes"].append(scope)
                return None
            return copy.deepcopy(state["scopes"])
        if route.startswith(root + "/client-scopes/") and method == "PUT":
            writes.append(route)
            scope_id = route.rsplit("/", 1)[1]
            for index, scope in enumerate(state["scopes"]):
                if scope["id"] == scope_id:
                    state["scopes"][index] = copy.deepcopy(body)
                    return None
            raise AssertionError("unknown client scope")
        if route.startswith(root + "/clients/ai-client-id/"):
            suffix = route[len(root + "/clients/ai-client-id/"):]
            scope_kind = suffix.split("/", 1)[0]
            if scope_kind in ("default-client-scopes", "optional-client-scopes"):
                key = "client_defaults" if scope_kind.startswith("default") else "client_optionals"
                if method == "PUT" and "/" in suffix:
                    writes.append(route)
                    scope_id = route.rsplit("/", 1)[1]
                    state[key]["ai-client-id"].append(scope_id)
                    return None
                scope_ids = state[key]["ai-client-id"]
                return [copy.deepcopy(scope) for scope in state["scopes"] if scope["id"] in scope_ids]
            if suffix == "protocol-mappers/models":
                if method == "POST":
                    writes.append(route)
                    mapper = copy.deepcopy(body)
                    mapper["id"] = "mapper-" + mapper["name"]
                    state["mappers"]["ai-client-id"].append(mapper)
                    return None
                return copy.deepcopy(state["mappers"]["ai-client-id"])
            if suffix.startswith("protocol-mappers/models/") and method == "PUT":
                writes.append(route)
                mapper_id = suffix.rsplit("/", 1)[1]
                for index, mapper in enumerate(state["mappers"]["ai-client-id"]):
                    if mapper["id"] == mapper_id:
                        state["mappers"]["ai-client-id"][index] = copy.deepcopy(body)
                        return None
                raise AssertionError("unknown protocol mapper")
        if route == root + "/clients/browser-id" and method == "PUT":
            writes.append(route)
            client = next(client for client in state["clients"] if client["id"] == "browser-id")
            client.clear()
            client.update(copy.deepcopy(body))
            return None
        raise AssertionError("unexpected Keycloak request: " + method + " " + path)

    return request


class RealmUpdateTests(unittest.TestCase):
    def test_import_realm_defines_ai_client_and_document_scopes(self):
        realm_path = Path(__file__).parents[1] / "keycloak" / "investitrack-realm.json"
        realm = json.loads(realm_path.read_text(encoding="utf-8"))
        client = next(client for client in realm["clients"] if client["clientId"] == "ai-service")
        scopes = {scope["name"] for scope in realm["clientScopes"]}
        mappers = {mapper["name"]: mapper["config"] for mapper in client["protocolMappers"]}

        self.assertFalse(client["publicClient"])
        self.assertTrue(client["serviceAccountsEnabled"])
        self.assertEqual(client["defaultClientScopes"], ["document:index"])
        self.assertEqual(client["optionalClientScopes"], ["document:source"])
        self.assertTrue({"document:index", "document:source"} <= scopes)
        self.assertEqual(mappers["sub"]["claim.value"], "ai-service")
        self.assertEqual(mappers["client_id"]["claim.value"], "ai-service")
        self.assertEqual(mappers["document-service"]["included.custom.audience"], "document-service")

    def test_preserves_existing_clients_and_repeatably_configures_ai(self):
        state = new_state()
        writes = []
        request = fake_request(state, writes)
        env = {
            "KEYCLOAK_SETUP_ADMIN_USERNAME": "test",
            "KEYCLOAK_SETUP_ADMIN_PASSWORD": "test",
            "AI_CLIENT_SECRET": "test-ai-secret",
        }
        with patch.dict(os.environ, env), patch.object(module, "request", side_effect=request):
            module.main()
            after_first = copy.deepcopy(state)
            ai_writes_after_first = [path for path in writes
                                     if "ai-client-id" in path or path == "/admin/realms/investitrack/clients"
                                     or path.endswith("/client-scopes")]
            module.main()

        self.assertEqual(state, after_first)
        self.assertEqual(state["realm"]["sslRequired"], "external")
        self.assertFalse(state["realm"]["registrationAllowed"])
        browser = next(client for client in state["clients"] if client["clientId"] == "investitrack-web")
        self.assertEqual(browser["attributes"]["pkce.code.challenge.method"], "S256")
        self.assertIn(module.origin + "/auth/callback", browser["redirectUris"])
        self.assertIn("http://localhost:8080/auth/callback", browser["redirectUris"])
        self.assertEqual(
            next(client for client in state["clients"] if client["clientId"] == "existing-service")["description"],
            "preserve me",
        )
        ai = next(client for client in state["clients"] if client["clientId"] == "ai-service")
        self.assertFalse(ai["publicClient"])
        self.assertTrue(ai["serviceAccountsEnabled"])
        self.assertEqual(len(state["client_defaults"][ai["id"]]), 1)
        self.assertEqual(len(state["client_optionals"][ai["id"]]), 1)
        mapper_claims = {mapper["name"]: mapper["config"] for mapper in state["mappers"][ai["id"]]}
        self.assertEqual(mapper_claims["sub"]["claim.value"], "ai-service")
        self.assertEqual(mapper_claims["client_id"]["claim.value"], "ai-service")
        self.assertEqual(mapper_claims["document-service"]["included.custom.audience"], "document-service")
        ai_writes_after_second = [path for path in writes
                                  if "ai-client-id" in path or path == "/admin/realms/investitrack/clients"
                                  or path.endswith("/client-scopes")]
        self.assertEqual(ai_writes_after_second, ai_writes_after_first)
        self.assertNotIn("/admin/realms/investitrack/clients/ai-client-id", writes)

    def test_wildcard_prevents_any_write(self):
        state = new_state()
        state["clients"][0]["redirectUris"] = ["*"]
        writes = []
        with patch.dict(os.environ, {
            "KEYCLOAK_SETUP_ADMIN_USERNAME": "test",
            "KEYCLOAK_SETUP_ADMIN_PASSWORD": "test",
            "AI_CLIENT_SECRET": "test-ai-secret",
        }), patch.object(module, "request", side_effect=fake_request(state, writes)), self.assertRaises(SystemExit):
            module.main()
        self.assertEqual(writes, [])


if __name__ == "__main__":
    unittest.main()

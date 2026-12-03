import importlib.util
import base64
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch


class SetupTest(unittest.TestCase):
    def test_setup_can_be_repeated_without_creating_duplicate_client_or_role(self):
        env = {"KEYCLOAK_ADMIN_CLIENT_SECRET": "test-only", "KEYCLOAK_SETUP_ADMIN_USERNAME": "admin",
               "KEYCLOAK_SETUP_ADMIN_PASSWORD": "test-only"}
        with patch.dict(os.environ, env):
            spec = importlib.util.spec_from_file_location("setup_user_admin", Path(__file__).with_name("setup-user-admin.py"))
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            state = {"client": None, "roles": [], "mappers": [], "profile": {"attributes": []}, "creates": 0, "assigns": 0}

            def request(path, method="GET", data=None, token=None, form=False):
                if "/protocol/openid-connect/token" in path:
                    payload = base64.urlsafe_b64encode(json.dumps({"sub": "service-user"}).encode()).decode().rstrip("=")
                    return {"access_token": "header." + payload + ".signature"}
                if path == module.ADMIN:
                    return {"duplicateEmailsAllowed": False}
                if path.endswith("/client-scopes"):
                    return [{"id": "admin-scope", "name": "kc-admin-api"}]
                if path.endswith("/users/profile"):
                    if method == "PUT":
                        state["profile"] = data
                    return state["profile"]
                if path.endswith("/default-client-scopes/admin-scope"):
                    return None
                if "/users?" in path:
                    return []
                if path.endswith("/clients?clientId=realm-management"):
                    return [{"id": "management", "clientId": "realm-management"}]
                if "/clients?clientId=" in path:
                    return [state["client"]] if state["client"] else []
                if path.endswith("/clients") and method == "POST":
                    state["client"] = dict(data, id="dedicated")
                    state["creates"] += 1
                    return None
                if path.endswith("/clients/dedicated") and method == "PUT":
                    state["client"] = data
                    return None
                if path.endswith("/clients/dedicated/service-account-user"):
                    return {"id": "service-user"}
                if "/clients/dedicated/protocol-mappers/models" in path:
                    if method == "GET":
                        return state["mappers"]
                    if method == "POST":
                        state["mappers"].append(dict(data, id="mapper-" + str(len(state["mappers"]))))
                    return None
                if path.endswith("/clients/management/roles/manage-users"):
                    return {"id": "role", "name": "manage-users"}
                if path.endswith("/role-mappings/clients/management"):
                    if method == "POST":
                        state["roles"].extend(data)
                        state["assigns"] += 1
                        return None
                    return state["roles"]
                self.fail("Unexpected setup request: " + path)

            with patch.object(module, "request", side_effect=request):
                module.main()
                module.main()
            self.assertEqual(state["creates"], 1)
            self.assertEqual(state["assigns"], 1)
            self.assertEqual(len(state["mappers"]), 2)
            self.assertEqual(state["profile"]["attributes"][0]["permissions"]["edit"], ["admin"])
            self.assertFalse(state["client"]["publicClient"])
            self.assertEqual([r["name"] for r in state["roles"]], ["manage-users"])


if __name__ == "__main__":
    unittest.main()

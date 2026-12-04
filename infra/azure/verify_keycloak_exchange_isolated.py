"""Exercise real Keycloak token exchange against a disposable localhost instance.

This script creates synthetic users in an isolated realm. It prints no tokens.
"""
import base64
import importlib.util
import json
import os
from pathlib import Path
import time
from urllib.error import HTTPError, URLError

os.environ["KEYCLOAK_SETUP_URL"] = "http://127.0.0.1:28180"
os.environ["PUBLIC_ORIGIN"] = "https://example.invalid"
spec = importlib.util.spec_from_file_location("setup", Path(__file__).with_name("configure-realm.py"))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

def claims(token):
    data = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)))

def token(form):
    return setup.request("/realms/investitrack/protocol/openid-connect/token", "POST", form, form=True)["access_token"]

for _ in range(90):
    try:
        admin = setup.request("/realms/master/protocol/openid-connect/token", "POST", {
            "client_id": "admin-cli", "grant_type": "password",
            "username": "isolated-admin", "password": "isolated-only-2026",
        }, form=True)["access_token"]
        break
    except (HTTPError, URLError, OSError):
        time.sleep(1)
else:
    raise SystemExit("Isolated Keycloak did not start.")

def create_if_absent(path, body):
    try:
        setup.request(path, "POST", body, admin)
    except HTTPError as error:
        if error.code != 409:
            raise

create_if_absent("/admin/realms", {"realm": "investitrack", "enabled": True, "sslRequired": "none"})
root = "/admin/realms/investitrack"
for client in [
    {"clientId": "investitrack-web", "publicClient": True, "enabled": True,
     "directAccessGrantsEnabled": True, "redirectUris": [], "webOrigins": []},
    {"clientId": "document-service", "publicClient": False, "enabled": True},
]:
    create_if_absent(root + "/clients", client)
for name in ("synthetic-a", "synthetic-b"):
    create_if_absent(root + "/users", {
        "username": name, "enabled": True, "email": name + "@example.invalid",
        "emailVerified": True, "firstName": "Synthetic", "lastName": name,
        "credentials": [{"type": "password", "value": "synthetic-password-2026", "temporary": False}],
    })
    from urllib.parse import urlencode
    user = setup.request(root + "/users?" + urlencode({"username": name, "exact": "true"}), token=admin)[0]
    user.update(email=name + "@example.invalid", emailVerified=True, firstName="Synthetic", lastName=name,
                requiredActions=[])
    setup.request(root + "/users/" + user["id"], "PUT", user, admin)
os.environ.update(KEYCLOAK_SETUP_ADMIN_USERNAME="isolated-admin",
                  KEYCLOAK_SETUP_ADMIN_PASSWORD="isolated-only-2026",
                  AI_CLIENT_SECRET="synthetic-ai-secret-2026")
setup.main()
setup.main()  # idempotence against the actual Keycloak API
workload = claims(token({"client_id": "ai-service", "client_secret": "synthetic-ai-secret-2026",
                         "grant_type": "client_credentials", "scope": "document:index ai:workload"}))
assert workload["sub"] == "ai-service"
assert workload.get("client_id") == "ai-service"
assert "document-service" in workload.get("aud", [])
assert "document:index" in workload.get("scope", "").split()
assert "document:source" not in workload.get("scope", "").split()

subjects = set()
for name in ("synthetic-a", "synthetic-b"):
    original = token({"client_id": "investitrack-web", "grant_type": "password",
                      "username": name, "password": "synthetic-password-2026"})
    user = claims(original)
    assert not user.get("client_id")
    assert "ai-service" in user.get("aud", [])
    exchanged = claims(token({
        "client_id": "ai-service", "client_secret": "synthetic-ai-secret-2026",
        "grant_type": "urn:ietf:params:oauth:grant-type:token-exchange",
        "subject_token": original, "subject_token_type": "urn:ietf:params:oauth:token-type:access_token",
        "requested_token_type": "urn:ietf:params:oauth:token-type:access_token",
        "audience": "document-service", "scope": "document:source",
    }))
    assert exchanged["sub"] == user["sub"] and exchanged["sub"] != "ai-service"
    assert exchanged.get("client_id") == "ai-service"
    assert "document-service" in exchanged.get("aud", [])
    assert "document:source" in exchanged.get("scope", "").split()
    assert "document:index" not in exchanged.get("scope", "").split()
    subjects.add(exchanged["sub"])
assert len(subjects) == 2
print("Real Keycloak exchange passed for two synthetic users; workload and delegated scopes are separate.")

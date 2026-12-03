"""Idempotently configure the dedicated Identity service account in an existing realm."""
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

BASE = os.environ.get("KEYCLOAK_SETUP_URL", "http://keycloak:8080").rstrip("/")
REALM = os.environ.get("KEYCLOAK_ADMIN_REALM", "investitrack")
CLIENT = os.environ.get("KEYCLOAK_ADMIN_CLIENT_ID", "identity-user-admin")
SECRET = os.environ["KEYCLOAK_ADMIN_CLIENT_SECRET"]
ADMIN = "/admin/realms/" + quote(REALM, safe="")


def request(path, method="GET", data=None, token=None, form=False):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        data = (urlencode(data) if form else json.dumps(data)).encode()
    with urlopen(Request(BASE + path, method=method, data=data, headers=headers), timeout=15) as response:
        body = response.read()
        return json.loads(body) if body else None


def main():
    if not SECRET or SECRET == "GENERATE_LOCALLY":
        raise SystemExit("Configure KEYCLOAK_ADMIN_CLIENT_SECRET before continuing.")
    token = request("/realms/master/protocol/openid-connect/token", "POST", {
        "client_id": "admin-cli", "grant_type": "password",
        "username": os.environ["KEYCLOAK_SETUP_ADMIN_USERNAME"],
        "password": os.environ["KEYCLOAK_SETUP_ADMIN_PASSWORD"],
    }, form=True)["access_token"]
    realm_config = request(ADMIN, token=token)
    if realm_config.get("duplicateEmailsAllowed", False):
        raise SystemExit("The realm permits duplicate emails; disable that setting after reviewing existing accounts.")
    # Keycloak's managed user profile otherwise silently discards unknown attributes.
    # The marker must be writable/readable only by administrators; users cannot forge it.
    profile = request(ADMIN + "/users/profile", token=token)
    attributes = profile.setdefault("attributes", [])
    marker = [item for item in attributes if item.get("name") == "investitrackOperation"]
    if len(marker) > 1:
        raise SystemExit("Duplicate provisioning marker attributes; review the user profile.")
    if marker:
        permissions = marker[0].get("permissions", {})
        if set(permissions.get("view", [])) != {"admin"} or set(permissions.get("edit", [])) != {"admin"}:
            raise SystemExit("The provisioning marker permissions are unsafe; review the user profile.")
    else:
        attributes.append({"name": "investitrackOperation", "displayName": "InvestiTrack operation",
                           "permissions": {"view": ["admin"], "edit": ["admin"]}})
        request(ADMIN + "/users/profile", "PUT", profile, token)
    clients = request(ADMIN + "/clients?" + urlencode({"clientId": CLIENT}), token=token)
    clients = [client for client in clients if client.get("clientId") == CLIENT]
    if len(clients) > 1:
        raise SystemExit("Duplicate client IDs: investigate before continuing.")
    config = {"clientId": CLIENT, "enabled": True, "protocol": "openid-connect",
              "publicClient": False, "clientAuthenticatorType": "client-secret",
              "serviceAccountsEnabled": True, "standardFlowEnabled": False,
              "directAccessGrantsEnabled": False, "implicitFlowEnabled": False,
              "fullScopeAllowed": True, "secret": SECRET}
    if not clients:
        request(ADMIN + "/clients", "POST", config, token)
        clients = request(ADMIN + "/clients?" + urlencode({"clientId": CLIENT}), token=token)
        clients = [client for client in clients if client.get("clientId") == CLIENT]
    if len(clients) != 1:
        raise SystemExit("Unable to identify the service client.")
    client = clients[0]
    if client.get("publicClient") or (not client.get("serviceAccountsEnabled")):
        raise SystemExit("Existing client is not a confidential service account; investigate it manually.")
    client_id = quote(client["id"], safe="")
    # Only the dedicated client is updated. A changed secret intentionally rotates its credential.
    client.update(config)
    request(ADMIN + "/clients/" + client_id, "PUT", client, token)
    scopes = request(ADMIN + "/client-scopes", token=token)
    admin_scopes = [scope for scope in scopes if scope.get("name") == "kc-admin-api"]
    if len(admin_scopes) != 1:
        raise SystemExit("The built-in kc-admin-api client scope is missing or duplicated.")
    request(ADMIN + "/clients/" + client_id + "/default-client-scopes/" +
            quote(admin_scopes[0]["id"], safe=""), "PUT", token=token)
    # Imported realms can lack Keycloak's default roles scope. Explicit mappers
    # ensure this service token carries the management roles and audience.
    mapper_path = ADMIN + "/clients/" + client_id + "/protocol-mappers/models"
    current = request(mapper_path, token=token)
    mappers = [
        {"name": "identity-management-roles", "protocol": "openid-connect",
         "protocolMapper": "oidc-usermodel-client-role-mapper", "consentRequired": False,
         "config": {"usermodel.clientRoleMapping.clientId": "realm-management",
                    "claim.name": "resource_access.realm-management.roles", "jsonType.label": "String",
                    "multivalued": "true", "access.token.claim": "true"}},
        {"name": "identity-management-audience", "protocol": "openid-connect",
         "protocolMapper": "oidc-audience-mapper", "consentRequired": False,
         "config": {"included.client.audience": "realm-management", "access.token.claim": "true",
                    "id.token.claim": "false"}},
    ]
    for mapper in mappers:
        matches = [item for item in current if item.get("name") == mapper["name"]]
        if len(matches) > 1:
            raise SystemExit("Duplicate service client protocol mappers; review manually.")
        if matches:
            mapper["id"] = matches[0]["id"]
            request(mapper_path + "/" + quote(mapper["id"], safe=""), "PUT", mapper, token)
        else:
            request(mapper_path, "POST", mapper, token)
    service = request(ADMIN + "/clients/" + client_id + "/service-account-user", token=token)
    management = request(ADMIN + "/clients?clientId=realm-management", token=token)
    management = [item for item in management if item.get("clientId") == "realm-management"]
    if len(management) != 1:
        raise SystemExit("Unable to identify realm-management.")
    mgmt_id = quote(management[0]["id"], safe="")
    user_path = ADMIN + "/users/" + quote(service["id"], safe="") + "/role-mappings/clients/" + mgmt_id
    assigned = request(user_path, token=token)
    if any(role.get("name") != "manage-users" for role in assigned):
        raise SystemExit("Service account has unexpected realm-management roles; review manually.")
    if not assigned:
        role = request(ADMIN + "/clients/" + mgmt_id + "/roles/manage-users", token=token)
        request(user_path, "POST", [role], token)
    import base64
    service_token = request("/realms/" + quote(REALM, safe="") + "/protocol/openid-connect/token", "POST",
                            {"client_id": CLIENT, "client_secret": SECRET, "grant_type": "client_credentials"}, form=True)["access_token"]
    encoded = service_token.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)))
    if claims.get("sub") != service["id"]:
        raise SystemExit("Service token subject does not match the service account.")
    request(ADMIN + "/users?" + urlencode({"username": "__investitrack_setup_check__", "exact": "true"}), token=service_token)
    print("Dedicated user-management service account configured.")


if __name__ == "__main__":
    try:
        main()
    except (HTTPError, URLError, TimeoutError, KeyError, ValueError) as error:
        raise SystemExit("Keycloak setup failed (HTTP %s). Verify connectivity and administrator permissions." %
                         getattr(error, "code", "no response")) from None

"""Provision the isolated extractor identity on an existing realm, without replacing other clients."""
import importlib.util
import os
from pathlib import Path
from urllib.parse import quote, urlencode

spec = importlib.util.spec_from_file_location("realm_config", Path(__file__).with_name("configure-realm.py"))
realm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(realm)


def main():
    secret = os.environ["EXTRACTOR_CLIENT_SECRET"]
    if not secret:
        raise SystemExit("EXTRACTOR_CLIENT_SECRET is required")
    token = realm.request("/realms/master/protocol/openid-connect/token", "POST", {
        "client_id": "admin-cli", "grant_type": "password",
        "username": os.environ["KEYCLOAK_SETUP_ADMIN_USERNAME"],
        "password": os.environ["KEYCLOAK_SETUP_ADMIN_PASSWORD"],
    }, form=True)["access_token"]
    root = "/admin/realms/investitrack"
    scopes = [realm.ensure_client_scope(root, token, name) for name in ("document:extract", "document:process")]
    path = root + "/clients"
    clients = [c for c in realm.request(path + "?" + urlencode({"clientId": "text-extractor"}), token=token)
               if c.get("clientId") == "text-extractor"]
    if len(clients) > 1:
        raise SystemExit("Duplicate extractor identities")
    created = not clients
    if created:
        realm.request(path, "POST", {"clientId": "text-extractor", "enabled": True, "protocol": "openid-connect",
                      "publicClient": False, "clientAuthenticatorType": "client-secret", "secret": secret,
                      "standardFlowEnabled": False, "directAccessGrantsEnabled": False,
                      "serviceAccountsEnabled": True, "fullScopeAllowed": False,
                      "defaultClientScopes": [], "optionalClientScopes": []}, token)
        clients = [c for c in realm.request(path + "?" + urlencode({"clientId": "text-extractor"}), token=token)
                   if c.get("clientId") == "text-extractor"]
    if len(clients) != 1:
        raise SystemExit("Extractor identity unavailable")
    client = clients[0]
    if (client.get("enabled") is not True or client.get("publicClient") is not False
            or client.get("serviceAccountsEnabled") is not True or client.get("fullScopeAllowed") is not False):
        raise SystemExit("Existing extractor identity is incompatible")
    client_path = path + "/" + quote(client["id"], safe="")
    scope_path = client_path + "/default-client-scopes"
    attached = realm.request(scope_path, token=token)
    if created:
        # Keycloak may attach realm defaults even when creation requests an empty list.
        # Remove them only from the new dedicated client; never change existing clients.
        for item in attached:
            if item.get("name") not in {"document:extract", "document:process"}:
                realm.request(scope_path + "/" + quote(item["id"], safe=""), "DELETE", token=token)
        attached = realm.request(scope_path, token=token)
    if any(item.get("name") not in {"document:extract", "document:process"} for item in attached):
        raise SystemExit("Extractor identity has unexpected default scopes")
    for scope in scopes:
        if not any(item.get("id") == scope["id"] for item in realm.request(scope_path, token=token)):
            realm.request(scope_path + "/" + quote(scope["id"], safe=""), "PUT", token=token)
    desired = [
        {"name": name, "protocol": "openid-connect", "protocolMapper": "oidc-hardcoded-claim-mapper",
         "config": {"claim.name": name, "claim.value": "text-extractor", "jsonType.label": "String", "access.token.claim": "true"}}
        for name in ("sub", "client_id")]
    desired.append({"name": "document-service", "protocol": "openid-connect", "protocolMapper": "oidc-audience-mapper",
                    "config": {"included.custom.audience": "document-service", "access.token.claim": "true"}})
    mapper_path = client_path + "/protocol-mappers/models"
    for mapper in desired:
        matches = [m for m in realm.request(mapper_path, token=token) if m.get("name") == mapper["name"]]
        if len(matches) > 1:
            raise SystemExit("Duplicate extractor mapper")
        if not matches:
            realm.request(mapper_path, "POST", mapper, token)
        elif not realm.mapper_matches(matches[0], mapper):
            raise SystemExit("Existing extractor mapper requires manual review")
    realm.request("/realms/investitrack/protocol/openid-connect/token", "POST", {
        "grant_type": "client_credentials", "client_id": "text-extractor", "client_secret": secret,
    }, form=True)
    print("Extractor identity configured")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit("Extractor configuration failed: " + type(error).__name__) from None

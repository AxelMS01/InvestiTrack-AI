"""Configure the public origin and provision ai-service without replacing other clients."""
import json
import os
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

def mapper_matches(actual, desired):
    return (actual.get("protocolMapper") == desired["protocolMapper"]
            and all(actual.get("config", {}).get(k) == v for k, v in desired["config"].items()))

base = os.environ.get("KEYCLOAK_SETUP_URL", "http://keycloak:8080").rstrip("/")
origin = os.environ["PUBLIC_ORIGIN"].rstrip("/")
parsed = urlsplit(origin)
if parsed.scheme != "https" or not parsed.netloc or parsed.path or parsed.query or parsed.fragment:
    raise SystemExit("PUBLIC_ORIGIN must be an HTTPS origin without a path.")


def request(path, method="GET", body=None, token=None, form=False):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        body = (urlencode(body) if form else json.dumps(body)).encode()
    with urlopen(Request(base + path, data=body, method=method, headers=headers), timeout=15) as response:
        data = response.read()
        return json.loads(data) if data else None


def ensure_client_scope(root, token, name):
    path = root + "/client-scopes"
    scopes = request(path, token=token)
    matches = [scope for scope in scopes if scope.get("name") == name]
    if not matches:
        request(path, "POST", {
            "name": name,
            "protocol": "openid-connect",
            "attributes": {"include.in.token.scope": "true"},
        }, token)
        scopes = request(path, token=token)
        matches = [scope for scope in scopes if scope.get("name") == name]
    if len(matches) != 1 or matches[0].get("protocol") != "openid-connect":
        raise SystemExit("Required Keycloak client scope is missing or incompatible: " + name)

    scope = matches[0]
    attributes = scope.setdefault("attributes", {})
    if attributes.get("include.in.token.scope") != "true":
        attributes["include.in.token.scope"] = "true"
        request(path + "/" + quote(scope["id"], safe=""), "PUT", scope, token)
    return scope


def ensure_ai_service_client(root, token, secret):
    index_scope = ensure_client_scope(root, token, "document:index")
    source_scope = ensure_client_scope(root, token, "document:source")
    workload_scope = ensure_client_scope(root, token, "ai:workload")
    clients_path = root + "/clients"
    clients = request(clients_path + "?" + urlencode({"clientId": "ai-service"}), token=token)
    clients = [client for client in clients if client.get("clientId") == "ai-service"]
    if len(clients) > 1:
        raise SystemExit("The ai-service client is duplicated; no client was replaced.")
    if not clients:
        request(clients_path, "POST", {
            "clientId": "ai-service",
            "enabled": True,
            "protocol": "openid-connect",
            "publicClient": False,
            "clientAuthenticatorType": "client-secret",
            "secret": secret,
            "standardFlowEnabled": False,
            "directAccessGrantsEnabled": False,
            "serviceAccountsEnabled": True,
            "fullScopeAllowed": False,
            "defaultClientScopes": [],
            "optionalClientScopes": [],
        }, token)
        clients = request(clients_path + "?" + urlencode({"clientId": "ai-service"}), token=token)
        clients = [client for client in clients if client.get("clientId") == "ai-service"]
    if len(clients) != 1:
        raise SystemExit("The ai-service client could not be created.")
    client = clients[0]
    if (client.get("enabled") is not True or client.get("publicClient") is not False
            or client.get("serviceAccountsEnabled") is not True):
        raise SystemExit("The existing ai-service client is not a confidential service account.")

    client_id = quote(client["id"], safe="")
    attributes = client.setdefault("attributes", {})
    if attributes.get("standard.token.exchange.enabled") != "true":
        attributes["standard.token.exchange.enabled"] = "true"
        request(clients_path + "/" + client_id, "PUT", client, token)

    defaults_path = root + "/clients/" + client_id + "/default-client-scopes"
    if any(item.get("id") == index_scope["id"] for item in request(defaults_path, token=token)):
        request(defaults_path + "/" + quote(index_scope["id"], safe=""), "DELETE", token=token)
    for kind, scope in (("optional", index_scope), ("optional", source_scope), ("optional", workload_scope)):
        path = root + "/clients/" + client_id + "/" + kind + "-client-scopes"
        attached = request(path, token=token)
        if not any(item.get("id") == scope.get("id") for item in attached):
            request(path + "/" + quote(scope["id"], safe=""), "PUT", token=token)

    mappers = [
        {
            "name": "client_id",
            "protocol": "openid-connect",
            "protocolMapper": "oidc-hardcoded-claim-mapper",
            "config": {
                "claim.name": "client_id",
                "claim.value": "ai-service",
                "jsonType.label": "String",
                "access.token.claim": "true",
            },
        },
        {
            "name": "document-service",
            "protocol": "openid-connect",
            "protocolMapper": "oidc-audience-mapper",
            "config": {
                "included.custom.audience": "document-service",
                "access.token.claim": "true",
            },
        },
    ]
    mapper_path = root + "/clients/" + client_id + "/protocol-mappers/models"
    existing_mappers = request(mapper_path, token=token)
    old_subject = [item for item in existing_mappers if item.get("name") == "sub"]
    if len(old_subject) > 1:
        raise SystemExit("The ai-service client has duplicate subject mappers.")
    if old_subject:
        request(mapper_path + "/" + quote(old_subject[0]["id"], safe=""), "DELETE", token=token)
    for mapper in mappers:
        matches = [item for item in existing_mappers if item.get("name") == mapper["name"]]
        if len(matches) > 1:
            raise SystemExit("The ai-service client has duplicate protocol mappers.")
        if not matches:
            request(mapper_path, "POST", mapper, token)
            existing_mappers.append(mapper)
        elif not mapper_matches(matches[0], mapper):
            updated = dict(mapper, id=matches[0]["id"])
            request(mapper_path + "/" + quote(matches[0]["id"], safe=""), "PUT", updated, token)

    # The workload subject must never overwrite the subject in a delegated user token.
    scope_mapper_path = root + "/client-scopes/" + quote(workload_scope["id"], safe="") + "/protocol-mappers/models"
    workload_mapper = {
        "name": "ai-workload-sub", "protocol": "openid-connect",
        "protocolMapper": "oidc-hardcoded-claim-mapper",
        "config": {"claim.name": "sub", "claim.value": "ai-service",
                   "jsonType.label": "String", "access.token.claim": "true"},
    }
    matches = [m for m in request(scope_mapper_path, token=token) if m.get("name") == workload_mapper["name"]]
    if len(matches) > 1:
        raise SystemExit("The AI workload scope has duplicate subject mappers.")
    if not matches:
        request(scope_mapper_path, "POST", workload_mapper, token)
    elif not mapper_matches(matches[0], workload_mapper):
        request(scope_mapper_path + "/" + quote(matches[0]["id"], safe=""), "PUT",
                dict(workload_mapper, id=matches[0]["id"]), token)

    try:
        request("/realms/investitrack/protocol/openid-connect/token", "POST", {
            "grant_type": "client_credentials",
            "client_id": "ai-service",
            "client_secret": secret,
            "scope": "document:index ai:workload",
        }, form=True)
    except HTTPError as error:
        if error.code in (400, 401):
            raise SystemExit("AI_CLIENT_SECRET does not authenticate the existing ai-service client.") from None
        raise


def main():
    ai_secret = os.environ.get("AI_CLIENT_SECRET")
    if not ai_secret:
        raise SystemExit("AI_CLIENT_SECRET must be set to configure the persistent realm.")
    token = request("/realms/master/protocol/openid-connect/token", "POST", {
        "client_id": "admin-cli", "grant_type": "password",
        "username": os.environ["KEYCLOAK_SETUP_ADMIN_USERNAME"],
        "password": os.environ["KEYCLOAK_SETUP_ADMIN_PASSWORD"],
    }, form=True)["access_token"]
    root = "/admin/realms/investitrack"
    realm = request(root, token=token)
    clients = request(root + "/clients?" + urlencode({"clientId": "investitrack-web"}), token=token)
    clients = [c for c in clients if c.get("clientId") == "investitrack-web"]
    if len(clients) != 1 or not clients[0].get("publicClient"):
        raise SystemExit("The browser client is missing, duplicated or not public; no changes applied.")
    client = clients[0]
    for field in ("redirectUris", "webOrigins"):
        if any("*" in value for value in client.get(field, [])):
            raise SystemExit("Browser client contains wildcard URLs; review before continuing.")
    ensure_ai_service_client(root, token, ai_secret)
    browser_mappers = root + "/clients/" + quote(client["id"], safe="") + "/protocol-mappers/models"
    mapper = {"name": "ai-service-audience", "protocol": "openid-connect",
              "protocolMapper": "oidc-audience-mapper",
              "config": {"included.custom.audience": "ai-service", "access.token.claim": "true"}}
    matches = [m for m in request(browser_mappers, token=token) if m.get("name") == mapper["name"]]
    if len(matches) > 1:
        raise SystemExit("Browser client has duplicate AI audience mappers.")
    if not matches:
        request(browser_mappers, "POST", mapper, token)
    elif not mapper_matches(matches[0], mapper):
        request(browser_mappers + "/" + quote(matches[0]["id"], safe=""), "PUT",
                dict(mapper, id=matches[0]["id"]), token)
    redirects = client.setdefault("redirectUris", [])
    origins = client.setdefault("webOrigins", [])
    callback = origin + "/auth/callback"
    if callback not in redirects:
        redirects.append(callback)
    if origin not in origins:
        origins.append(origin)
    attributes = client.setdefault("attributes", {})
    logout = attributes.get("post.logout.redirect.uris", "").split("##")
    logout = [value for value in logout if value]
    if origin + "/login" not in logout:
        logout.append(origin + "/login")
    attributes["post.logout.redirect.uris"] = "##".join(logout)
    request(root + "/clients/" + quote(client["id"], safe=""), "PUT", client, token)
    realm["sslRequired"] = "external"
    request(root, "PUT", realm, token)
    print("Public origin, HTTPS policy and ai-service client configured on the existing realm.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never log response bodies, tokens or credentials.
        raise SystemExit("Realm update failed: " + type(error).__name__) from None

"""Add the public browser origin to the existing Keycloak realm, preserving other clients."""
import json
import os
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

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


def main():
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
    print("Public origin and HTTPS policy configured on the existing realm.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never log response bodies, tokens or credentials.
        raise SystemExit("Realm update failed: " + type(error).__name__) from None

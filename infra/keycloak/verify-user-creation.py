"""Integration smoke test for disposable test realms. Creates one test user; never deletes users."""
import base64
import hashlib
import http.cookiejar
import json
import os
import secrets
import sys
import uuid
from urllib.error import HTTPError
from html.parser import HTMLParser
from urllib.parse import urlencode, quote, parse_qs, urlsplit
from urllib.request import Request, urlopen, build_opener, HTTPCookieProcessor, HTTPRedirectHandler

if os.environ.get("ALLOW_TEST_USER_CREATION") != "true":
    raise SystemExit("Only run against a dedicated disposable test realm.")
BASE = "http://keycloak:8080"
TOKEN = BASE + "/realms/investitrack/protocol/openid-connect/token"
USERS = BASE + "/admin/realms/investitrack/users"
IDENTITY = "http://identity-service:8081/api/v1"


def call(url, method="GET", data=None, token=None, form=False):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
        data = (urlencode(data) if form else json.dumps(data)).encode()
    with urlopen(Request(url, data=data, headers=headers, method=method), timeout=20) as response:
        body = response.read()
        return json.loads(body) if body else None


def password_token(username, password):
    return call(TOKEN, "POST", {"client_id": "investitrack-dev-cli", "grant_type": "password",
                               "username": username, "password": password}, form=True)["access_token"]


class FormParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.forms = []
        self.current = None

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "form":
            self.current = {"action": attrs.get("action", ""), "fields": {}}
            self.forms.append(self.current)
        elif tag == "input" and self.current is not None and attrs.get("name"):
            self.current["fields"][attrs["name"]] = attrs.get("value", "")

    def handle_endtag(self, tag):
        if tag == "form":
            self.current = None


class Callback(Exception):
    pass


def local_keycloak(url):
    return url.replace("http://localhost:8080/realms/", BASE + "/realms/")


class Redirects(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        if newurl.startswith("http://localhost:8080/auth/callback"):
            raise Callback(newurl)
        return super().redirect_request(request, fp, code, message, headers, local_keycloak(newurl))


def interactive_password_change(username, temporary, permanent):
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    state = secrets.token_urlsafe(18)
    redirect = "http://localhost:8080/auth/callback"
    auth = BASE + "/realms/investitrack/protocol/openid-connect/auth?" + urlencode({
        "client_id": "investitrack-web", "response_type": "code", "scope": "openid",
        "redirect_uri": redirect, "code_challenge": challenge, "code_challenge_method": "S256", "state": state})
    opener = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()), Redirects())
    login = FormParser()
    login.feed(opener.open(auth, timeout=20).read().decode())
    form = next(form for form in login.forms if "username" in form["fields"] and "password" in form["fields"])
    form["fields"].update(username=username, password=temporary)
    action = Request(local_keycloak(form["action"]), data=urlencode(form["fields"]).encode(), method="POST")
    update = FormParser()
    update.feed(opener.open(action, timeout=20).read().decode())
    form = next(form for form in update.forms if "password-new" in form["fields"] and "password-confirm" in form["fields"])
    form["fields"].update({"password-new": permanent, "password-confirm": permanent})
    try:
        opener.open(Request(local_keycloak(form["action"]), data=urlencode(form["fields"]).encode(), method="POST"), timeout=20)
        raise AssertionError("Expected the authorization callback after password change")
    except Callback as callback:
        query = parse_qs(urlsplit(str(callback)).query)
        assert query.get("state") == [state] and query.get("code")
    return call(TOKEN, "POST", {"grant_type": "authorization_code", "client_id": "investitrack-web",
                                "code": query["code"][0], "redirect_uri": redirect, "code_verifier": verifier}, form=True)["access_token"]


def main():
    admin = password_token("admin", os.environ["LOCAL_ADMIN_PASSWORD"])
    service = call(TOKEN, "POST", {"grant_type": "client_credentials", "client_id": "identity-user-admin",
                                   "client_secret": os.environ["KEYCLOAK_ADMIN_CLIENT_SECRET"]}, form=True)["access_token"]
    print("Service account token acquired.", flush=True)
    part = service.split(".")[1]
    service_claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
    assert service_claims.get("sub") and "manage-users" in service_claims.get("resource_access", {}).get("realm-management", {}).get("roles", [])
    call(USERS + "?" + urlencode({"username": "admin", "exact": "true"}), token=service)
    print("Service account user lookup succeeded.", flush=True)
    if "--failure" in sys.argv:
        username = "rollback-test-" + uuid.uuid4().hex
        data = {"username": username, "email": username + "@investitrack.test",
                "displayName": "Rollback Probe", "roles": ["RESEARCHER"],
                "temporaryPassword": "Temp1!" + secrets.token_urlsafe(18)}
        try:
            call(IDENTITY + "/users", "POST", data, admin)
            raise AssertionError("Expected the test database constraint to reject the profile")
        except HTTPError as error:
            assert error.code in (409, 503)
        result = call(USERS + "?" + urlencode({"username": username, "exact": "true"}), token=service)
        if result:
            details = call(USERS + "/" + quote(result[0]["id"], safe=""), token=service)
            print("Compensation diagnostic attribute names:", sorted(details.get("attributes", {}).keys()), flush=True)
        assert not result
        print("PostgreSQL failure triggered compensation; no Keycloak account remains.")
        return
    username = "creation-test-" + uuid.uuid4().hex
    temporary = "Temp1!" + secrets.token_urlsafe(18)
    permanent = "Next1!" + secrets.token_urlsafe(18)
    data = {"username": username, "email": username + "@investitrack.test",
            "displayName": "Creation integration test", "roles": ["RESEARCHER"],
            "temporaryPassword": temporary}
    created = call(IDENTITY + "/users", "POST", data, admin)
    print("Identity profile created.", flush=True)
    try:
        call(IDENTITY + "/users", "POST", data, admin)
        raise AssertionError("duplicate was accepted")
    except HTTPError as error:
        assert error.code == 409
    print("Duplicate account rejected.", flush=True)
    for changed in ({"username": username + "-other"}, {"email": "different-" + data["email"]}):
        try:
            call(IDENTITY + "/users", "POST", dict(data, **changed), admin)
            raise AssertionError("duplicate username or email was accepted")
        except HTTPError as error:
            assert error.code == 409
    researcher = password_token("investigador", os.environ["LOCAL_RESEARCHER_PASSWORD"])
    try:
        call(IDENTITY + "/users", "POST", dict(data, username=username + "-denied",
                                                email="denied-" + data["email"]), researcher)
        raise AssertionError("non-admin creation was accepted")
    except HTTPError as error:
        assert error.code == 403
    print("Username, email and non-admin checks passed.", flush=True)
    result = call(USERS + "?" + urlencode({"username": username, "exact": "true"}), token=service)
    assert len(result) == 1
    user_id = result[0]["id"]
    details = call(USERS + "/" + quote(user_id, safe=""), token=service)
    assert "UPDATE_PASSWORD" in details.get("requiredActions", [])
    mappings = call(USERS + "/" + quote(user_id, safe="") + "/role-mappings/realm", token=service)
    assert "RESEARCHER" in [role["name"] for role in mappings]
    print("Required action and initial role verified.", flush=True)
    try:
        password_token(username, temporary)
        raise AssertionError("temporary password did not require an update")
    except HTTPError as error:
        assert error.code in (400, 401)
    print("Direct authentication requires the password update.", flush=True)
    token = interactive_password_change(username, temporary, permanent)
    print("Required password change and authorization-code flow completed.", flush=True)
    payload = token.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    assert claims["sub"] == user_id and "RESEARCHER" in claims.get("roles", [])
    me = call(IDENTITY + "/me", token=token)
    assert me["id"] == created["id"] and "RESEARCHER" in me["roles"]
    print("Creation, duplicate rejection, required action, role, token subject, and Identity mapping passed.")
    print("A disposable test account remains in the test realm.")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        raise SystemExit("Integration check failed: HTTP %s; authentication: %s." %
                         (error.code, error.headers.get("WWW-Authenticate", "none"))) from None

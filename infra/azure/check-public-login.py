"""Exercise public Authorization Code + PKCE using an existing synthetic account."""
import base64
import hashlib
import http.cookiejar
import json
import os
import secrets
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from urllib.request import HTTPCookieProcessor, HTTPRedirectHandler, Request, build_opener

origin = os.environ["PUBLIC_ORIGIN"].rstrip("/")
callback = origin + "/auth/callback"
realm = origin + "/realms/investitrack"
token_url = realm + "/protocol/openid-connect/token"


class Callback(Exception):
    pass


class Redirects(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        if newurl.startswith(callback + "?"):
            raise Callback(newurl)
        if not newurl.startswith(origin + "/"):
            raise ValueError("Unexpected redirect origin")
        return super().redirect_request(request, fp, code, message, headers, newurl)


class Forms(HTMLParser):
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


def main():
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    state = secrets.token_urlsafe(24)
    auth = realm + "/protocol/openid-connect/auth?" + urlencode({
        "client_id": "investitrack-web", "response_type": "code", "scope": "openid",
        "redirect_uri": callback, "code_challenge": challenge, "code_challenge_method": "S256", "state": state})
    opener = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()), Redirects())
    forms = Forms()
    forms.feed(opener.open(auth, timeout=20).read().decode())
    form = next(f for f in forms.forms if "username" in f["fields"] and "password" in f["fields"])
    action = urljoin(auth, form["action"])
    if not action.startswith(origin + "/"):
        raise ValueError("Unexpected form origin")
    form["fields"].update(username=os.environ.get("TEST_USERNAME", "admin"), password=os.environ["TEST_PASSWORD"])
    try:
        opener.open(Request(action, data=urlencode(form["fields"]).encode()), timeout=20)
        raise ValueError("Login did not reach the authorization callback")
    except Callback as redirect:
        query = parse_qs(urlsplit(str(redirect)).query)
    if query.get("state") != [state] or len(query.get("code", [])) != 1:
        raise ValueError("Invalid authorization callback")

    def token_request(data):
        return json.load(opener.open(Request(token_url, data=urlencode(data).encode()), timeout=20))

    tokens = token_request({"grant_type": "authorization_code", "client_id": "investitrack-web",
                            "code": query["code"][0], "redirect_uri": callback, "code_verifier": verifier})
    print("Authorization Code + PKCE: passed", flush=True)
    response = opener.open(Request(origin + "/api/v1/me", headers={"Authorization": "Bearer " + tokens["access_token"]}), timeout=20)
    if response.status != 200:
        raise ValueError("Identity endpoint rejected the access token")
    print("Authenticated gateway and Identity request: passed", flush=True)
    tokens = token_request({"grant_type": "refresh_token", "client_id": "investitrack-web",
                            "refresh_token": tokens["refresh_token"]})
    print("Token refresh: passed", flush=True)
    logout = realm + "/protocol/openid-connect/logout"
    opener.open(Request(logout, data=urlencode({"client_id": "investitrack-web", "refresh_token": tokens["refresh_token"]}).encode()), timeout=20)
    print("Token logout: passed", flush=True)


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        raise SystemExit("Public login check failed: HTTP " + str(error.code)) from None
    except Exception as error:
        raise SystemExit("Public login check failed: " + type(error).__name__) from None

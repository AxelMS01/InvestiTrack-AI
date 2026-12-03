"""Exercise account lifecycle only in a disposable, isolated test realm."""
import importlib.util
import json
import os
import secrets
import uuid
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

if os.environ.get("ALLOW_TEST_USER_CREATION") != "true":
    raise SystemExit("A disposable test realm is required.")
spec = importlib.util.spec_from_file_location("creation_check", "/verify.py")
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)


def main():
    admin = check.password_token("admin", os.environ["LOCAL_ADMIN_PASSWORD"])
    service = check.call(check.TOKEN, "POST", {"grant_type": "client_credentials", "client_id": "identity-user-admin",
                         "client_secret": os.environ["KEYCLOAK_ADMIN_CLIENT_SECRET"]}, form=True)["access_token"]
    username = "lifecycle-test-" + uuid.uuid4().hex
    temporary = "Temp1!" + secrets.token_urlsafe(18)
    permanent = "Next1!" + secrets.token_urlsafe(18)
    next_temporary = "Reset1!" + secrets.token_urlsafe(18)
    created = check.call(check.IDENTITY + "/users", "POST", {"username": username,
        "email": username + "@investitrack.test", "displayName": "Synthetic Lifecycle Test",
        "roles": ["RESEARCHER"], "temporaryPassword": temporary}, admin)
    user_id = created["id"]
    check.interactive_password_change(username, temporary, permanent)
    records = check.call(check.USERS + "?" + urlencode({"username": username, "exact": "true"}), token=service)
    if len(records) != 1:
        raise ValueError("Test user lookup failed")
    subject = records[0]["id"]

    def action(path, method, version, body=None):
        headers = {"Authorization": "Bearer " + admin, "If-Match": '"' + str(version) + '"'}
        data = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode()
        with urlopen(Request(check.IDENTITY + "/users/" + user_id + path, data=data,
                             method=method, headers=headers), timeout=20) as response:
            return json.loads(response.read()) if response.status != 204 else None

    disabled = action("/deactivation", "POST", created["version"], {"reason": "Synthetic test"})
    detail = check.call(check.USERS + "/" + subject, token=service)
    if detail.get("enabled") is not False:
        raise ValueError("Keycloak account was not disabled")
    try:
        check.password_token(username, permanent)
        raise ValueError("Disabled account authenticated")
    except HTTPError as error:
        if error.code not in (400, 401):
            raise
    print("Deactivation prevents Keycloak login: passed", flush=True)
    enabled = action("/deactivation", "DELETE", disabled["version"])
    check.password_token(username, permanent)
    print("Reactivation restores Keycloak login: passed", flush=True)
    action("/password-reset", "POST", enabled["version"], {"temporaryPassword": next_temporary})
    try:
        check.password_token(username, permanent)
        raise ValueError("Old password still accepted")
    except HTTPError as error:
        if error.code not in (400, 401):
            raise
    check.interactive_password_change(username, next_temporary, "Final1!" + secrets.token_urlsafe(18))
    print("Password reset and mandatory password change: passed", flush=True)


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        raise SystemExit("Lifecycle check failed: HTTP " + str(error.code)) from None
    except Exception as error:
        raise SystemExit("Lifecycle check failed: " + type(error).__name__) from None

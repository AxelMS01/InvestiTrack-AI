"""Synthetic end-to-end AI test using real Keycloak and Gemini, mocked internal APIs.

Run with the isolated Keycloak and PostgreSQL containers created for this test.
The Gemini key is read from the authorized VM over SSH into memory only.
"""
import base64
import json
import os
from pathlib import Path
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
KEY = Path.home() / "Downloads/investitrack-server_key.pem"
BASE = "http://127.0.0.1:28180"
DOCUMENT = "11111111-1111-4111-8111-111111111111"
USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"

def call(url, data=None, bearer=None, method=None):
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(data).encode()
    if bearer:
        headers["Authorization"] = "Bearer " + bearer
    try:
        with urlopen(Request(url, data=data, headers=headers, method=method), timeout=120) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except HTTPError as error:
        return error.code, None

def token(form):
    req = Request(BASE + "/realms/investitrack/protocol/openid-connect/token",
                  data=urlencode(form).encode())
    with urlopen(req, timeout=10) as response:
        return json.load(response)["access_token"]

def claims(value):
    part = value.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))

def user_token(name):
    return token({"client_id": "investitrack-web", "grant_type": "password",
                  "username": name, "password": "synthetic-password-2026"})

admin_req = Request(BASE + "/realms/master/protocol/openid-connect/token", data=urlencode({
    "client_id": "admin-cli", "grant_type": "password", "username": "isolated-admin",
    "password": "isolated-only-2026"}).encode())
with urlopen(admin_req, timeout=20) as response:
    admin = json.load(response)["access_token"]
root = BASE + "/admin/realms/investitrack"
status, clients = call(root + "/clients?clientId=investitrack-web", bearer=admin)
client_id = clients[0]["id"]
path = root + "/clients/" + client_id + "/protocol-mappers/models"
_, mappers = call(path, bearer=admin)
if not any(m["name"] == "synthetic-api-audience" for m in mappers):
    status, _ = call(path, {"name": "synthetic-api-audience", "protocol": "openid-connect",
                           "protocolMapper": "oidc-audience-mapper",
                           "config": {"included.custom.audience": "research-platform-api",
                                      "access.token.claim": "true"}}, admin, "POST")
    assert status == 201
a_token, b_token = user_token("synthetic-a"), user_token("synthetic-b")
subjects = {claims(a_token)["sub"]: USER_A, claims(b_token)["sub"]: USER_B}
roles_by_user = {USER_A: "RESEARCHER", USER_B: "STUDENT"}
events = []

class InternalHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def payload(self):
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            chunks = []
            while True:
                size = int(self.rfile.readline().split(b";", 1)[0].strip(), 16)
                if not size:
                    self.rfile.readline()
                    break
                chunks.append(self.rfile.read(size))
                self.rfile.read(2)
            return json.loads(b"".join(chunks) or b"{}")
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
    def send_json(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def subject(self, header="Authorization"):
        try:
            return claims(self.headers[header].removeprefix("Bearer "))["sub"]
        except Exception:
            return ""
    def do_GET(self):
        subject = self.subject()
        events.append(("GET", self.path.split("?")[0]))
        if self.path == "/api/v1/me":
            if subject not in subjects:
                return self.send_json(403, {})
            role = roles_by_user[subjects[subject]]
            return self.send_json(200, {"id": subjects[subject], "status": "ACTIVE", "roles": [role]})
        metadata = {"id": DOCUMENT, "logicalName": "Documento sintético", "status": "AVAILABLE",
                    "documentVersion": 1, "accessVersion": 1}
        if self.path.startswith("/api/v1/documents?"):
            return self.send_json(200, {"items": [metadata] if subjects.get(subject) == USER_A else []})
        if self.path == "/api/v1/documents/" + DOCUMENT:
            return self.send_json(200 if subjects.get(subject) == USER_A else 404, metadata)
        if self.path.startswith("/internal/v1/documents/" + DOCUMENT + "/indexing-content"):
            return self.send_json(200, {"documentId": DOCUMENT, "documentVersion": 1, "accessVersion": 1,
                                        "segments": [{"text": "El código sintético del ensayo es LUCERO-792."}]})
        return self.send_json(404, {})
    def do_POST(self):
        events.append(("POST", self.path))
        if self.path == "/internal/v1/documents/" + DOCUMENT + "/source-validation":
            data = self.payload()
            original = self.subject("X-Delegated-Authorization")
            delegated = self.subject()
            allowed = (original == delegated and subjects.get(original) == USER_A
                       and data.get("subjectId") == USER_A)
            events.append(("source_validation", "subjects_match=" + str(original == delegated),
                           "user_a=" + str(subjects.get(original) == USER_A),
                           "application_id=" + str(data.get("subjectId") == USER_A),
                           "body_keys=" + ",".join(sorted(data))))
            return self.send_json(200, {"allowed": allowed, "documentId": DOCUMENT,
                                        "documentVersion": 1, "accessVersion": 1})
        return self.send_json(404, {})

server = ThreadingHTTPServer(("127.0.0.1", 28084), InternalHandler)
threading.Thread(target=server.serve_forever, daemon=True).start()
key_result = subprocess.run([
    "ssh", "-i", str(KEY), "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
    "-o", "ConnectTimeout=12", "azureuser@52.162.204.11", "python3", "-c",
    '"import os,sys;sys.stdout.write(open(os.path.expanduser(\'~/.investitrack-gemini-key\')).read().strip())"'
], text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
if key_result.returncode or not key_result.stdout.strip():
    raise SystemExit("Could not load the authorized Gemini key into memory.")
env = os.environ.copy()
env.update(PORT="28086", SERVER_ADDRESS="127.0.0.1", DB_HOST="127.0.0.1", DB_PORT="25432",
           AGENT_DB="ai_db", DB_USER="ai", DB_PASSWORD="isolated-only-2026",
           GEMINI_API_KEY=key_result.stdout.strip(), GEMINI_MODEL="gemini-3.5-flash-lite",
           OIDC_ISSUER_URI=BASE + "/realms/investitrack",
           OIDC_JWK_SET_URI=BASE + "/realms/investitrack/protocol/openid-connect/certs",
           DOCUMENT_SERVICE_TOKEN_URI=BASE + "/realms/investitrack/protocol/openid-connect/token",
           DOCUMENT_SERVICE_CLIENT_SECRET="synthetic-ai-secret-2026",
           DOCUMENT_SERVICE_URL="http://127.0.0.1:28084", IDENTITY_SERVICE_URL="http://127.0.0.1:28084")
process = subprocess.Popen(["java", "-jar", str(ROOT / "Backend/ai-service/target/ai-service-1.0.0.jar")],
                           cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    api = "http://127.0.0.1:28086/api/v1/ai"
    for _ in range(120):
        try:
            if call("http://127.0.0.1:28086/actuator/health/readiness")[0] == 200:
                break
        except (URLError, OSError):
            pass
        if process.poll() is not None:
            raise SystemExit("AI service exited during isolated startup.")
        time.sleep(1)
    else:
        raise SystemExit("AI readiness timed out.")
    status, conversation = call(api + "/conversations", {"title": "Prueba sintética"}, a_token, "POST")
    assert status == 201, ("create", status)
    conversation_id = conversation["id"]
    status, _ = call(api + "/conversations/" + conversation_id, bearer=b_token)
    assert status in (403, 404), ("isolation", status)
    question = {"question": "Usa getDocumentIndexingContent para leer el documento sintético "
                            + DOCUMENT + " versión 1 y dime su código exacto."}
    status, answer = call(api + "/conversations/" + conversation_id + "/questions", question, a_token, "POST")
    assert status == 200, ("question", status)
    if "LUCERO-792" not in answer["text"]:
        print("synthetic_answer", answer["text"][:500], "mock_endpoints", events)
        raise AssertionError("Gemini did not return the synthetic document code.")
    assert any(source["documentId"] == DOCUMENT for source in answer["sources"]), "Missing retrieved citation."
    source_id = next(source["id"] for source in answer["sources"] if source["documentId"] == DOCUMENT)
    status, _ = call(api + "/sources/" + source_id, bearer=b_token)
    assert status in (403, 404), ("source isolation", status)
    status, other_conversation = call(api + "/conversations", {"title": "Prueba sintética B"}, b_token, "POST")
    assert status == 201, ("second user create", status)
    status, other_answer = call(api + "/conversations/" + other_conversation["id"] + "/questions",
                                {"question": "¿Qué documentos tengo autorizados?"}, b_token, "POST")
    assert status == 200, ("second user question", status)
    assert all(source["documentId"] != DOCUMENT for source in other_answer["sources"])
    assert "LUCERO-792" not in other_answer["text"]
    roles_by_user[USER_B] = "AUDITOR"
    status, _ = call(api + "/conversations", bearer=b_token)
    assert status == 403, ("role denied", status)
    roles_by_user[USER_B] = "STUDENT"
    print("isolated_ai_create", 201, "real_gemini_answer", True,
          "retrieved_synthetic_citation", True, "other_user_conversation_denied", True,
          "other_user_source_denied", True, "unauthorized_role_denied", True)
    frontend_env = os.environ.copy()
    frontend_env.update(VITE_DEMO_MODE="false", VITE_API_URL="/api/v1")
    vite = subprocess.Popen(["node", str(ROOT / "front/node_modules/vite/bin/vite.js"),
                             "--host", "127.0.0.1", "--port", "28080", "--strictPort"],
                            cwd=ROOT / "front", env=frontend_env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(45):
            try:
                with urlopen("http://127.0.0.1:28080", timeout=2) as response:
                    if response.status == 200:
                        break
            except (URLError, OSError):
                time.sleep(1)
        else:
            raise SystemExit("Isolated frontend did not start.")
        browser_env = os.environ.copy()
        browser_env["ISOLATED_AI_USER_TOKEN"] = a_token
        browser = subprocess.run(["node", str(ROOT / "infra/azure/verify_ai_frontend_isolated.cjs")],
                                 cwd=ROOT, env=browser_env, capture_output=True, text=True,
                                 encoding="utf-8", errors="replace", timeout=180)
        if browser.returncode:
            print("browser_failed", browser.returncode)
            for line in browser.stderr.splitlines():
                if line.startswith("Synthetic AI request failed:"):
                    print(line[:200])
                if line.startswith("Synthetic page path:"):
                    print(line[:300])
            raise SystemExit("Isolated browser verification failed.")
        print(browser.stdout.strip())
    finally:
        vite.terminate()
        try:
            vite.wait(timeout=15)
        except subprocess.TimeoutExpired:
            vite.kill()
            vite.wait()
finally:
    process.terminate()
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()
    server.shutdown()

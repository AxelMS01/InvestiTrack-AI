"""Smoke-test the packaged AI service with a synthetic local PostgreSQL database."""
import os
from pathlib import Path
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

root = Path(__file__).resolve().parents[2]
jar = root / "Backend/ai-service/target/ai-service-1.0.0.jar"
if not jar.is_file():
    raise SystemExit("Build the AI service jar before running this check.")
env = os.environ.copy()
env.update(PORT="28086", SERVER_ADDRESS="127.0.0.1", DB_HOST="127.0.0.1", DB_PORT="25432",
           AGENT_DB="ai_db", DB_USER="ai", DB_PASSWORD="isolated-only-2026",
           GEMINI_API_KEY="synthetic-only", GEMINI_MODEL="gemini-3.5-flash-lite",
           OIDC_ISSUER_URI="http://127.0.0.1:28180/realms/investitrack",
           OIDC_JWK_SET_URI="http://127.0.0.1:28180/realms/investitrack/protocol/openid-connect/certs")
process = subprocess.Popen(["java", "-jar", str(jar)], cwd=root, env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    def status(path):
        try:
            with urlopen("http://127.0.0.1:28086" + path, timeout=3) as response:
                return response.status
        except HTTPError as error:
            return error.code
        except (URLError, OSError):
            return None

    for _ in range(120):
        if process.poll() is not None:
            raise SystemExit("The AI process exited before becoming healthy.")
        if status("/actuator/health/readiness") == 200:
            break
        time.sleep(1)
    else:
        raise SystemExit("AI readiness did not become healthy.")
    checks = {path: status(path) for path in (
        "/actuator/health/liveness", "/actuator/health/readiness",
        "/actuator/info", "/api/v1/ai/conversations")}
    print("isolated_http_statuses", checks)
    assert checks["/actuator/health/liveness"] == 200
    assert checks["/actuator/health/readiness"] == 200
    assert checks["/actuator/info"] in (401, 403)
    assert checks["/api/v1/ai/conversations"] == 401
    sql = "select count(*) from information_schema.tables where table_schema='public' and table_name in ('ai_conversations','ai_messages','ai_source_references');"
    result = subprocess.run(["docker", "exec", "-i", "investitrack-ai-db-isolated",
                             "psql", "-X", "-qAt", "-U", "ai", "-d", "ai_db"],
                            input=sql, text=True, capture_output=True, check=True)
    assert result.stdout.strip() == "3"
    print("isolated_schema_tables_verified", 3)
finally:
    process.terminate()
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()

"""Check tracked source and optional runtime image metadata without displaying values."""

import argparse
import io
import json
import re
import subprocess
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SECRET = re.compile(rb"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]{16,}\.eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b|\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b")
SENSITIVE_NAME = re.compile(r"(^|/)(\.env(?:[.]|$)|\.idea/|\.gradle/|target/|build/|__pycache__/|http-client(?:\.private)?\.env\.json$)|\.(pem|key|p12|pfx|jks|class|pyc|war)$", re.I)
JAVA_SERVICES = ("api-gateway", "identity-service", "proposal-service", "project-service", "document-service", "report-service", "audit-service")


def command(*args):
    return subprocess.run(args, cwd=ROOT, capture_output=True, check=True).stdout


def matching(data, credentials):
    return any(value in data for value in credentials) or bool(SECRET.search(data))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project")
    parser.add_argument("--env-file", type=Path, default=ROOT / ".env")
    args = parser.parse_args()
    tracked = {Path(name) for name in command("git", "ls-files", "-z").decode().split("\0") if name}
    untracked = {Path(name) for name in command("git", "ls-files", "--others", "--exclude-standard", "-z").decode().split("\0") if name}
    values = []
    if args.project:
        env = dict(line.split("=", 1) for line in args.env_file.read_text(encoding="utf-8").splitlines() if "=" in line and not line.startswith("#"))
        values = [value.encode() for name, value in env.items() if re.search(r"PASSWORD|PASS$|SECRET|TOKEN", name) and len(value) >= 16]
    flagged = set()
    for name in tracked | untracked:
        path = ROOT / name
        if SENSITIVE_NAME.search(name.as_posix()) and not name.name.endswith(".example"):
            flagged.add(name.as_posix())
        if path.is_file() and path.stat().st_size <= 8_000_000 and matching(path.read_bytes(), values):
            flagged.add(name.as_posix())
    print(f"Archivos rastreados auditados: {len(tracked)}. Archivos nuevos visibles a Git: {len(untracked)}. Coincidencias: {len(flagged)}.")
    for path in sorted(flagged):
        print(path)
    if args.project:
        compose = ["docker", "compose", "--env-file", str(args.env_file.resolve()), "-p", args.project]
        containers = command(*compose, "ps", "-q").decode().split()
        images = {command("docker", "inspect", "--format", "{{.Image}}", container).decode().strip() for container in containers}
        for image in images:
            info = json.loads(command("docker", "image", "inspect", image))[0]
            encoded = json.dumps(info["Config"]).encode()
            history = command("docker", "image", "history", "--no-trunc", "--format", "{{.CreatedBy}}", image)
            if matching(encoded + history, values):
                flagged.add("metadatos de imagen " + image.split(":")[-1][:12])
        front = command(*compose, "ps", "-q", "frontend").decode().strip()
        with tarfile.open(fileobj=io.BytesIO(command("docker", "cp", f"{front}:/usr/share/nginx/html/.", "-"))) as archive:
            for member in archive:
                if not member.isfile():
                    continue
                with archive.extractfile(member) as source:
                    data = source.read()
                if matching(data, values):
                    flagged.add("bundle " + member.name)
        for service in JAVA_SERVICES:
            container = command(*compose, "ps", "-q", service).decode().strip()
            with tarfile.open(fileobj=io.BytesIO(command("docker", "cp", f"{container}:/app/app.jar", "-"))) as archive:
                with archive.extractfile("app.jar") as artifact, zipfile.ZipFile(artifact) as jar:
                    for name in jar.namelist():
                        if name.startswith("BOOT-INF/classes/") and not name.endswith("/") and matching(jar.read(name), values):
                            flagged.add(f"artefacto {service}/{name}")
        print(f"Metadatos e historial de {len(images)} imágenes, {len(JAVA_SERVICES)} JAR y bundle verificados. Coincidencias totales: {len(flagged)}.")
    return 1 if flagged else 0


if __name__ == "__main__":
    raise SystemExit(main())

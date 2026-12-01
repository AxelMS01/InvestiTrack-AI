"""Run the backend suites in JDK 25 with fresh, private test databases."""

import argparse
import os
import secrets
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import sleep

ROOT = Path(__file__).resolve().parent.parent / "Backend"
SUITES = {
    "API-gateway": None,
    "identity-service": "IDENTITY",
    "proposal-service": "PROPOSAL",
    "project-service": "PROJECT",
    "document-service": "DOCUMENT",
    "report-service": "REPORT",
    "audit-service": "AUDIT",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("services", nargs="*", metavar="SERVICE", help=", ".join(SUITES))
    parser.add_argument("--workers", type=int, default=2, choices=range(1, 4))
    args = parser.parse_args()
    suites = args.services or list(SUITES)
    for service in suites:
        if service not in SUITES:
            parser.error(f"Servicio desconocido: {service}.")
    network = "investitrack-java-" + secrets.token_hex(5)
    database = network + "-postgres"
    password = secrets.token_urlsafe(30)

    def docker(*command, **kwargs):
        return subprocess.run(["docker", *command], check=True, **kwargs)

    def suite(service):
        root = ROOT / service
        owner = SUITES[service]
        gradle = service == "identity-service"
        inputs = ["build.gradle", "settings.gradle", "gradlew", "gradle", "src"] if gradle else ["pom.xml", "src"]
        mounts = [parameter for name in inputs for parameter in ("-v", f"{root / name}:/source/{name}:ro")]
        environment = os.environ.copy()
        options = []
        if owner:
            db = owner.lower() + "_test"
            docker("exec", database, "createdb", "-U", "postgres", db)
            for key, value in {"URL": f"jdbc:postgresql://{database}/{db}", "USERNAME": "postgres", "PASSWORD": password}.items():
                name = f"{owner}_TEST_DATABASE_{key}"
                options.extend(("-e", name))
                environment[name] = value
        image = "eclipse-temurin:25-jdk" if gradle else "maven:3.9.11-eclipse-temurin-25"
        test = "sh gradlew test --no-daemon" if gradle else "mvn -B test"
        try:
            result = subprocess.run(["docker", "run", "--rm", "--network", network, *mounts, *options,
                                     "-w", "/work", image, "sh", "-ec", "cp -R /source/. . && " + test],
                                    env=environment, capture_output=True, text=True, errors="replace")
            lines = (result.stdout + result.stderr).replace(password, "[redactado]").splitlines()
            summary = [line for line in lines if "Tests run:" in line or "BUILD SUCCESS" in line or "BUILD FAIL" in line]
            print(f"{service}: {'PASS' if not result.returncode else 'FAIL'}\n" + "\n".join(summary or lines[-12:]), flush=True)
            if result.returncode:
                print("\n".join(line for line in lines if "ERROR" in line or "FAILED" in line)[-4200:], flush=True)
            return not result.returncode
        finally:
            for key in options[1::2]:
                environment.pop(key, None)

    docker("network", "create", network, stdout=subprocess.DEVNULL)
    try:
        docker("run", "--rm", "-d", "--network", network, "--name", database, "-e", "POSTGRES_PASSWORD",
               "postgres:16", env={**os.environ, "POSTGRES_PASSWORD": password}, stdout=subprocess.DEVNULL)
        for _ in range(30):
            result = subprocess.run(["docker", "exec", database, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"], capture_output=True)
            if not result.returncode:
                break
            sleep(1)
        else:
            raise RuntimeError("La base aislada de pruebas no alcanzó el estado disponible.")
        with ThreadPoolExecutor(max_workers=args.workers) as executor:
            results = list(executor.map(suite, suites))
    finally:
        subprocess.run(["docker", "stop", database], capture_output=True)
        subprocess.run(["docker", "network", "rm", network], capture_output=True)
    return 0 if all(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())

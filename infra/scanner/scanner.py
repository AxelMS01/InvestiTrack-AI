"""Scan committed objects with ClamAV and submit authenticated results to Document."""

import base64
import hashlib
import hmac
import json
import os
import socket
import struct
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

import pika

EXCHANGE = "invesctictrack.domain"
QUEUE = "document.malware-scan"
DEAD_EXCHANGE = "document.malware-scan.dead"
READY = Path("/tmp/scanner-ready")
DOCUMENT = "http://document-service:8084/internal/v1/documents"
TOKEN = "http://keycloak:8080/realms/investitrack/protocol/openid-connect/token"
MAX_BYTES = min(int(os.environ.get("MAX_UPLOAD_BYTES", "50000000")), 50000000)
EVENTS = ("DocumentUploadCompleted", "DocumentVersionCreated")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


http = build_opener(NoRedirect())


class Workload:
    token = None
    renew_at = 0

    def access(self):
        if self.token and time.monotonic() < self.renew_at:
            return self.token
        credentials = "malware-scanner:" + os.environ["SCANNER_CLIENT_SECRET"]
        auth = "Basic " + base64.b64encode(credentials.encode()).decode()
        request = Request(TOKEN, urlencode({"grant_type": "client_credentials"}).encode(), {"Authorization": auth, "Content-Type": "application/x-www-form-urlencoded"})
        with http.open(request, timeout=8) as response:
            payload = json.load(response)
        self.token = payload["access_token"]
        self.renew_at = time.monotonic() + max(1, payload["expires_in"] - 15)
        return self.token


def reply(connection):
    with connection.makefile("rb") as response:
        output = response.readline(4096).rstrip(b"\x00\r\n")
    return output.decode("ascii", errors="replace")


def scan(plan):
    url = urlsplit(plan["url"])
    if url.scheme != "http" or url.netloc != "minio:9000" or not url.path.startswith("/"):
        raise ValueError("Unexpected object endpoint")
    checksum = hashlib.sha256()
    count = 0
    with http.open(plan["url"], timeout=20) as content, socket.create_connection(("clamav", 3310), timeout=30) as clamd:
        clamd.sendall(b"nINSTREAM\n")
        while chunk := content.read(65536):
            count += len(chunk)
            if count > MAX_BYTES:
                raise ValueError("Object too large")
            checksum.update(chunk)
            clamd.sendall(struct.pack("!I", len(chunk)) + chunk)
        clamd.sendall(b"\x00\x00\x00\x00")
        verdict = reply(clamd)
    if checksum.hexdigest() != plan["sha256"]:
        raise ValueError("Object checksum mismatch")
    with socket.create_connection(("clamav", 3310), timeout=8) as clamd:
        clamd.sendall(b"nVERSION\n")
        engine = reply(clamd)
    if not engine.startswith("ClamAV "):
        raise RuntimeError("Scanner version unavailable")
    result = "CLEAN" if verdict == "stream: OK" else "INFECTED" if verdict.endswith(" FOUND") else "ERROR"
    return result, engine.split("/", 1)[0], engine[:100]


def document_request(workload, url, payload=None):
    headers = {"Authorization": "Bearer " + workload.access(), "Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json"
        headers["X-Result-Signature"] = hmac.new(os.environ["SCANNER_CALLBACK_SECRET"].encode(), payload, hashlib.sha256).hexdigest()
    with http.open(Request(url, data=payload, headers=headers), timeout=12) as response:
        return json.load(response) if payload is None else None


def process(workload, envelope):
    if envelope["producer"] != "document-service" or envelope["eventVersion"] != 1 or envelope["eventType"] not in EVENTS:
        raise ValueError("Invalid document event")
    event = envelope["data"]
    document = str(UUID(event["documentId"]))
    job = str(UUID(event["jobId"]))
    if document != envelope["aggregate"]["id"]:
        raise ValueError("Invalid aggregate")
    path = f"{DOCUMENT}/{document}"
    try:
        plan = document_request(workload, f"{path}/processing-jobs/{job}/content")
    except HTTPError as error:
        if error.code == 409:
            problem = json.load(error).get("code")
            if problem in ("JOB_COMPLETED", "DOCUMENT_DELETED"):
                return
        raise
    if any(plan[field] != event[field] for field in ("sha256", "documentVersion")):
        raise ValueError("Event does not match the processing job")
    result, engine, signatures = scan(plan)
    payload = json.dumps({"jobId": job, "documentVersion": plan["documentVersion"], "sha256": plan["sha256"],
                          "result": result, "engine": engine, "signatureVersion": signatures,
                          "scannedAt": datetime.now(timezone.utc).isoformat()}).encode()
    document_request(workload, f"{path}/scan-results", payload)
    print(f"Trabajo {job}: {result}")


def consume():
    workload = Workload()
    credentials = pika.PlainCredentials(os.environ["RABBITMQ_USERNAME"], os.environ["RABBITMQ_PASSWORD"])
    while True:
        try:
            with pika.BlockingConnection(pika.ConnectionParameters("rabbitmq", credentials=credentials, heartbeat=180)) as connection:
                channel = connection.channel()
                channel.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)
                channel.exchange_declare(exchange=DEAD_EXCHANGE, exchange_type="fanout", durable=True)
                channel.queue_declare(queue=QUEUE + ".failed", durable=True)
                channel.queue_bind(exchange=DEAD_EXCHANGE, queue=QUEUE + ".failed")
                channel.queue_declare(queue=QUEUE, durable=True, arguments={"x-dead-letter-exchange": DEAD_EXCHANGE})
                for event in EVENTS:
                    channel.queue_bind(exchange=EXCHANGE, queue=QUEUE, routing_key=f"document.{event}.v1")
                channel.basic_qos(prefetch_count=1)

                def handle(ch, delivery, _properties, body):
                    for delay in (1, 3, None):
                        try:
                            process(workload, json.loads(body))
                            ch.basic_ack(delivery.delivery_tag)
                            return
                        except (KeyError, TypeError, ValueError):
                            break
                        except (OSError, RuntimeError):
                            if delay is not None:
                                time.sleep(delay)
                    print("Trabajo enviado a la cola de incidencias.")
                    ch.basic_nack(delivery.delivery_tag, requeue=False)

                channel.basic_consume(queue=QUEUE, on_message_callback=handle)
                READY.touch()
                channel.start_consuming()
        except (OSError, pika.exceptions.AMQPError):
            print("RabbitMQ no disponible. Se reintentará la conexión.")
        finally:
            READY.unlink(missing_ok=True)
        time.sleep(3)


if __name__ == "__main__":
    consume()

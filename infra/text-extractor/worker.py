"""Consume clean-document events; acknowledge only after the Document callback."""
import base64
import hashlib
import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

import pika

EXCHANGE = "invesctictrack.domain"
QUEUE = "document.text-extraction"
DOCUMENT = os.getenv("DOCUMENT_INTERNAL_URL", "http://document-service:8084/internal/v1/documents")
TOKEN = os.getenv("TOKEN_URL", "http://keycloak:8080/realms/investitrack/protocol/openid-connect/token")
READY = Path("/tmp/extractor-ready")
MAX_INPUT = 52428800
MAX_OUTPUT = 20 * 1024 * 1024
stopping = False


def stop_requested(_signal, _frame):
    global stopping
    stopping = True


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
        credentials = "text-extractor:" + os.environ["EXTRACTOR_CLIENT_SECRET"]
        auth = "Basic " + base64.b64encode(credentials.encode()).decode()
        req = Request(TOKEN, urlencode({"grant_type": "client_credentials"}).encode(),
                      {"Authorization": auth, "Content-Type": "application/x-www-form-urlencoded"})
        with http.open(req, timeout=8) as response:
            token = json.load(response)
        self.token = token["access_token"]
        self.renew_at = time.monotonic() + max(1, token["expires_in"] - 15)
        return self.token


def request(workload, url, payload=None):
    headers = {"Authorization": "Bearer " + workload.access(), "Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(payload, separators=(",", ":")).encode()
    with http.open(Request(url, data=payload, headers=headers), timeout=20) as response:
        return json.load(response) if payload is None else None


def object_url(url):
    parsed = urlsplit(url)
    if parsed.scheme != "http" or parsed.netloc != "minio:9000" or not parsed.path.startswith("/"):
        raise ValueError("Unexpected object endpoint")
    return url


def process(workload, envelope):
    if envelope["producer"] != "document-service" or envelope["eventVersion"] != 1 or envelope["eventType"] != "DocumentScanPassed":
        raise ValueError("Invalid event")
    event = envelope["data"]
    document = str(UUID(event["documentId"]))
    job = str(UUID(event["extractionJobId"]))
    if document != envelope["aggregate"]["id"]:
        raise ValueError("Invalid aggregate")
    path = f"{DOCUMENT}/{document}"
    job_url = f"{path}/processing-jobs/{job}/content"
    try:
        plan = request(workload, job_url)
    except HTTPError as error:
        if error.code == 409 and json.load(error).get("code") in ("JOB_COMPLETED", "DOCUMENT_DELETED", "STALE_DOCUMENT_VERSION"):
            return
        raise
    if plan["documentVersion"] != event["documentVersion"] or plan["contentRef"] != f"extractions/{job}.json":
        raise ValueError("Job does not match event")
    with http.open(object_url(plan["url"]), timeout=30) as response:
        data = response.read(MAX_INPUT + 1)
    if len(data) > MAX_INPUT or hashlib.sha256(data).hexdigest() != plan["sha256"]:
        raise ValueError("Object size or checksum mismatch")
    payload = {"jobId": job, "documentVersion": plan["documentVersion"], "sha256": plan["sha256"]}
    try:
        child = subprocess.run([sys.executable, "/app/run_extraction.py", plan["contentType"]],
                               input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=60, check=False)
        if child.returncode != 0:
            payload.update(status="FAILED", errorCode="EXTRACTION_FAILED")
        elif len(child.stdout) > MAX_OUTPUT:
            payload.update(status="FAILED", errorCode="TEXT_TOO_LARGE")
        else:
            segments = json.loads(child.stdout)
            # Renew the short-lived URL after extraction and recheck that the job is still current.
            fresh = request(workload, job_url)
            if fresh["sha256"] != plan["sha256"] or fresh["contentRef"] != plan["contentRef"]:
                raise ValueError("Job changed during extraction")
            put = Request(object_url(fresh["contentUploadUrl"]), data=child.stdout, method="PUT",
                          headers={"Content-Type": "application/json"})
            with http.open(put, timeout=30):
                pass
            payload.update(status="SUCCEEDED", contentRef=plan["contentRef"],
                           textSha256=hashlib.sha256(child.stdout).hexdigest(), segmentCount=len(segments))
    except subprocess.TimeoutExpired:
        payload.update(status="FAILED", errorCode="EXTRACTION_TIMEOUT")
    request(workload, f"{path}/extractions", payload)
    print(f"Extraction {job}: {payload['status']}", flush=True)


def consume():
    workload = Workload()
    credentials = pika.PlainCredentials(os.environ["RABBITMQ_USERNAME"], os.environ["RABBITMQ_PASSWORD"])
    while not stopping:
        try:
            with pika.BlockingConnection(pika.ConnectionParameters("rabbitmq", credentials=credentials, heartbeat=180,
                                                                  max_inbound_message_body_size=256 * 1024)) as connection:
                channel = connection.channel()
                channel.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)
                channel.exchange_declare(exchange=QUEUE + ".dead", exchange_type="fanout", durable=True)
                channel.queue_declare(queue=QUEUE + ".failed", durable=True)
                channel.queue_bind(exchange=QUEUE + ".dead", queue=QUEUE + ".failed")
                channel.queue_declare(queue=QUEUE, durable=True, arguments={"x-dead-letter-exchange": QUEUE + ".dead"})
                channel.queue_bind(exchange=EXCHANGE, queue=QUEUE, routing_key="document.DocumentScanPassed.v1")
                channel.basic_qos(prefetch_count=1)

                def handle(ch, delivery, _properties, body):
                    for delay in (1, 3, None):
                        try:
                            process(workload, json.loads(body))
                            ch.basic_ack(delivery.delivery_tag)
                            if stopping:
                                ch.stop_consuming()
                            return
                        except (KeyError, TypeError, ValueError):
                            break
                        except (OSError, RuntimeError):
                            if delay is not None:
                                time.sleep(delay)
                    print("Extraction sent to failed queue", flush=True)
                    ch.basic_nack(delivery.delivery_tag, requeue=False)

                channel.basic_consume(queue=QUEUE, on_message_callback=handle)
                def heartbeat():
                    if stopping:
                        channel.stop_consuming()
                        return
                    workload.access()
                    for url in ("http://document-service:8084/actuator/health/liveness", "http://minio:9000/minio/health/ready"):
                        with http.open(url, timeout=5) as response:
                            if response.status != 200:
                                raise OSError("Dependency unavailable")
                    READY.touch()
                    connection.call_later(10, heartbeat)
                heartbeat()
                channel.start_consuming()
        except (OSError, pika.exceptions.AMQPError):
            print("RabbitMQ unavailable; reconnecting", flush=True)
        finally:
            READY.unlink(missing_ok=True)
        if not stopping:
            time.sleep(3)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop_requested)
    signal.signal(signal.SIGINT, stop_requested)
    consume()

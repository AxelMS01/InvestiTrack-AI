"""Isolated RabbitMQ smoke test; the document and health boundaries are simulated."""
import json
import os
import threading
import time
from unittest.mock import patch

import pika
import worker

os.environ["RABBITMQ_USERNAME"] = "ragtest"
os.environ["RABBITMQ_PASSWORD"] = "ragtest"
params = pika.ConnectionParameters("rabbitmq", credentials=pika.PlainCredentials("ragtest", "ragtest"), heartbeat=60)
for attempt in range(30):
    try:
        connection = pika.BlockingConnection(params)
        break
    except pika.exceptions.AMQPConnectionError:
        time.sleep(1)
else:
    raise SystemExit("RabbitMQ did not become ready")

seen = []
class Workload:
    def access(self):
        return "synthetic"
class Response:
    status = 200
    def __enter__(self):
        return self
    def __exit__(self, *args):
        pass
def process(_workload, event):
    if event.get("bad"):
        raise ValueError("invalid synthetic event")
    seen.append(event["id"])

with patch.object(worker, "Workload", Workload), patch.object(worker.http, "open", return_value=Response()), \
     patch.object(worker, "process", side_effect=process):
    thread = threading.Thread(target=worker.consume, daemon=True)
    thread.start()
    for _ in range(60):
        if worker.READY.exists():
            break
        time.sleep(0.25)
    else:
        raise SystemExit("Worker did not become ready")
    channel = connection.channel()
    for body in ({"id": "synthetic"}, {"bad": True}):
        channel.basic_publish(exchange=worker.EXCHANGE, routing_key="document.DocumentScanPassed.v1", body=json.dumps(body))
    failed = None
    for _ in range(60):
        method, _, body = channel.basic_get(worker.QUEUE + ".failed", auto_ack=True)
        if method:
            failed = json.loads(body)
        if seen and failed:
            break
        time.sleep(0.25)
    assert seen == ["synthetic"] and failed == {"bad": True}
    worker.stopping = True
    thread.join(15)
    assert not thread.is_alive()
    connection.close()
print("RabbitMQ real: routing, ack, dead-letter and shutdown passed; document boundary simulated")

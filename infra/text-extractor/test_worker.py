import hashlib
import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from uuid import uuid4

import worker


class Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


class WorkerTests(unittest.TestCase):
    def setUp(self):
        self.document, self.job = str(uuid4()), str(uuid4())
        self.data = b"LUCERO-792 contains 47 samples"
        self.plan = {"documentVersion": 1, "sha256": hashlib.sha256(self.data).hexdigest(),
                     "url": "http://minio:9000/documents/input", "contentType": "text/plain",
                     "contentRef": f"extractions/{self.job}.json", "contentUploadUrl": "http://minio:9000/documents/output"}
        self.event = {"producer": "document-service", "eventVersion": 1, "eventType": "DocumentScanPassed",
                      "aggregate": {"id": self.document}, "data": {"documentId": self.document,
                      "documentVersion": 1, "extractionJobId": self.job}}

    def test_persists_then_reports_checksum(self):
        result = json.dumps([{"position": 0, "section": "Texto", "text": self.data.decode()}]).encode()
        child = type("Child", (), {"returncode": 0, "stdout": result})()
        with patch.object(worker, "request", side_effect=[self.plan, self.plan, None]) as callback, \
             patch.object(worker.http, "open", side_effect=[Response(self.data), Response()]) as obj, \
             patch.object(worker.subprocess, "run", return_value=child):
            worker.process(object(), self.event)
        payload = callback.call_args_list[-1].args[-1]
        self.assertEqual(payload["status"], "SUCCEEDED")
        self.assertEqual(payload["textSha256"], hashlib.sha256(result).hexdigest())
        self.assertEqual(obj.call_args_list[-1].args[0].method, "PUT")

    def test_completed_job_is_an_idempotent_replay(self):
        error = HTTPError("http://document", 409, "conflict", {}, io.BytesIO(b'{"code":"JOB_COMPLETED"}'))
        with patch.object(worker, "request", side_effect=error):
            worker.process(object(), self.event)

    def test_rejects_checksum_mismatch_and_untrusted_urls(self):
        with patch.object(worker, "request", return_value=self.plan), \
             patch.object(worker.http, "open", return_value=Response(b"different")):
            with self.assertRaises(ValueError):
                worker.process(object(), self.event)
        with self.assertRaises(ValueError):
            worker.object_url("http://attacker.invalid/file")


if __name__ == "__main__":
    unittest.main()

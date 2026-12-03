"""Verify signed PUT and GET through HTTPS; remove only the newly created test object."""
import datetime
import hashlib
import hmac
import os
import secrets
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

origin = os.environ["PUBLIC_ORIGIN"].rstrip("/")
host = urlsplit(origin).netloc
access = os.environ["MINIO_ROOT_USER"]
secret = os.environ["MINIO_ROOT_PASSWORD"]
bucket = os.environ.get("S3_BUCKET", "documents")
key = "investitrack-https-test/" + secrets.token_hex(16) + ".txt"
payload = b"InvestiTrack synthetic HTTPS S3 verification\n"


def sign(value, message):
    return hmac.new(value, message.encode(), hashlib.sha256).digest()


def presigned(method):
    now = datetime.datetime.now(datetime.timezone.utc)
    date = now.strftime("%Y%m%d")
    timestamp = now.strftime("%Y%m%dT%H%M%SZ")
    scope = date + "/us-east-1/s3/aws4_request"
    path = "/" + quote(bucket, safe="") + "/" + quote(key, safe="/")
    params = {"X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": access + "/" + scope,
              "X-Amz-Date": timestamp, "X-Amz-Expires": "60", "X-Amz-SignedHeaders": "host"}
    query = urlencode(sorted(params.items()), quote_via=quote, safe="~")
    canonical = "\n".join((method, path, query, "host:" + host + "\n", "host", "UNSIGNED-PAYLOAD"))
    message = "\n".join(("AWS4-HMAC-SHA256", timestamp, scope, hashlib.sha256(canonical.encode()).hexdigest()))
    signing_key = sign(sign(sign(sign(("AWS4" + secret).encode(), date), "us-east-1"), "s3"), "aws4_request")
    signature = hmac.new(signing_key, message.encode(), hashlib.sha256).hexdigest()
    return origin + path + "?" + query + "&X-Amz-Signature=" + signature


def main():
    created = False
    try:
        with urlopen(Request(presigned("PUT"), data=payload, method="PUT"), timeout=20) as response:
            if response.status != 200:
                raise ValueError("PUT failed")
        created = True
        with urlopen(Request(presigned("GET"), method="GET"), timeout=20) as response:
            if response.read() != payload:
                raise ValueError("GET content mismatch")
        print("Signed HTTPS PUT and GET: passed", flush=True)
    finally:
        if created:
            with urlopen(Request(presigned("DELETE"), method="DELETE"), timeout=20) as response:
                if response.status != 204:
                    raise ValueError("Synthetic object cleanup failed")
            print("Synthetic object removed", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit("Signed storage check failed: " + type(error).__name__) from None

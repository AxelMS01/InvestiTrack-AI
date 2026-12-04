import json
import resource
import sys
from extraction import extract, MAX_INPUT

try:
    resource.setrlimit(resource.RLIMIT_AS, (320 * 1024 * 1024, 320 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CPU, (50, 50))
    data = sys.stdin.buffer.read(MAX_INPUT + 1)
    result = extract(data, sys.argv[1])
    encoded = json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(encoded) > 20 * 1024 * 1024:
        raise ValueError("Output exceeds extraction contract")
    sys.stdout.buffer.write(encoded)
except Exception:
    sys.exit(1)

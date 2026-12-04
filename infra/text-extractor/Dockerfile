FROM python:3.13-alpine
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt && addgroup -S extractor && adduser -S -G extractor extractor
COPY extraction.py run_extraction.py worker.py /app/
USER extractor
ENTRYPOINT ["python", "-u", "/app/worker.py"]

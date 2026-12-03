FROM python:3.13-alpine
RUN pip install --no-cache-dir pika==1.3.2 && addgroup -S scanner && adduser -S -G scanner scanner
COPY scanner.py /app/scanner.py
USER scanner
ENTRYPOINT ["python", "-u", "/app/scanner.py"]

FROM python:3.11-slim

WORKDIR /app

RUN pip install --no-cache-dir \
    fastapi==0.111.0 \
    uvicorn[standard]==0.29.0 \
    asyncpg==0.29.0 \
    aio-pika==9.4.1 \
    pydantic==2.7.1 \
    python-dateutil==2.9.0

COPY main.py .

EXPOSE 8003
HEALTHCHECK --interval=15s --timeout=5s --retries=3 \
    CMD python -c "import httpx; httpx.get('http://localhost:8003/health')"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8003"]

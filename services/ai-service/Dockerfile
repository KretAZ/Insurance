FROM python:3.11-slim

WORKDIR /app

RUN pip install --no-cache-dir \
    fastapi==0.111.0 \
    uvicorn[standard]==0.29.0 \
    httpx==0.27.0 \
    redis==5.0.4 \
    pydantic==2.7.1 \
    python-multipart==0.0.9

COPY main.py .

EXPOSE 8006
HEALTHCHECK --interval=15s --timeout=5s --retries=3 \
    CMD python -c "import httpx; httpx.get('http://localhost:8006/health')"

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8006"]

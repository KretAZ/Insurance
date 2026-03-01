"""
API Gateway – single entry point for all platform services.
Handles authentication, routing, rate limiting, and tenant resolution.
"""
import os
import httpx
import redis.asyncio as aioredis
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt
import time
import logging

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger(__name__)

SERVICES = {
    "products":      os.getenv("PRODUCT_FACTORY_URL",    "http://product-factory:8001"),
    "tariffs":       os.getenv("TARIFF_ENGINE_URL",      "http://tariff-engine:8002"),
    "policies":      os.getenv("POLICY_SERVICE_URL",     "http://policy-service:8003"),
    "claims":        os.getenv("CLAIMS_SERVICE_URL",     "http://claims-service:8004"),
    "notifications": os.getenv("NOTIFICATION_SERVICE_URL","http://notification-service:8005"),
    "ai":            os.getenv("AI_SERVICE_URL",         "http://ai-service:8006"),
}

JWT_SECRET    = os.getenv("JWT_SECRET", "dev-secret")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
RATE_LIMIT    = int(os.getenv("RATE_LIMIT_PER_MINUTE", "60"))

redis_client: aioredis.Redis | None = None
http_client:  httpx.AsyncClient  | None = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global redis_client, http_client
    redis_client = aioredis.from_url(os.getenv("REDIS_URL", "redis://redis:6379"))
    http_client  = httpx.AsyncClient(timeout=30.0)
    logger.info("API Gateway started")
    yield
    await redis_client.close()
    await http_client.aclose()
    logger.info("API Gateway stopped")


app = FastAPI(
    title="Composable Insurance Platform – API Gateway",
    version="1.0.0",
    description="Central API Gateway for the Insurance Platform",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        # tighten per environment
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer(auto_error=False)


# ─── Helpers ──────────────────────────────────────────────────────────────────

async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict | None:
    if not credentials:
        return None
    try:
        payload = jwt.decode(
            credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM]
        )
        return payload
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")


async def enforce_rate_limit(request: Request):
    client_ip = request.client.host if request.client else "unknown"
    key = f"rate:{client_ip}"
    try:
        count = await redis_client.incr(key)
        if count == 1:
            await redis_client.expire(key, 60)
        if count > RATE_LIMIT:
            raise HTTPException(status_code=429, detail="Too many requests")
    except aioredis.RedisError:
        pass  # fail open on Redis issues


async def proxy_request(target_url: str, request: Request) -> JSONResponse:
    """Forward request to upstream service, preserving headers and body."""
    path   = request.url.path
    params = str(request.url.query)
    url    = f"{target_url}{path}{'?' + params if params else ''}"

    headers = dict(request.headers)
    headers.pop("host", None)

    body = await request.body()

    start = time.monotonic()
    try:
        response = await http_client.request(
            method=request.method,
            url=url,
            headers=headers,
            content=body,
        )
        elapsed = (time.monotonic() - start) * 1000
        logger.debug("Proxied %s %s → %d (%.0fms)", request.method, url, response.status_code, elapsed)
        return JSONResponse(
            content=response.json() if response.content else None,
            status_code=response.status_code,
            headers=dict(response.headers),
        )
    except httpx.ConnectError:
        raise HTTPException(status_code=503, detail=f"Upstream service unavailable: {target_url}")
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Upstream service timeout")


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    service_health = {}
    for name, url in SERVICES.items():
        try:
            r = await http_client.get(f"{url}/health", timeout=3.0)
            service_health[name] = "ok" if r.status_code == 200 else "degraded"
        except Exception:
            service_health[name] = "unavailable"
    return {"status": "ok", "services": service_health, "timestamp": time.time()}


@app.get("/api/v1/info")
async def platform_info():
    return {
        "platform": "Composable Insurance Platform",
        "version": "1.0.0",
        "modules": list(SERVICES.keys()),
    }


# Dynamic proxy routes – each prefix maps to an upstream service
@app.api_route(
    "/api/v1/{service}/{path:path}",
    methods=["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
)
async def gateway_proxy(
    service: str,
    path: str,
    request: Request,
    user: dict | None = Depends(get_current_user),
):
    await enforce_rate_limit(request)

    if service not in SERVICES:
        raise HTTPException(status_code=404, detail=f"Unknown service: {service}")

    # Inject user context into upstream headers
    if user:
        request.headers.__dict__["_list"].append(
            (b"x-user-id",    str(user.get("sub", "")).encode())
        )
        request.headers.__dict__["_list"].append(
            (b"x-tenant-id",  str(user.get("tenant_id", "")).encode())
        )
        request.headers.__dict__["_list"].append(
            (b"x-user-role",  str(user.get("role", "")).encode())
        )

    return await proxy_request(SERVICES[service], request)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

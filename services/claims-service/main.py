"""
Claims Service
Rejestracja i obsługa szkód – uproszczone ścieżki, śledzenie statusu, AI triage.
"""
import os, uuid, json
from contextlib import asynccontextmanager
from datetime import datetime, date
from typing import Any, Optional
from decimal import Decimal

import asyncpg
import aio_pika
from fastapi import FastAPI, HTTPException, Header, Query, UploadFile, File, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

DB_DSN   = (
    f"postgresql://{os.getenv('POSTGRES_USER','insurance_user')}:"
    f"{os.getenv('POSTGRES_PASSWORD','insurance_pass')}@"
    f"{os.getenv('POSTGRES_HOST','postgres')}:5432/"
    f"{os.getenv('POSTGRES_DB','claims_service')}"
)
AMQP_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/")

pool: asyncpg.Pool | None = None
amqp_conn = None
amqp_channel = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global pool, amqp_conn, amqp_channel
    pool = await asyncpg.create_pool(DB_DSN, min_size=2, max_size=10)
    await init_db()
    try:
        amqp_conn    = await aio_pika.connect_robust(AMQP_URL)
        amqp_channel = await amqp_conn.channel()
        await amqp_channel.declare_exchange("claim_events", aio_pika.ExchangeType.TOPIC, durable=True)
    except Exception as e:
        print(f"AMQP unavailable (non-fatal): {e}")
    yield
    await pool.close()
    if amqp_conn:
        await amqp_conn.close()


app = FastAPI(
    title="Claims Service",
    version="1.0.0",
    description="Claim registration and management with simplified online paths",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


async def init_db():
    async with pool.acquire() as conn:
        await conn.execute("""
        CREATE TABLE IF NOT EXISTS claims (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            claim_number    VARCHAR(50) NOT NULL UNIQUE,
            policy_id       UUID NOT NULL,
            policy_number   VARCHAR(50) NOT NULL,
            product_code    VARCHAR(50) NOT NULL,
            customer_id     UUID,
            claim_type      VARCHAR(100) NOT NULL,
            status          VARCHAR(30) NOT NULL DEFAULT 'registered',
            loss_date       DATE NOT NULL,
            loss_location   VARCHAR(300),
            description     TEXT NOT NULL,
            estimated_loss  NUMERIC(15,2),
            approved_amount NUMERIC(15,2),
            paid_amount     NUMERIC(15,2),
            is_mass_event   BOOLEAN NOT NULL DEFAULT false,
            mass_event_id   UUID,
            ai_triage_score NUMERIC(5,2),
            ai_fraud_score  NUMERIC(5,2),
            ai_summary      TEXT,
            handler_id      UUID,
            reserve_amount  NUMERIC(15,2),
            notes           TEXT,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS claim_documents (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            claim_id        UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
            doc_type        VARCHAR(100) NOT NULL,
            filename        VARCHAR(300) NOT NULL,
            storage_url     TEXT NOT NULL,
            file_size       INTEGER,
            mime_type       VARCHAR(100),
            ai_analysis     JSONB,
            uploaded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            uploaded_by     VARCHAR(200)
        );

        CREATE TABLE IF NOT EXISTS claim_history (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            claim_id    UUID NOT NULL REFERENCES claims(id),
            status_from VARCHAR(30),
            status_to   VARCHAR(30) NOT NULL,
            changed_by  VARCHAR(200),
            note        TEXT,
            changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS mass_events (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id   UUID NOT NULL,
            name        VARCHAR(200) NOT NULL,
            event_type  VARCHAR(100) NOT NULL,
            event_date  DATE NOT NULL,
            region      VARCHAR(200),
            description TEXT,
            is_active   BOOLEAN NOT NULL DEFAULT true,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_claims_tenant   ON claims(tenant_id);
        CREATE INDEX IF NOT EXISTS idx_claims_policy   ON claims(policy_id);
        CREATE INDEX IF NOT EXISTS idx_claims_customer ON claims(customer_id);
        CREATE INDEX IF NOT EXISTS idx_claims_status   ON claims(status);
        """)


# ─── Schemas ──────────────────────────────────────────────────────────────────

class ClaimCreate(BaseModel):
    policy_id:      str
    policy_number:  str
    product_code:   str
    customer_id:    Optional[str] = None
    claim_type:     str
    loss_date:      date
    loss_location:  Optional[str] = None
    description:    str
    estimated_loss: Optional[float] = None
    is_mass_event:  bool = False
    mass_event_id:  Optional[str] = None


class ClaimStatusUpdate(BaseModel):
    status:         str
    note:           Optional[str] = None
    approved_amount: Optional[float] = None
    reserve_amount: Optional[float] = None


class MassEventCreate(BaseModel):
    name:        str
    event_type:  str
    event_date:  date
    region:      Optional[str] = None
    description: Optional[str] = None


# ─── Helpers ──────────────────────────────────────────────────────────────────

VALID_TRANSITIONS = {
    "registered":           ["in_review", "documents_required", "rejected"],
    "documents_required":   ["in_review", "rejected"],
    "in_review":            ["accepted", "rejected", "documents_required"],
    "accepted":             ["paid"],
    "paid":                 ["closed"],
    "rejected":             ["closed"],
    "closed":               [],
}


def row_to_dict(row) -> dict:
    d = dict(row)
    for k, v in d.items():
        if isinstance(v, uuid.UUID): d[k] = str(v)
        elif isinstance(v, datetime): d[k] = v.isoformat()
        elif isinstance(v, date): d[k] = v.isoformat()
        elif isinstance(v, Decimal): d[k] = float(v)
    return d


def generate_claim_number() -> str:
    from random import randint
    ts = datetime.utcnow().strftime("%Y%m%d")
    return f"CLM-{ts}-{randint(10000, 99999)}"


async def publish_event(event_type: str, payload: dict):
    if not amqp_channel:
        return
    try:
        exchange = await amqp_channel.get_exchange("claim_events")
        await exchange.publish(
            aio_pika.Message(
                body=json.dumps({
                    "event_id":    str(uuid.uuid4()),
                    "event_type":  event_type,
                    "payload":     payload,
                    "occurred_at": datetime.utcnow().isoformat(),
                }).encode(),
                content_type="application/json",
            ),
            routing_key=event_type,
        )
    except Exception as e:
        print(f"Failed to publish {event_type}: {e}")


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "service": "claims-service"}


@app.get("/api/v1/claims")
async def list_claims(
    customer_id:   Optional[str] = None,
    policy_id:     Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    page:          int = Query(1, ge=1),
    page_size:     int = Query(20, ge=1, le=100),
    tenant_id:     str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    conds  = ["tenant_id=$1"]
    params = [uuid.UUID(tenant_id)]
    idx = 2
    if customer_id:
        conds.append(f"customer_id=${idx}"); params.append(uuid.UUID(customer_id)); idx += 1
    if policy_id:
        conds.append(f"policy_id=${idx}"); params.append(uuid.UUID(policy_id)); idx += 1
    if status_filter:
        conds.append(f"status=${idx}"); params.append(status_filter); idx += 1

    where  = " AND ".join(conds)
    offset = (page - 1) * page_size
    async with pool.acquire() as conn:
        total = await conn.fetchval(f"SELECT COUNT(*) FROM claims WHERE {where}", *params)
        rows  = await conn.fetch(
            f"SELECT * FROM claims WHERE {where} ORDER BY created_at DESC LIMIT ${idx} OFFSET ${idx+1}",
            *params, page_size, offset,
        )
    return {
        "items":     [row_to_dict(r) for r in rows],
        "total":     total,
        "page":      page,
        "page_size": page_size,
        "pages":     (total + page_size - 1) // page_size,
    }


@app.post("/api/v1/claims", status_code=status.HTTP_201_CREATED)
async def register_claim(
    body:      ClaimCreate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    claim_number = generate_claim_number()
    tid = uuid.UUID(tenant_id)
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """INSERT INTO claims
               (tenant_id, claim_number, policy_id, policy_number, product_code,
                customer_id, claim_type, loss_date, loss_location, description,
                estimated_loss, is_mass_event, mass_event_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
               RETURNING *""",
            tid, claim_number,
            uuid.UUID(body.policy_id), body.policy_number, body.product_code,
            uuid.UUID(body.customer_id) if body.customer_id else None,
            body.claim_type, body.loss_date, body.loss_location,
            body.description, body.estimated_loss, body.is_mass_event,
            uuid.UUID(body.mass_event_id) if body.mass_event_id else None,
        )
    claim = row_to_dict(row)
    await publish_event("claim.registered", claim)
    return claim


@app.get("/api/v1/claims/{claim_id}")
async def get_claim(
    claim_id:  str,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT * FROM claims WHERE id=$1 AND tenant_id=$2",
            uuid.UUID(claim_id), uuid.UUID(tenant_id),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Claim not found")
        docs    = await conn.fetch("SELECT * FROM claim_documents WHERE claim_id=$1", uuid.UUID(claim_id))
        history = await conn.fetch(
            "SELECT * FROM claim_history WHERE claim_id=$1 ORDER BY changed_at", uuid.UUID(claim_id)
        )
    claim = row_to_dict(row)
    claim["documents"] = [row_to_dict(d) for d in docs]
    claim["history"]   = [row_to_dict(h) for h in history]
    return claim


@app.put("/api/v1/claims/{claim_id}/status")
async def update_claim_status(
    claim_id:  str,
    body:      ClaimStatusUpdate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:   str = Header(alias="x-user-id",   default="system"),
):
    cid = uuid.UUID(claim_id)
    async with pool.acquire() as conn:
        async with conn.transaction():
            current = await conn.fetchrow(
                "SELECT id, status FROM claims WHERE id=$1 AND tenant_id=$2",
                cid, uuid.UUID(tenant_id),
            )
            if not current:
                raise HTTPException(status_code=404, detail="Claim not found")
            allowed = VALID_TRANSITIONS.get(current["status"], [])
            if body.status not in allowed:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cannot transition from {current['status']!r} to {body.status!r}",
                )
            updates = ["status=$1", "updated_at=NOW()"]
            params: list = [body.status]
            if body.approved_amount is not None:
                updates.append(f"approved_amount=${len(params)+1}"); params.append(body.approved_amount)
            if body.reserve_amount is not None:
                updates.append(f"reserve_amount=${len(params)+1}"); params.append(body.reserve_amount)
            params.extend([cid, uuid.UUID(tenant_id)])
            row = await conn.fetchrow(
                f"UPDATE claims SET {', '.join(updates)} WHERE id=${len(params)-1} AND tenant_id=${len(params)} RETURNING *",
                *params,
            )
            await conn.execute(
                """INSERT INTO claim_history (claim_id, status_from, status_to, changed_by, note)
                   VALUES ($1,$2,$3,$4,$5)""",
                cid, current["status"], body.status, user_id, body.note,
            )
    claim = row_to_dict(row)
    await publish_event(f"claim.{body.status}", claim)
    return claim


@app.post("/api/v1/claims/{claim_id}/documents", status_code=201)
async def upload_document(
    claim_id:  str,
    doc_type:  str = Query(...),
    file:      UploadFile = File(...),
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:   str = Header(alias="x-user-id",   default="system"),
):
    # In production: upload to S3/MinIO and trigger AI analysis
    storage_url = f"s3://insurance-docs/claims/{claim_id}/{file.filename}"
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """INSERT INTO claim_documents
               (claim_id, doc_type, filename, storage_url, mime_type, uploaded_by)
               VALUES ($1,$2,$3,$4,$5,$6) RETURNING *""",
            uuid.UUID(claim_id), doc_type, file.filename,
            storage_url, file.content_type, user_id,
        )
    doc = row_to_dict(row)
    await publish_event("claim.document_uploaded", {
        "claim_id": claim_id, "doc_id": doc["id"], "doc_type": doc_type
    })
    return doc


@app.get("/api/v1/claims/{claim_id}/tracking")
async def get_claim_tracking(
    claim_id:  str,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    """Customer-facing tracking endpoint – simplified status view."""
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT claim_number, status, loss_date, description, updated_at FROM claims WHERE id=$1 AND tenant_id=$2",
            uuid.UUID(claim_id), uuid.UUID(tenant_id),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Claim not found")
    claim = row_to_dict(row)
    status_labels = {
        "registered":           "Zgłoszono",
        "in_review":            "W trakcie weryfikacji",
        "documents_required":   "Oczekiwanie na dokumenty",
        "accepted":             "Zaakceptowano",
        "rejected":             "Odrzucono",
        "paid":                 "Wypłacono",
        "closed":               "Zamknięto",
    }
    claim["status_label"] = status_labels.get(claim["status"], claim["status"])
    return claim


# ─── Mass Events ──────────────────────────────────────────────────────────────

@app.post("/api/v1/mass-events", status_code=201)
async def create_mass_event(
    body:      MassEventCreate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """INSERT INTO mass_events (tenant_id, name, event_type, event_date, region, description)
               VALUES ($1,$2,$3,$4,$5,$6) RETURNING *""",
            uuid.UUID(tenant_id), body.name, body.event_type,
            body.event_date, body.region, body.description,
        )
    return row_to_dict(row)


@app.get("/api/v1/mass-events")
async def list_mass_events(
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM mass_events WHERE tenant_id=$1 AND is_active=true ORDER BY event_date DESC",
            uuid.UUID(tenant_id),
        )
    return [row_to_dict(r) for r in rows]


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8004, reload=True)

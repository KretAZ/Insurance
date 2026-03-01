"""
Policy Service
Zarządzanie wnioskami, polisami, prowizjami i billingiem.
"""
import os, uuid, json
from contextlib import asynccontextmanager
from datetime import datetime, date
from typing import Any, Optional
from decimal import Decimal

import asyncpg
import aio_pika
from fastapi import FastAPI, HTTPException, Header, Query, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_DSN   = (
    f"postgresql://{os.getenv('POSTGRES_USER','insurance_user')}:"
    f"{os.getenv('POSTGRES_PASSWORD','insurance_pass')}@"
    f"{os.getenv('POSTGRES_HOST','postgres')}:5432/"
    f"{os.getenv('POSTGRES_DB','policy_service')}"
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
        await amqp_channel.declare_exchange("policy_events", aio_pika.ExchangeType.TOPIC, durable=True)
    except Exception as e:
        print(f"AMQP unavailable (non-fatal): {e}")
    yield
    await pool.close()
    if amqp_conn:
        await amqp_conn.close()


app = FastAPI(
    title="Policy Service",
    version="1.0.0",
    description="Policy lifecycle management – applications, policies, billing",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


async def init_db():
    async with pool.acquire() as conn:
        await conn.execute("""
        CREATE TABLE IF NOT EXISTS policies (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            policy_number   VARCHAR(50) NOT NULL UNIQUE,
            product_code    VARCHAR(50) NOT NULL,
            product_name    VARCHAR(200) NOT NULL,
            status          VARCHAR(30) NOT NULL DEFAULT 'quote',
            channel         VARCHAR(50),
            agent_id        UUID,
            customer_id     UUID,
            group_id        UUID,
            insured_data    JSONB NOT NULL DEFAULT '{}',
            covers          JSONB NOT NULL DEFAULT '[]',
            start_date      DATE,
            end_date        DATE,
            sum_insured     NUMERIC(15,2),
            gross_premium   NUMERIC(10,2),
            net_premium     NUMERIC(10,2),
            tax_amount      NUMERIC(10,2),
            payment_freq    VARCHAR(20) NOT NULL DEFAULT 'annual',
            installment     NUMERIC(10,2),
            tariff_id       VARCHAR(100),
            special_conditions TEXT,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS policy_endorsements (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            policy_id       UUID NOT NULL REFERENCES policies(id),
            endorsement_no  VARCHAR(50) NOT NULL,
            type            VARCHAR(50) NOT NULL,
            effective_date  DATE NOT NULL,
            description     TEXT,
            premium_delta   NUMERIC(10,2),
            data_changes    JSONB NOT NULL DEFAULT '{}',
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_by      VARCHAR(200)
        );

        CREATE TABLE IF NOT EXISTS commissions (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            policy_id       UUID NOT NULL REFERENCES policies(id),
            agent_id        UUID NOT NULL,
            commission_type VARCHAR(50) NOT NULL DEFAULT 'acquisition',
            rate            NUMERIC(6,4),
            amount          NUMERIC(10,2) NOT NULL,
            status          VARCHAR(20) NOT NULL DEFAULT 'pending',
            payment_date    DATE,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS payment_schedule (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            policy_id       UUID NOT NULL REFERENCES policies(id),
            installment_no  INTEGER NOT NULL,
            due_date        DATE NOT NULL,
            amount          NUMERIC(10,2) NOT NULL,
            status          VARCHAR(20) NOT NULL DEFAULT 'pending',
            paid_at         TIMESTAMPTZ,
            payment_method  VARCHAR(50),
            transaction_ref VARCHAR(100)
        );

        CREATE INDEX IF NOT EXISTS idx_policies_tenant    ON policies(tenant_id);
        CREATE INDEX IF NOT EXISTS idx_policies_customer  ON policies(customer_id);
        CREATE INDEX IF NOT EXISTS idx_policies_agent     ON policies(agent_id);
        CREATE INDEX IF NOT EXISTS idx_policies_status    ON policies(status);
        CREATE INDEX IF NOT EXISTS idx_policies_product   ON policies(product_code);
        """)


# ─── Schemas ──────────────────────────────────────────────────────────────────

class PolicyCreate(BaseModel):
    product_code:   str
    product_name:   str
    channel:        str = "direct"
    agent_id:       Optional[str] = None
    customer_id:    Optional[str] = None
    group_id:       Optional[str] = None
    insured_data:   dict[str, Any] = {}
    covers:         list[dict]     = []
    start_date:     date
    end_date:       date
    sum_insured:    float
    gross_premium:  float
    net_premium:    float
    tax_amount:     float
    payment_freq:   str = "annual"
    installment:    float
    tariff_id:      Optional[str] = None
    special_conditions: Optional[str] = None


class PolicyUpdate(BaseModel):
    insured_data:   Optional[dict] = None
    covers:         Optional[list] = None
    special_conditions: Optional[str] = None


class EndorsementCreate(BaseModel):
    type:           str
    effective_date: date
    description:    Optional[str] = None
    premium_delta:  Optional[float] = None
    data_changes:   dict[str, Any] = {}


# ─── Helpers ──────────────────────────────────────────────────────────────────

def row_to_dict(row) -> dict:
    d = dict(row)
    for k, v in d.items():
        if isinstance(v, uuid.UUID): d[k] = str(v)
        elif isinstance(v, (datetime,)): d[k] = v.isoformat()
        elif isinstance(v, date): d[k] = v.isoformat()
        elif isinstance(v, Decimal): d[k] = float(v)
    return d


def generate_policy_number() -> str:
    from random import randint
    ts = datetime.utcnow().strftime("%Y%m%d")
    return f"POL-{ts}-{randint(10000, 99999)}"


async def publish_event(event_type: str, payload: dict):
    if not amqp_channel:
        return
    try:
        exchange = await amqp_channel.get_exchange("policy_events")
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
    return {"status": "ok", "service": "policy-service"}


@app.get("/api/v1/policies")
async def list_policies(
    customer_id:  Optional[str] = None,
    agent_id:     Optional[str] = None,
    group_id:     Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    product_code: Optional[str] = None,
    page:         int = Query(1, ge=1),
    page_size:    int = Query(20, ge=1, le=100),
    tenant_id:    str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    conds  = ["tenant_id=$1"]
    params = [uuid.UUID(tenant_id)]
    idx = 2
    if customer_id:
        conds.append(f"customer_id=${idx}"); params.append(uuid.UUID(customer_id)); idx += 1
    if agent_id:
        conds.append(f"agent_id=${idx}"); params.append(uuid.UUID(agent_id)); idx += 1
    if group_id:
        conds.append(f"group_id=${idx}"); params.append(uuid.UUID(group_id)); idx += 1
    if status_filter:
        conds.append(f"status=${idx}"); params.append(status_filter); idx += 1
    if product_code:
        conds.append(f"product_code=${idx}"); params.append(product_code); idx += 1

    where  = " AND ".join(conds)
    offset = (page - 1) * page_size
    async with pool.acquire() as conn:
        total = await conn.fetchval(f"SELECT COUNT(*) FROM policies WHERE {where}", *params)
        rows  = await conn.fetch(
            f"SELECT * FROM policies WHERE {where} ORDER BY created_at DESC LIMIT ${idx} OFFSET ${idx+1}",
            *params, page_size, offset,
        )
    return {
        "items":     [row_to_dict(r) for r in rows],
        "total":     total,
        "page":      page,
        "page_size": page_size,
        "pages":     (total + page_size - 1) // page_size,
    }


@app.post("/api/v1/policies", status_code=status.HTTP_201_CREATED)
async def create_policy(
    body:      PolicyCreate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    policy_number = generate_policy_number()
    tid = uuid.UUID(tenant_id)
    async with pool.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                """INSERT INTO policies
                   (tenant_id, policy_number, product_code, product_name, channel,
                    agent_id, customer_id, group_id, insured_data, covers,
                    start_date, end_date, sum_insured, gross_premium, net_premium,
                    tax_amount, payment_freq, installment, tariff_id, special_conditions)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
                   RETURNING *""",
                tid, policy_number, body.product_code, body.product_name, body.channel,
                uuid.UUID(body.agent_id) if body.agent_id else None,
                uuid.UUID(body.customer_id) if body.customer_id else None,
                uuid.UUID(body.group_id) if body.group_id else None,
                json.dumps(body.insured_data), json.dumps(body.covers),
                body.start_date, body.end_date, body.sum_insured,
                body.gross_premium, body.net_premium, body.tax_amount,
                body.payment_freq, body.installment, body.tariff_id, body.special_conditions,
            )
            # Create payment schedule
            if body.payment_freq != "annual":
                freq_count = {"monthly": 12, "quarterly": 4, "semi_annual": 2}.get(body.payment_freq, 1)
                from dateutil.relativedelta import relativedelta
                for i in range(freq_count):
                    delta = {"monthly": relativedelta(months=i), "quarterly": relativedelta(months=i*3), "semi_annual": relativedelta(months=i*6)}.get(body.payment_freq)
                    due = body.start_date + delta if delta else body.start_date
                    await conn.execute(
                        """INSERT INTO payment_schedule (policy_id, installment_no, due_date, amount)
                           VALUES ($1, $2, $3, $4)""",
                        row["id"], i + 1, due, body.installment,
                    )

    policy = row_to_dict(row)
    await publish_event("policy.created", policy)
    return policy


@app.get("/api/v1/policies/{policy_id}")
async def get_policy(
    policy_id: str,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT * FROM policies WHERE id=$1 AND tenant_id=$2",
            uuid.UUID(policy_id), uuid.UUID(tenant_id),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Policy not found")
        endorsements = await conn.fetch(
            "SELECT * FROM policy_endorsements WHERE policy_id=$1 ORDER BY created_at DESC",
            uuid.UUID(policy_id),
        )
        schedule = await conn.fetch(
            "SELECT * FROM payment_schedule WHERE policy_id=$1 ORDER BY installment_no",
            uuid.UUID(policy_id),
        )
    policy = row_to_dict(row)
    policy["endorsements"] = [row_to_dict(e) for e in endorsements]
    policy["payment_schedule"] = [row_to_dict(s) for s in schedule]
    return policy


@app.post("/api/v1/policies/{policy_id}/bind")
async def bind_policy(
    policy_id: str,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    """Convert quote to active policy."""
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """UPDATE policies SET status='active', updated_at=NOW()
               WHERE id=$1 AND tenant_id=$2 AND status='quote' RETURNING *""",
            uuid.UUID(policy_id), uuid.UUID(tenant_id),
        )
    if not row:
        raise HTTPException(status_code=400, detail="Policy not found or not in quote status")
    policy = row_to_dict(row)
    await publish_event("policy.bound", policy)
    return policy


@app.post("/api/v1/policies/{policy_id}/cancel")
async def cancel_policy(
    policy_id: str,
    reason:    str = Query(...),
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """UPDATE policies SET status='cancelled', updated_at=NOW()
               WHERE id=$1 AND tenant_id=$2 RETURNING *""",
            uuid.UUID(policy_id), uuid.UUID(tenant_id),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Policy not found")
    policy = row_to_dict(row)
    await publish_event("policy.cancelled", {**policy, "reason": reason})
    return policy


@app.post("/api/v1/policies/{policy_id}/endorsements", status_code=201)
async def add_endorsement(
    policy_id: str,
    body:      EndorsementCreate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:   str = Header(alias="x-user-id",   default="system"),
):
    pid = uuid.UUID(policy_id)
    async with pool.acquire() as conn:
        policy = await conn.fetchrow(
            "SELECT id FROM policies WHERE id=$1 AND tenant_id=$2", pid, uuid.UUID(tenant_id)
        )
        if not policy:
            raise HTTPException(status_code=404, detail="Policy not found")
        count = await conn.fetchval("SELECT COUNT(*) FROM policy_endorsements WHERE policy_id=$1", pid)
        endo_no = f"END-{policy_id[:8]}-{count+1:03d}"
        row = await conn.fetchrow(
            """INSERT INTO policy_endorsements
               (policy_id, endorsement_no, type, effective_date, description,
                premium_delta, data_changes, created_by)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *""",
            pid, endo_no, body.type, body.effective_date,
            body.description, body.premium_delta,
            json.dumps(body.data_changes), user_id,
        )
    return row_to_dict(row)


@app.get("/api/v1/policies/{policy_id}/documents")
async def get_policy_documents(policy_id: str):
    """Generate document links for a policy (policy certificate, OWU, schedule)."""
    return {
        "policy_id": policy_id,
        "documents": [
            {"type": "policy_certificate", "name": "Polisa ubezpieczeniowa", "url": f"/api/v1/policies/{policy_id}/pdf/certificate"},
            {"type": "owu",                "name": "Ogólne Warunki Ubezpieczenia", "url": f"/api/v1/policies/{policy_id}/pdf/owu"},
            {"type": "schedule",           "name": "Harmonogram płatności", "url": f"/api/v1/policies/{policy_id}/pdf/schedule"},
        ],
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8003, reload=True)

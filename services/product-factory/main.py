"""
Product Factory Service
Centralny rejestr produktów ubezpieczeniowych – source of truth dla całej platformy.
Umożliwia definiowanie, wersjonowanie i zarządzanie produktami bez kodowania.
"""
import os, uuid, json
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Optional
from enum import Enum

import asyncpg
import aio_pika
from fastapi import FastAPI, HTTPException, Query, Header, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_DSN  = (
    f"postgresql://{os.getenv('POSTGRES_USER','insurance_user')}:"
    f"{os.getenv('POSTGRES_PASSWORD','insurance_pass')}@"
    f"{os.getenv('POSTGRES_HOST','postgres')}:5432/"
    f"{os.getenv('POSTGRES_DB','product_factory')}"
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
        await amqp_channel.declare_exchange("product_events", aio_pika.ExchangeType.TOPIC, durable=True)
    except Exception as e:
        print(f"AMQP connection failed (non-fatal): {e}")
    yield
    await pool.close()
    if amqp_conn:
        await amqp_conn.close()


app = FastAPI(
    title="Product Factory",
    version="1.0.0",
    description="Central product configuration service – no-code product management",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ─── DB Init ──────────────────────────────────────────────────────────────────

async def init_db():
    async with pool.acquire() as conn:
        await conn.execute("""
        CREATE TABLE IF NOT EXISTS products (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            code            VARCHAR(50) NOT NULL,
            name            VARCHAR(200) NOT NULL,
            product_line    VARCHAR(50) NOT NULL,
            status          VARCHAR(20) NOT NULL DEFAULT 'draft',
            version         INTEGER NOT NULL DEFAULT 1,
            parent_id       UUID REFERENCES products(id),
            description     TEXT,
            cover_details   JSONB NOT NULL DEFAULT '{}',
            attributes      JSONB NOT NULL DEFAULT '{}',
            owu_version     VARCHAR(50),
            owu_url         TEXT,
            sales_channels  TEXT[] NOT NULL DEFAULT '{}',
            min_age         INTEGER,
            max_age         INTEGER,
            min_sum         NUMERIC(15,2),
            max_sum         NUMERIC(15,2),
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_by      VARCHAR(200),
            UNIQUE(tenant_id, code, version)
        );

        CREATE TABLE IF NOT EXISTS product_covers (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            code            VARCHAR(50) NOT NULL,
            name            VARCHAR(200) NOT NULL,
            is_mandatory    BOOLEAN NOT NULL DEFAULT false,
            default_sum     NUMERIC(15,2),
            min_sum         NUMERIC(15,2),
            max_sum         NUMERIC(15,2),
            description     TEXT,
            exclusions      TEXT,
            sort_order      INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS product_documents (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            doc_type        VARCHAR(50) NOT NULL,
            name            VARCHAR(200) NOT NULL,
            url             TEXT NOT NULL,
            version         VARCHAR(50),
            valid_from      DATE,
            valid_to        DATE,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_products_tenant  ON products(tenant_id);
        CREATE INDEX IF NOT EXISTS idx_products_status  ON products(status);
        CREATE INDEX IF NOT EXISTS idx_products_line    ON products(product_line);
        """)


# ─── Schemas ──────────────────────────────────────────────────────────────────

class ProductLine(str, Enum):
    property  = "property"
    life      = "life"
    health    = "health"
    auto      = "auto"
    liability = "liability"
    travel    = "travel"
    group     = "group"


class ProductStatus(str, Enum):
    draft      = "draft"
    active     = "active"
    deprecated = "deprecated"
    withdrawn  = "withdrawn"


class CoverCreate(BaseModel):
    code:         str
    name:         str
    is_mandatory: bool  = False
    default_sum:  Optional[float] = None
    min_sum:      Optional[float] = None
    max_sum:      Optional[float] = None
    description:  Optional[str]   = None
    exclusions:   Optional[str]   = None
    sort_order:   int = 0


class ProductCreate(BaseModel):
    code:          str              = Field(..., min_length=2, max_length=50)
    name:          str              = Field(..., min_length=2, max_length=200)
    product_line:  ProductLine
    description:   Optional[str]   = None
    cover_details: dict[str, Any]  = {}
    attributes:    dict[str, Any]  = {}
    owu_version:   Optional[str]   = None
    owu_url:       Optional[str]   = None
    sales_channels: list[str]      = []
    min_age:       Optional[int]   = None
    max_age:       Optional[int]   = None
    min_sum:       Optional[float] = None
    max_sum:       Optional[float] = None
    covers:        list[CoverCreate] = []


class ProductUpdate(BaseModel):
    name:          Optional[str]             = None
    description:   Optional[str]            = None
    cover_details: Optional[dict[str, Any]] = None
    attributes:    Optional[dict[str, Any]] = None
    owu_version:   Optional[str]            = None
    owu_url:       Optional[str]            = None
    sales_channels: Optional[list[str]]     = None
    min_age:       Optional[int]            = None
    max_age:       Optional[int]            = None
    min_sum:       Optional[float]          = None
    max_sum:       Optional[float]          = None


# ─── Helpers ──────────────────────────────────────────────────────────────────

def row_to_dict(row: asyncpg.Record) -> dict:
    d = dict(row)
    for k, v in d.items():
        if isinstance(v, uuid.UUID):
            d[k] = str(v)
        elif isinstance(v, datetime):
            d[k] = v.isoformat()
    return d


async def publish_event(event_type: str, payload: dict):
    if not amqp_channel:
        return
    try:
        exchange = await amqp_channel.get_exchange("product_events")
        await exchange.publish(
            aio_pika.Message(
                body=json.dumps({
                    "event_id":   str(uuid.uuid4()),
                    "event_type": event_type,
                    "payload":    payload,
                    "occurred_at": datetime.utcnow().isoformat(),
                }).encode(),
                content_type="application/json",
            ),
            routing_key=event_type,
        )
    except Exception as e:
        print(f"Failed to publish event {event_type}: {e}")


def get_tenant(x_tenant_id: str = Header(default="00000000-0000-0000-0000-000000000001")) -> str:
    return x_tenant_id


# ─── Endpoints ────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "service": "product-factory"}


@app.get("/api/v1/products")
async def list_products(
    product_line: Optional[str] = None,
    status:       Optional[str] = None,
    page:         int = Query(1, ge=1),
    page_size:    int = Query(20, ge=1, le=100),
    tenant_id:    str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    offset = (page - 1) * page_size
    conditions = ["tenant_id = $1"]
    params: list = [uuid.UUID(tenant_id)]
    idx = 2
    if product_line:
        conditions.append(f"product_line = ${idx}"); params.append(product_line); idx += 1
    if status:
        conditions.append(f"status = ${idx}"); params.append(status); idx += 1

    where = " AND ".join(conditions)
    async with pool.acquire() as conn:
        total = await conn.fetchval(f"SELECT COUNT(*) FROM products WHERE {where}", *params)
        rows  = await conn.fetch(
            f"SELECT * FROM products WHERE {where} ORDER BY created_at DESC LIMIT ${idx} OFFSET ${idx+1}",
            *params, page_size, offset,
        )
    return {
        "items":     [row_to_dict(r) for r in rows],
        "total":     total,
        "page":      page,
        "page_size": page_size,
        "pages":     (total + page_size - 1) // page_size,
    }


@app.post("/api/v1/products", status_code=status.HTTP_201_CREATED)
async def create_product(
    body:      ProductCreate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:   str = Header(alias="x-user-id",   default="system"),
):
    tid = uuid.UUID(tenant_id)
    async with pool.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                """INSERT INTO products
                   (tenant_id, code, name, product_line, description,
                    cover_details, attributes, owu_version, owu_url,
                    sales_channels, min_age, max_age, min_sum, max_sum, created_by)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
                   RETURNING *""",
                tid, body.code, body.name, body.product_line.value,
                body.description, json.dumps(body.cover_details),
                json.dumps(body.attributes), body.owu_version, body.owu_url,
                body.sales_channels, body.min_age, body.max_age,
                body.min_sum, body.max_sum, user_id,
            )
            product_id = row["id"]
            for cover in body.covers:
                await conn.execute(
                    """INSERT INTO product_covers
                       (product_id, code, name, is_mandatory, default_sum,
                        min_sum, max_sum, description, exclusions, sort_order)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)""",
                    product_id, cover.code, cover.name, cover.is_mandatory,
                    cover.default_sum, cover.min_sum, cover.max_sum,
                    cover.description, cover.exclusions, cover.sort_order,
                )
    product = row_to_dict(row)
    await publish_event("product.created", product)
    return product


@app.get("/api/v1/products/{product_id}")
async def get_product(
    product_id: str,
    tenant_id:  str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT * FROM products WHERE id=$1 AND tenant_id=$2",
            uuid.UUID(product_id), uuid.UUID(tenant_id),
        )
        if not row:
            raise HTTPException(status_code=404, detail="Product not found")
        covers = await conn.fetch(
            "SELECT * FROM product_covers WHERE product_id=$1 ORDER BY sort_order",
            uuid.UUID(product_id),
        )
        docs = await conn.fetch(
            "SELECT * FROM product_documents WHERE product_id=$1 ORDER BY created_at DESC",
            uuid.UUID(product_id),
        )
    product = row_to_dict(row)
    product["covers"]    = [row_to_dict(c) for c in covers]
    product["documents"] = [row_to_dict(d) for d in docs]
    return product


@app.put("/api/v1/products/{product_id}")
async def update_product(
    product_id: str,
    body:       ProductUpdate,
    tenant_id:  str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:    str = Header(alias="x-user-id",   default="system"),
):
    updates, params = [], [uuid.UUID(tenant_id), uuid.UUID(product_id)]
    idx = 3
    field_map = {
        "name": body.name, "description": body.description,
        "owu_version": body.owu_version, "owu_url": body.owu_url,
        "min_age": body.min_age, "max_age": body.max_age,
        "min_sum": body.min_sum, "max_sum": body.max_sum,
    }
    for field, val in field_map.items():
        if val is not None:
            updates.append(f"{field} = ${idx}"); params.append(val); idx += 1
    if body.cover_details is not None:
        updates.append(f"cover_details = ${idx}"); params.append(json.dumps(body.cover_details)); idx += 1
    if body.attributes is not None:
        updates.append(f"attributes = ${idx}"); params.append(json.dumps(body.attributes)); idx += 1
    if body.sales_channels is not None:
        updates.append(f"sales_channels = ${idx}"); params.append(body.sales_channels); idx += 1
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    updates.append("updated_at = NOW()")
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            f"UPDATE products SET {', '.join(updates)} WHERE tenant_id=$1 AND id=$2 RETURNING *",
            *params,
        )
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    product = row_to_dict(row)
    await publish_event("product.updated", product)
    return product


@app.post("/api/v1/products/{product_id}/activate")
async def activate_product(
    product_id: str,
    tenant_id:  str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "UPDATE products SET status='active', updated_at=NOW() WHERE id=$1 AND tenant_id=$2 RETURNING *",
            uuid.UUID(product_id), uuid.UUID(tenant_id),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    product = row_to_dict(row)
    await publish_event("product.activated", product)
    return product


@app.post("/api/v1/products/{product_id}/withdraw")
async def withdraw_product(
    product_id: str,
    tenant_id:  str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "UPDATE products SET status='withdrawn', updated_at=NOW() WHERE id=$1 AND tenant_id=$2 RETURNING *",
            uuid.UUID(product_id), uuid.UUID(tenant_id),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    product = row_to_dict(row)
    await publish_event("product.withdrawn", product)
    return product


@app.post("/api/v1/products/{product_id}/clone")
async def clone_product(
    product_id: str,
    new_code:   str = Query(...),
    tenant_id:  str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:    str = Header(alias="x-user-id",   default="system"),
):
    """Create a new draft version by cloning an existing product."""
    tid = uuid.UUID(tenant_id)
    pid = uuid.UUID(product_id)
    async with pool.acquire() as conn:
        original = await conn.fetchrow("SELECT * FROM products WHERE id=$1 AND tenant_id=$2", pid, tid)
        if not original:
            raise HTTPException(status_code=404, detail="Product not found")
        new_version = (original["version"] or 1) + 1
        new_row = await conn.fetchrow(
            """INSERT INTO products
               (tenant_id, code, name, product_line, description, cover_details,
                attributes, owu_version, owu_url, sales_channels, min_age, max_age,
                min_sum, max_sum, parent_id, version, created_by)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
               RETURNING *""",
            tid, new_code, original["name"], original["product_line"],
            original["description"], original["cover_details"], original["attributes"],
            original["owu_version"], original["owu_url"], original["sales_channels"],
            original["min_age"], original["max_age"], original["min_sum"], original["max_sum"],
            pid, new_version, user_id,
        )
        # Clone covers
        covers = await conn.fetch("SELECT * FROM product_covers WHERE product_id=$1", pid)
        for cover in covers:
            await conn.execute(
                """INSERT INTO product_covers
                   (product_id, code, name, is_mandatory, default_sum, min_sum, max_sum,
                    description, exclusions, sort_order)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)""",
                new_row["id"], cover["code"], cover["name"], cover["is_mandatory"],
                cover["default_sum"], cover["min_sum"], cover["max_sum"],
                cover["description"], cover["exclusions"], cover["sort_order"],
            )
    return row_to_dict(new_row)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8001, reload=True)

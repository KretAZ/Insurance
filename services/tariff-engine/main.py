"""
Tariff Engine Service
Silnik taryfikacyjny – definiowanie tabel taryfowych, algorytmów i stawek.
Umożliwia zmianę stawek w ciągu minut bez angażowania IT.
"""
import os, uuid, json
from contextlib import asynccontextmanager
from datetime import datetime, date
from typing import Any, Optional
from decimal import Decimal

import asyncpg
import redis.asyncio as aioredis
from fastapi import FastAPI, HTTPException, Header, Query, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_DSN    = (
    f"postgresql://{os.getenv('POSTGRES_USER','insurance_user')}:"
    f"{os.getenv('POSTGRES_PASSWORD','insurance_pass')}@"
    f"{os.getenv('POSTGRES_HOST','postgres')}:5432/"
    f"{os.getenv('POSTGRES_DB','tariff_engine')}"
)
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379")

pool:   asyncpg.Pool | None     = None
rcache: aioredis.Redis | None   = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global pool, rcache
    pool   = await asyncpg.create_pool(DB_DSN, min_size=2, max_size=10)
    rcache = aioredis.from_url(REDIS_URL, decode_responses=True)
    await init_db()
    yield
    await pool.close()
    await rcache.close()


app = FastAPI(
    title="Tariff Engine",
    version="1.0.0",
    description="Pricing & tariff management service",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ─── DB Init ──────────────────────────────────────────────────────────────────

async def init_db():
    async with pool.acquire() as conn:
        await conn.execute("""
        CREATE TABLE IF NOT EXISTS tariffs (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            product_code    VARCHAR(50) NOT NULL,
            name            VARCHAR(200) NOT NULL,
            version         INTEGER NOT NULL DEFAULT 1,
            is_active       BOOLEAN NOT NULL DEFAULT false,
            valid_from      DATE NOT NULL,
            valid_to        DATE,
            algorithm       VARCHAR(50) NOT NULL DEFAULT 'table',
            base_rate       NUMERIC(10,6),
            rate_table      JSONB NOT NULL DEFAULT '[]',
            modifiers        JSONB NOT NULL DEFAULT '[]',
            formula         TEXT,
            notes           TEXT,
            created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_by      VARCHAR(200),
            UNIQUE(tenant_id, product_code, version)
        );

        CREATE TABLE IF NOT EXISTS rate_factors (
            id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tariff_id       UUID NOT NULL REFERENCES tariffs(id) ON DELETE CASCADE,
            factor_name     VARCHAR(100) NOT NULL,
            factor_type     VARCHAR(50) NOT NULL,
            lookup_table     JSONB NOT NULL DEFAULT '{}',
            description     TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_tariffs_tenant   ON tariffs(tenant_id);
        CREATE INDEX IF NOT EXISTS idx_tariffs_product  ON tariffs(product_code);
        CREATE INDEX IF NOT EXISTS idx_tariffs_active   ON tariffs(is_active);
        """)


# ─── Schemas ──────────────────────────────────────────────────────────────────

class TariffCreate(BaseModel):
    product_code: str
    name:         str
    valid_from:   date
    valid_to:     Optional[date] = None
    algorithm:    str = "table"       # table | formula | external
    base_rate:    Optional[float] = None
    rate_table:   list[dict] = []     # [{from, to, rate}]
    modifiers:     list[dict] = []    # [{factor, operator, value}]
    formula:      Optional[str] = None
    notes:        Optional[str] = None


class TariffUpdate(BaseModel):
    name:       Optional[str]        = None
    valid_from: Optional[date]       = None
    valid_to:   Optional[date]       = None
    base_rate:  Optional[float]      = None
    rate_table: Optional[list[dict]] = None
    modifiers:   Optional[list[dict]] = None
    formula:    Optional[str]        = None
    notes:      Optional[str]        = None


class QuoteRequest(BaseModel):
    product_code:  str
    sum_insured:   float
    insured_age:   Optional[int]   = None
    risk_factors:  dict[str, Any]  = {}
    payment_freq:  str = "annual"
    cover_codes:   list[str] = []


class QuoteResponse(BaseModel):
    product_code:  str
    tariff_id:     str
    tariff_version: int
    gross_premium:  float
    net_premium:    float
    tax_amount:     float
    tax_rate:       float = 0.0
    payment_freq:   str
    installment:    float
    calculation_details: dict[str, Any]


# ─── Tariff Calculation Engine ────────────────────────────────────────────────

def apply_age_factor(age: int, age_table: list[dict]) -> float:
    for entry in sorted(age_table, key=lambda x: x.get("from_age", 0)):
        if entry.get("from_age", 0) <= age <= entry.get("to_age", 999):
            return float(entry.get("factor", 1.0))
    return 1.0


def calculate_premium(
    base_rate: float,
    sum_insured: float,
    modifiers: list[dict],
    risk_factors: dict,
    rate_table: list[dict],
    insured_age: Optional[int],
) -> dict:
    details = {"base_rate": base_rate, "sum_insured": sum_insured}
    premium = sum_insured * base_rate / 1000  # rate per 1000

    # Apply table-based rates
    if rate_table and sum_insured:
        for band in sorted(rate_table, key=lambda x: x.get("from", 0)):
            if band.get("from", 0) <= sum_insured <= band.get("to", float("inf")):
                rate = float(band.get("rate", base_rate or 1.0))
                premium = sum_insured * rate / 1000
                details["band_rate"] = rate
                break

    # Age factor
    if insured_age:
        age_table = next((m.get("values", []) for m in modifiers if m.get("type") == "age_table"), [])
        age_factor = apply_age_factor(insured_age, age_table)
        premium *= age_factor
        details["age_factor"] = age_factor

    # Risk factor multipliers
    for mod in modifiers:
        if mod.get("type") == "risk_multiplier":
            factor_name = mod.get("factor")
            if factor_name in risk_factors:
                factor_val = float(risk_factors[factor_name])
                lookup = mod.get("values", {})
                multiplier = float(lookup.get(str(factor_val), 1.0))
                premium *= multiplier
                details[f"risk_{factor_name}"] = multiplier

    details["gross_premium"] = round(premium, 2)
    return details


# ─── Routes ───────────────────────────────────────────────────────────────────

def row_to_dict(row: asyncpg.Record) -> dict:
    d = dict(row)
    for k, v in d.items():
        if isinstance(v, uuid.UUID):    d[k] = str(v)
        elif isinstance(v, datetime):   d[k] = v.isoformat()
        elif isinstance(v, date):       d[k] = v.isoformat()
        elif isinstance(v, Decimal):    d[k] = float(v)
    return d


@app.get("/health")
async def health():
    return {"status": "ok", "service": "tariff-engine"}


@app.get("/api/v1/tariffs")
async def list_tariffs(
    product_code: Optional[str] = None,
    active_only:  bool = False,
    tenant_id:    str  = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    conds  = ["tenant_id=$1"]
    params: list = [uuid.UUID(tenant_id)]
    idx = 2
    if product_code:
        conds.append(f"product_code=${idx}"); params.append(product_code); idx += 1
    if active_only:
        conds.append("is_active=true")
    where = " AND ".join(conds)
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"SELECT * FROM tariffs WHERE {where} ORDER BY product_code, version DESC",
            *params,
        )
    return [row_to_dict(r) for r in rows]


@app.post("/api/v1/tariffs", status_code=status.HTTP_201_CREATED)
async def create_tariff(
    body:      TariffCreate,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
    user_id:   str = Header(alias="x-user-id",   default="system"),
):
    tid = uuid.UUID(tenant_id)
    async with pool.acquire() as conn:
        # Auto-version
        latest = await conn.fetchval(
            "SELECT MAX(version) FROM tariffs WHERE tenant_id=$1 AND product_code=$2",
            tid, body.product_code,
        )
        version = (latest or 0) + 1
        row = await conn.fetchrow(
            """INSERT INTO tariffs
               (tenant_id, product_code, name, version, valid_from, valid_to,
                algorithm, base_rate, rate_table, modifiers, formula, notes, created_by)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
               RETURNING *""",
            tid, body.product_code, body.name, version,
            body.valid_from, body.valid_to, body.algorithm,
            body.base_rate, json.dumps(body.rate_table),
            json.dumps(body.modifiers), body.formula, body.notes, user_id,
        )
    return row_to_dict(row)


@app.put("/api/v1/tariffs/{tariff_id}/activate")
async def activate_tariff(
    tariff_id: str,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    """Activate a tariff version (deactivates others for same product)."""
    tid = uuid.UUID(tenant_id)
    async with pool.acquire() as conn:
        async with conn.transaction():
            tariff = await conn.fetchrow(
                "SELECT * FROM tariffs WHERE id=$1 AND tenant_id=$2",
                uuid.UUID(tariff_id), tid,
            )
            if not tariff:
                raise HTTPException(status_code=404, detail="Tariff not found")
            # Deactivate current active
            await conn.execute(
                "UPDATE tariffs SET is_active=false WHERE tenant_id=$1 AND product_code=$2",
                tid, tariff["product_code"],
            )
            # Activate requested
            row = await conn.fetchrow(
                "UPDATE tariffs SET is_active=true, updated_at=NOW() WHERE id=$1 RETURNING *",
                uuid.UUID(tariff_id),
            )
    # Invalidate cache
    cache_key = f"tariff:{tenant_id}:{tariff['product_code']}"
    await rcache.delete(cache_key)
    return row_to_dict(row)


@app.post("/api/v1/tariffs/calculate", response_model=QuoteResponse)
async def calculate_premium_endpoint(
    body:      QuoteRequest,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    """Calculate premium for given risk parameters. Results cached in Redis."""
    cache_key = f"calc:{tenant_id}:{body.product_code}:{body.sum_insured}:{body.insured_age}"
    cached = await rcache.get(cache_key)
    if cached:
        return json.loads(cached)

    async with pool.acquire() as conn:
        tariff = await conn.fetchrow(
            """SELECT * FROM tariffs
               WHERE tenant_id=$1 AND product_code=$2 AND is_active=true
               ORDER BY version DESC LIMIT 1""",
            uuid.UUID(tenant_id), body.product_code,
        )
    if not tariff:
        raise HTTPException(status_code=404, detail=f"No active tariff for product {body.product_code!r}")

    details = calculate_premium(
        base_rate    = float(tariff["base_rate"] or 1.0),
        sum_insured  = body.sum_insured,
        modifiers     = tariff["modifiers"] or [],
        risk_factors = body.risk_factors,
        rate_table   = tariff["rate_table"] or [],
        insured_age  = body.insured_age,
    )

    gross = details["gross_premium"]
    tax_rate  = 0.08  # 8% insurance tax (example)
    tax       = round(gross * tax_rate, 2)
    net       = round(gross - tax, 2)
    freq_div  = {"monthly": 12, "quarterly": 4, "semi_annual": 2, "annual": 1}
    installment = round(gross / freq_div.get(body.payment_freq, 1), 2)

    result = QuoteResponse(
        product_code    = body.product_code,
        tariff_id       = str(tariff["id"]),
        tariff_version  = tariff["version"],
        gross_premium   = gross,
        net_premium     = net,
        tax_amount      = tax,
        tax_rate        = tax_rate,
        payment_freq    = body.payment_freq,
        installment     = installment,
        calculation_details = details,
    )
    await rcache.setex(cache_key, 300, result.model_dump_json())  # 5-min cache
    return result


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8002, reload=True)

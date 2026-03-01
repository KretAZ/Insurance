"""
Notification Service
Obsługa komunikacji wychodzącej – email, SMS, push.
Konsumuje zdarzenia z RabbitMQ i wysyła powiadomienia.
"""
import os, uuid, json, asyncio
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Optional
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
import smtplib

import asyncpg
import aio_pika
from fastapi import FastAPI, Header, Query, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr

DB_DSN   = (
    f"postgresql://{os.getenv('POSTGRES_USER','insurance_user')}:"
    f"{os.getenv('POSTGRES_PASSWORD','insurance_pass')}@"
    f"{os.getenv('POSTGRES_HOST','postgres')}:5432/"
    f"{os.getenv('POSTGRES_DB','notification_service')}"
)
AMQP_URL   = os.getenv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/")
SMTP_HOST  = os.getenv("SMTP_HOST", "mailhog")
SMTP_PORT  = int(os.getenv("SMTP_PORT", "1025"))
EMAIL_FROM = os.getenv("EMAIL_FROM", "noreply@insurance.local")

pool: asyncpg.Pool | None = None
amqp_conn = None


TEMPLATES = {
    "policy.bound": {
        "subject": "Twoja polisa ubezpieczeniowa {policy_number} jest aktywna",
        "body": """
        <h2>Gratulacje!</h2>
        <p>Twoja polisa <strong>{policy_number}</strong> została wystawiona i jest aktywna.</p>
        <p>Produkt: {product_name}</p>
        <p>Okres ubezpieczenia: {start_date} – {end_date}</p>
        <p>Składka roczna: {gross_premium} PLN</p>
        <p>Dokumenty polisowe znajdziesz w swoim portalu klienta.</p>
        """,
    },
    "claim.registered": {
        "subject": "Szkoda {claim_number} została zarejestrowana",
        "body": """
        <h2>Potwierdzenie rejestracji szkody</h2>
        <p>Numer szkody: <strong>{claim_number}</strong></p>
        <p>Status: W trakcie weryfikacji</p>
        <p>Skontaktujemy się z Tobą w ciągu 48 godzin roboczych.</p>
        <p>Status szkody możesz śledzić w portalu klienta.</p>
        """,
    },
    "claim.accepted": {
        "subject": "Szkoda {claim_number} zaakceptowana – kwota {approved_amount} PLN",
        "body": """
        <h2>Szkoda zaakceptowana</h2>
        <p>Numer szkody: <strong>{claim_number}</strong></p>
        <p>Zaakceptowana kwota odszkodowania: <strong>{approved_amount} PLN</strong></p>
        <p>Wypłata zostanie zrealizowana w ciągu 14 dni roboczych.</p>
        """,
    },
    "policy.cancelled": {
        "subject": "Polisa {policy_number} została anulowana",
        "body": """
        <h2>Informacja o anulowaniu polisy</h2>
        <p>Polisa <strong>{policy_number}</strong> została anulowana.</p>
        <p>W razie pytań prosimy o kontakt z naszym centrum obsługi.</p>
        """,
    },
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    global pool, amqp_conn
    pool = await asyncpg.create_pool(DB_DSN, min_size=2, max_size=5)
    await init_db()
    try:
        amqp_conn = await aio_pika.connect_robust(AMQP_URL)
        asyncio.create_task(consume_events())
    except Exception as e:
        print(f"AMQP unavailable (non-fatal): {e}")
    yield
    await pool.close()
    if amqp_conn:
        await amqp_conn.close()


app = FastAPI(
    title="Notification Service",
    version="1.0.0",
    description="Outbound communication – email, SMS, push notifications",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


async def init_db():
    async with pool.acquire() as conn:
        await conn.execute("""
        CREATE TABLE IF NOT EXISTS notifications (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id   UUID,
            recipient   VARCHAR(300) NOT NULL,
            channel     VARCHAR(20) NOT NULL DEFAULT 'email',
            event_type  VARCHAR(100) NOT NULL,
            subject     TEXT,
            body        TEXT,
            status      VARCHAR(20) NOT NULL DEFAULT 'pending',
            sent_at     TIMESTAMPTZ,
            error       TEXT,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS notification_templates (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            tenant_id   UUID NOT NULL,
            event_type  VARCHAR(100) NOT NULL,
            channel     VARCHAR(20) NOT NULL DEFAULT 'email',
            subject     TEXT,
            body        TEXT,
            is_active   BOOLEAN NOT NULL DEFAULT true,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE(tenant_id, event_type, channel)
        );
        CREATE INDEX IF NOT EXISTS idx_notif_recipient ON notifications(recipient);
        CREATE INDEX IF NOT EXISTS idx_notif_status ON notifications(status);
        """)


def send_email(to: str, subject: str, html_body: str) -> bool:
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"]    = EMAIL_FROM
        msg["To"]      = to
        msg.attach(MIMEText(html_body, "html", "utf-8"))
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.sendmail(EMAIL_FROM, [to], msg.as_string())
        return True
    except Exception as e:
        print(f"Email send failed: {e}")
        return False


async def consume_events():
    """Background task – consume domain events and send notifications."""
    if not amqp_conn:
        return
    channel = await amqp_conn.channel()
    for exchange_name in ["policy_events", "claim_events", "product_events"]:
        try:
            exchange = await channel.declare_exchange(exchange_name, aio_pika.ExchangeType.TOPIC, durable=True)
            queue    = await channel.declare_queue(f"notification_{exchange_name}", durable=True)
            await queue.bind(exchange, routing_key="#")
            await queue.consume(handle_event)
        except Exception as e:
            print(f"Could not bind to {exchange_name}: {e}")


async def handle_event(message: aio_pika.IncomingMessage):
    async with message.process():
        try:
            data       = json.loads(message.body)
            event_type = data.get("event_type", "")
            payload    = data.get("payload", {})
            await process_notification(event_type, payload)
        except Exception as e:
            print(f"Event handling error: {e}")


async def process_notification(event_type: str, payload: dict):
    template = TEMPLATES.get(event_type)
    if not template:
        return

    recipient_email = (
        payload.get("insured_data", {}).get("email") or
        payload.get("customer_email") or
        payload.get("email")
    )
    if not recipient_email:
        return

    subject = template["subject"].format(**{k: payload.get(k, "") for k in payload})
    body    = template["body"].format(**{k: payload.get(k, "") for k in payload})

    success = send_email(recipient_email, subject, body)

    async with pool.acquire() as conn:
        await conn.execute(
            """INSERT INTO notifications
               (recipient, channel, event_type, subject, body, status, sent_at)
               VALUES ($1,'email',$2,$3,$4,$5,$6)""",
            recipient_email, event_type, subject, body,
            "sent" if success else "failed",
            datetime.utcnow() if success else None,
        )


# ─── Routes ───────────────────────────────────────────────────────────────────

class NotificationRequest(BaseModel):
    recipient:  str
    channel:    str = "email"
    subject:    str
    body:       str
    tenant_id:  Optional[str] = None


@app.get("/health")
async def health():
    return {"status": "ok", "service": "notification-service"}


@app.post("/api/v1/notifications/send", status_code=status.HTTP_201_CREATED)
async def send_notification(body: NotificationRequest):
    success = False
    if body.channel == "email":
        success = send_email(body.recipient, body.subject, body.body)
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """INSERT INTO notifications (recipient, channel, event_type, subject, body, status, sent_at)
               VALUES ($1,$2,'manual',$3,$4,$5,$6) RETURNING id, status""",
            body.recipient, body.channel, body.subject, body.body,
            "sent" if success else "failed",
            datetime.utcnow() if success else None,
        )
    return {"notification_id": str(row["id"]), "status": row["status"]}


@app.get("/api/v1/notifications")
async def list_notifications(
    recipient:  Optional[str] = None,
    event_type: Optional[str] = None,
    page:       int = Query(1, ge=1),
    page_size:  int = Query(20, ge=1, le=100),
):
    conds = ["1=1"]
    params: list = []
    idx = 1
    if recipient:
        conds.append(f"recipient=${idx}"); params.append(recipient); idx += 1
    if event_type:
        conds.append(f"event_type=${idx}"); params.append(event_type); idx += 1
    where  = " AND ".join(conds)
    offset = (page - 1) * page_size
    async with pool.acquire() as conn:
        total = await conn.fetchval(f"SELECT COUNT(*) FROM notifications WHERE {where}", *params)
        rows  = await conn.fetch(
            f"SELECT * FROM notifications WHERE {where} ORDER BY created_at DESC LIMIT ${idx} OFFSET ${idx+1}",
            *params, page_size, offset,
        )
    return {
        "items":     [dict(r) for r in rows],
        "total":     total,
        "page":      page,
        "page_size": page_size,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8005, reload=True)

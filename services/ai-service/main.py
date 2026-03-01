"""
AI Service
Analiza dokumentów OWU, klasyfikacja szkód, rekomendacje produktowe,
automatyczne odpowiedzi dla klientów oraz analiza obrazów.
"""
import os, uuid, json, base64
from contextlib import asynccontextmanager
from typing import Any, Optional
import httpx
import redis.asyncio as aioredis
from fastapi import FastAPI, HTTPException, UploadFile, File, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

REDIS_URL        = os.getenv("REDIS_URL", "redis://redis:6379")
OPENAI_API_KEY   = os.getenv("OPENAI_API_KEY", "")
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")

rcache: aioredis.Redis | None = None
http_client: httpx.AsyncClient | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global rcache, http_client
    rcache      = aioredis.from_url(REDIS_URL, decode_responses=True)
    http_client = httpx.AsyncClient(timeout=60.0)
    yield
    await rcache.close()
    await http_client.aclose()


app = FastAPI(
    title="AI Service",
    version="1.0.0",
    description="AI-powered document analysis, recommendations and automation",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ─── Schemas ──────────────────────────────────────────────────────────────────

class OWUAnalysisRequest(BaseModel):
    document_url:   Optional[str] = None
    document_text:  Optional[str] = None
    query:          Optional[str] = "Podsumuj główne wyłączenia i warunki ubezpieczenia."


class ImageAnalysisRequest(BaseModel):
    image_url:      Optional[str]   = None
    image_base64:   Optional[str]   = None
    claim_type:     str
    description:    Optional[str]   = None


class RecommendationRequest(BaseModel):
    customer_profile: dict[str, Any]
    current_products: list[str] = []
    context:          str = "next_best_product"


class ChatRequest(BaseModel):
    message:         str
    session_id:      Optional[str] = None
    context:         dict[str, Any] = {}


class FraudDetectionRequest(BaseModel):
    claim_id:        str
    claim_data:      dict[str, Any]
    customer_history: dict[str, Any] = {}


# ─── AI Helpers ───────────────────────────────────────────────────────────────

async def call_claude(system: str, user: str) -> str:
    """Call Anthropic Claude API."""
    if not ANTHROPIC_API_KEY:
        return _mock_response(user)
    headers = {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }
    payload = {
        "model": "claude-sonnet-4-6",
        "max_tokens": 2048,
        "system": system,
        "messages": [{"role": "user", "content": user}],
    }
    resp = await http_client.post("https://api.anthropic.com/v1/messages", headers=headers, json=payload)
    resp.raise_for_status()
    return resp.json()["content"][0]["text"]


async def call_openai(messages: list, model: str = "gpt-4o") -> str:
    """Call OpenAI API."""
    if not OPENAI_API_KEY:
        return _mock_response(str(messages))
    headers = {"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"}
    payload = {"model": model, "messages": messages, "max_tokens": 2048}
    resp = await http_client.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload)
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]


def _mock_response(context: str) -> str:
    """Return a mock response when no AI API key is configured."""
    return (
        "[DEMO MODE – brak klucza API] "
        "W środowisku produkcyjnym ta odpowiedź zostałaby wygenerowana przez model AI. "
        f"Kontekst zapytania: {context[:100]}..."
    )


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "ai-service",
        "providers": {
            "anthropic": bool(ANTHROPIC_API_KEY),
            "openai":    bool(OPENAI_API_KEY),
        },
    }


@app.post("/api/v1/ai/owu/analyze")
async def analyze_owu(body: OWUAnalysisRequest):
    """
    Analiza OWU przy użyciu AI – wyłuczenia, warunki, porównanie wersji.
    """
    cache_key = f"owu_analysis:{hash(body.document_text or body.document_url or '')}"
    cached = await rcache.get(cache_key)
    if cached:
        return json.loads(cached)

    text = body.document_text or ""
    if body.document_url and not text:
        # In production: fetch and parse PDF
        text = f"[Dokument pobrany z: {body.document_url}]"

    system = (
        "Jesteś ekspertem ubezpieczeniowym analizującym Ogólne Warunki Ubezpieczenia (OWU). "
        "Odpowiadaj w języku polskim. Bądź precyzyjny i konkretny."
    )
    user = f"OWU:\n{text}\n\nZapytanie: {body.query}"
    result_text = await call_claude(system, user)

    result = {
        "analysis":   result_text,
        "key_points": _extract_key_points(result_text),
        "model":      "claude-sonnet-4-6" if ANTHROPIC_API_KEY else "mock",
    }
    await rcache.setex(cache_key, 3600, json.dumps(result))
    return result


def _extract_key_points(text: str) -> list[str]:
    """Extract bullet points from AI response."""
    lines = text.split("\n")
    return [l.strip().lstrip("-•*").strip() for l in lines if l.strip().startswith(("-", "•", "*", "–"))][:10]


@app.post("/api/v1/ai/claims/analyze-image")
async def analyze_claim_image(body: ImageAnalysisRequest):
    """
    Analiza zdjęć szkód przy użyciu vision AI.
    Ocenia zakres uszkodzeń, estymuje koszty naprawy.
    """
    if not body.image_url and not body.image_base64:
        raise HTTPException(status_code=400, detail="Provide image_url or image_base64")

    system = (
        "Jesteś rzeczoznawcą ubezpieczeniowym analizującym zdjęcia szkód. "
        "Oceń zakres uszkodzeń, kategory szkody i szacunkowy koszt naprawy. "
        "Odpowiadaj w języku polskim w formacie JSON."
    )
    user = (
        f"Typ szkody: {body.claim_type}\n"
        f"Opis: {body.description or 'brak'}\n"
        "Proszę o: 1) opis uszkodzeń 2) ocenę zakresu szkody (mała/średnia/duża/całkowita) "
        "3) szacunkowy koszt naprawy 4) wymagane dokumenty"
    )

    if OPENAI_API_KEY and body.image_url:
        messages = [
            {"role": "system", "content": system},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user},
                    {"type": "image_url", "image_url": {"url": body.image_url}},
                ],
            },
        ]
        result_text = await call_openai(messages, model="gpt-4o")
    else:
        result_text = await call_claude(system, user)

    return {
        "claim_type":      body.claim_type,
        "ai_assessment":   result_text,
        "damage_category": _classify_damage(result_text),
        "model": "gpt-4o" if OPENAI_API_KEY else ("claude-sonnet-4-6" if ANTHROPIC_API_KEY else "mock"),
    }


def _classify_damage(text: str) -> str:
    text_lower = text.lower()
    if any(w in text_lower for w in ["całkowita", "totalna", "totalna strata"]):
        return "total_loss"
    if any(w in text_lower for w in ["duża", "poważna", "znaczna"]):
        return "major"
    if any(w in text_lower for w in ["średnia", "umiarkowana"]):
        return "moderate"
    return "minor"


@app.post("/api/v1/ai/recommendations")
async def get_recommendations(
    body:      RecommendationRequest,
    tenant_id: str = Header(alias="x-tenant-id", default="00000000-0000-0000-0000-000000000001"),
):
    """
    Silnik rekomendacyjny – Next Best Product / Next Best Action.
    """
    system = (
        "Jesteś doradcą ubezpieczeniowym. Na podstawie profilu klienta "
        "i posiadanych produktów zaproponuj najlepsze kolejne produkty lub akcje. "
        "Odpowiadaj po polsku, konkretnie i zwięźle."
    )
    user = (
        f"Profil klienta: {json.dumps(body.customer_profile, ensure_ascii=False)}\n"
        f"Posiadane produkty: {', '.join(body.current_products) or 'brak'}\n"
        f"Kontekst: {body.context}\n"
        "Zaproponuj 3 produkty/akcje z krótkim uzasadnieniem dla każdej."
    )
    result_text = await call_claude(system, user)

    # Parse structured recommendations
    recommendations = []
    for i, line in enumerate(_extract_key_points(result_text)[:3], 1):
        recommendations.append({"rank": i, "recommendation": line, "score": round(0.9 - i * 0.1, 1)})

    return {
        "context":        body.context,
        "recommendations": recommendations,
        "full_analysis":  result_text,
        "model":          "claude-sonnet-4-6" if ANTHROPIC_API_KEY else "mock",
    }


@app.post("/api/v1/ai/chat")
async def customer_chat(body: ChatRequest):
    """
    Automatyczna obsługa klienta – odpowiedzi na pytania o produkty, polisy, szkody.
    """
    session_key = f"chat:{body.session_id or uuid.uuid4()}"
    history_raw = await rcache.get(session_key)
    history: list = json.loads(history_raw) if history_raw else []

    system = (
        "Jesteś wirtualnym asystentem towarzystwa ubezpieczeniowego. "
        "Pomagasz klientom z pytaniami o ubezpieczenia, polisy i szkody. "
        "Odpowiadaj po polsku, przyjaźnie i profesjonalnie. "
        "Jeśli pytanie wymaga konsultacji z agentem, poinformuj o tym."
    )
    context_str = ""
    if body.context:
        context_str = f"\nKontekst sesji: {json.dumps(body.context, ensure_ascii=False)}"

    user_message = f"{context_str}\nKlient: {body.message}"
    response_text = await call_claude(system, user_message)

    history.append({"role": "user", "content": body.message})
    history.append({"role": "assistant", "content": response_text})
    if len(history) > 20:
        history = history[-20:]
    await rcache.setex(session_key, 1800, json.dumps(history))

    return {
        "session_id": body.session_id,
        "response":   response_text,
        "model":      "claude-sonnet-4-6" if ANTHROPIC_API_KEY else "mock",
    }


@app.post("/api/v1/ai/claims/fraud-detection")
async def detect_fraud(body: FraudDetectionRequest):
    """
    Detekcja potencjalnych nadużyć w zgłoszeniach szkód.
    """
    system = (
        "Jesteś ekspertem ds. wykrywania nadużyć ubezpieczeniowych. "
        "Oceń ryzyko fraudu dla zgłoszenia szkody. "
        "Zwróć: score (0-100), level (low/medium/high), flags (lista sygnałów ostrzegawczych). "
        "Odpowiadaj po angielsku w formacie JSON."
    )
    user = (
        f"Claim data: {json.dumps(body.claim_data, ensure_ascii=False)}\n"
        f"Customer history: {json.dumps(body.customer_history, ensure_ascii=False)}"
    )
    result_text = await call_claude(system, user)

    # Try to parse JSON from response
    try:
        import re
        json_match = re.search(r'\{.*\}', result_text, re.DOTALL)
        fraud_data = json.loads(json_match.group()) if json_match else {}
    except Exception:
        fraud_data = {}

    return {
        "claim_id":    body.claim_id,
        "fraud_score": fraud_data.get("score", 10),
        "risk_level":  fraud_data.get("level", "low"),
        "flags":       fraud_data.get("flags", []),
        "raw_analysis": result_text,
    }


@app.post("/api/v1/ai/documents/extract")
async def extract_document_data(
    file: UploadFile = File(...),
):
    """
    Ekstrakcja danych ze skanów dokumentów (dowód, prawo jazdy, faktura itp.).
    """
    content = await file.read()
    encoded = base64.b64encode(content).decode()

    system = (
        "Wyodrębnij kluczowe dane z przesłanego dokumentu. "
        "Zwróć dane w formacie JSON z polami: document_type, extracted_fields, confidence. "
        "Odpowiadaj po polsku."
    )
    user = f"Plik: {file.filename} (typ: {file.content_type})\n[Dane binarne dokumentu – w prod. użyj OCR/vision API]"
    result_text = await call_claude(system, user)

    return {
        "filename":     file.filename,
        "content_type": file.content_type,
        "extraction":   result_text,
        "model":        "claude-sonnet-4-6" if ANTHROPIC_API_KEY else "mock",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8006, reload=True)
